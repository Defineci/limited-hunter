import json, math, random, os, sys, mimetypes
from datetime import datetime, timezone
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

ROOT = os.environ['ROOT']
OUT = os.environ['OUT']
EXT = 'http://ext.local'
NOW = int(datetime(2026, 12, 31, 18, 0, tzinfo=timezone.utc).timestamp() * 1000)
DAY = 86400000
random.seed(7)

CHROME = r"""
(() => {
  const D = __DATA__;
  const area = (store) => ({
    get: async (k) => {
      if (k == null) return structuredClone(store);
      const keys = typeof k === 'string' ? [k] : Array.isArray(k) ? k : Object.keys(k);
      return structuredClone(Object.fromEntries(keys.filter((x) => x in store).map((x) => [x, store[x]])));
    },
    set: async (o) => { Object.assign(store, structuredClone(o)); },
    remove: async () => {},
  });
  window.chrome = {
    runtime: {
      id: 'demo', getManifest: () => D.manifest, getURL: (p) => '__EXT__/' + String(p).replace(/^\//, ''),
      sendMessage: (m) => Promise.resolve(m && D.replies ? D.replies[m.type] : undefined),
    },
    storage: { local: area(D.local || {}), session: area(D.session || {}), onChanged: { addListener: () => {} } },
    tabs: { query: async () => D.tabs || [] },
    windows: { create: async () => ({ id: 1 }), update: async () => {} },
    i18n: { getUILanguage: () => navigator.language },
  };
})();
"""

PALETTE = ['#7c3aed', '#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#ec4899', '#6366f1', '#14b8a6']


def art(seed):
    """Neutral placeholder picture for an item or avatar."""
    r = random.Random(seed)
    a, b = r.sample(PALETTE, 2)
    shape = [
        f'<circle cx="60" cy="60" r="30" fill="{b}"/>',
        f'<path d="M60 26 94 90H26z" fill="{b}"/>',
        f'<rect x="32" y="32" width="56" height="56" rx="12" fill="{b}" transform="rotate(18 60 60)"/>',
        f'<path d="M60 24l11 24 26 3-19 18 5 26-23-13-23 13 5-26-19-18 26-3z" fill="{b}"/>',
    ][r.randrange(4)]
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="24" fill="{a}" fill-opacity=".28"/>{shape}</svg>'


def img(seed):
    return f'http://img.local/{seed}.svg'


def make_router(extdir, api):
    def handle(route):
        u = urlparse(route.request.url)
        if u.netloc == 'img.local':
            return route.fulfill(body=art(u.path), content_type='image/svg+xml')
        f = os.path.join(extdir, u.path.lstrip('/'))
        if u.netloc != 'ext.local' or not os.path.isfile(f):
            return route.fulfill(status=404, body='')
        ctype = 'text/javascript' if f.endswith('.js') else (mimetypes.guess_type(f)[0] or 'application/octet-stream')
        return route.fulfill(body=open(f, 'rb').read(), content_type=ctype + ('; charset=utf-8' if ctype.startswith('text') else ''))
    return handle


def open_page(browser, extdir, page_path, data, api, size, locale):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, locale=locale, color_scheme='dark',
                              device_scale_factor=1.5, timezone_id='UTC')
    ctx.route('**/*', make_router(extdir, api))
    ctx.add_init_script(CHROME.replace('__DATA__', json.dumps(data)).replace('__EXT__', EXT))
    page = ctx.new_page()
    page.clock.set_fixed_time(datetime.fromtimestamp(NOW / 1000, timezone.utc))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(f'{EXT}/{page_path}')
    page.wait_for_timeout(1200)
    if errors:
        sys.exit(f'page errors in {page_path}: {errors[:3]}')
    return ctx, page


def snap(page, repo, name):
    d = f'{OUT}/{repo}/docs'
    os.makedirs(d, exist_ok=True)
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(350)
    page.mouse.move(0, 0)
    page.screenshot(path=f'{d}/{name}.png')


def manifest(d):
    return json.load(open(f'{d}/manifest.json'))


d = f'{ROOT}/limited-hunter/extension'
points = [[NOW - (179 - i) * DAY, int(4200 + 450 * math.sin(i / 11) + random.randint(-160, 160) + i * 2)] for i in range(180)]
sellers = ['demo_alex', 'demo_mira', 'demo_kuzey', 'demo_lena', 'demo_ozan', 'demo_nova']
top = [{'id': f'c{i}', 'price': p, 'serial': n, 'sellerId': 500 + i, 'seller': sellers[i]}
       for i, (p, n) in enumerate([(4190, 812), (4390, 77), (4499, 1503), (4650, 240), (4800, 968), (4990, 31)])]
item = {'id': '1234567', 'cid': 'demo', 'limited': True, 'name': 'Demo Limited Crown', 'img': img('crown'), 'userId': 1,
        'robux': 12850, 'points': points, 'lowest': 4190, 'rap': 4520, 'top': top}


def req(i, name, status, mx, low, mode, qty, bought, spent):
    return {'id': i, 'uid': i, 'name': name, 'img': img(name), 'status': status, 'maxPrice': mx, 'low': low, 'mode': mode,
            'qty': qty, 'bought': bought, 'spent': spent, 'dry': True, 'checked': NOW - 2000, 'note': None, 'err': None, 'top': []}


reqs = {'1': req('1', 'Demo Limited Crown', 'active', 4000, 4190, 'ask', 3, 1, 3980),
        '2': req('2', 'Demo Limited Shades', 'paused', 900, 1180, 'auto', 2, 0, 0)}
history = [{'id': '1', 'name': 'Demo Limited Crown', 'img': img('Demo Limited Crown'), 'price': 3980, 'dry': True, 'time': NOW - 3600000}]
base = {'manifest': manifest(d), 'local': {'settings': {'dryRun': True}, 'history': history}}
size = (400, 600)


def api(u, q):
    return None


with sync_playwright() as p:
    browser = p.chromium.launch()
    for lg, locale in [('en', 'en-US'), ('tr', 'tr-TR')]:
        data = dict(base, session={}, tabs=[{'url': 'https://www.roblox.com/catalog/1234567/demo'}],
                    replies={'info': item, 'avatars': {'urls': {str(500 + i): img(n) for i, n in enumerate(sellers)}}})
        ctx, page = open_page(browser, d, 'popup.html', data, api, size, locale)
        page.fill('#price', '4300')
        page.click('#qtyBox button >> nth=1')
        snap(page, 'limited-hunter', f'item-{lg}')
        page.click('#many')
        snap(page, 'limited-hunter', f'confirm-request-{lg}')
        page.click('#modal .actions button >> nth=0')
        page.click('[data-tab=sellers]')
        page.wait_for_timeout(500)
        snap(page, 'limited-hunter', f'sellers-{lg}')
        page.click('[data-tab=chart]')
        snap(page, 'limited-hunter', f'chart-{lg}')
        ctx.close()

        data = dict(base, session={'reqs': reqs}, tabs=[{'url': 'https://www.roblox.com/home'}], replies={})
        ctx, page = open_page(browser, d, 'popup.html', data, api, size, locale)
        snap(page, 'limited-hunter', f'requests-{lg}')
        page.click('nav [data-view=set]')
        snap(page, 'limited-hunter', f'settings-{lg}')
        ctx.close()

        pending = {'offer': {'price': 3950, 'serialNumber': 812, 'seller': {'sellerId': 500, 'name': sellers[0]}}, 'token': 't', 'expires': NOW + 38000}
        data = {'manifest': manifest(d), 'local': {'settings': {'dryRun': True, 'sound': False}},
                'session': {'reqs': {'1': dict(reqs['1'], status='waiting', rap=4520, pending=pending)}},
                'replies': {'avatars': {'urls': {'500': img(sellers[0])}}}}
        ctx, page = open_page(browser, d, 'confirm.html?id=1&t=t', data, api, (380, 600), locale)
        snap(page, 'limited-hunter', f'ask-window-{lg}')
        ctx.close()
    browser.close()
