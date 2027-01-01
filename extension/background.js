// The only code that spends Robux: doBuy() for requests and buyNow() for a listing bought by hand.
// Requests live in storage.session: closing the browser cancels them.
importScripts("config.js", "i18n.js", "i18n-ui.js");

const DEFAULTS = { dryRun: true, reserve: 0, interval: 2, sound: true, lang: "auto" };
const ASK_MS = 45000, MAX_QTY = 50, SNOOZE_MS = 120000, FOREVER = 9e15;
const LIVE = ["active", "waiting", "buying"];
const SALES = "https://apis.roblox.com/marketplace-sales/v1/item/";
const sess = chrome.storage.session, local = chrome.storage.local;
const getReqs = async () => (await sess.get("reqs")).reqs || {};
const settings = async () => ({ ...DEFAULTS, ...(await local.get("settings")).settings });
const offerKey = (o) => `${o.collectibleItemInstanceId}:${o.price}`;

// Writes are serialised. update() only touches the request it was meant for, never a newer one for the same item.
let chain = Promise.resolve();
function withReqs(fn) {
  const run = chain.then(async () => {
    const reqs = await getReqs();
    const out = fn(reqs);
    await sess.set({ reqs });
    return out;
  });
  chain = run.catch(() => {});
  return run;
}
const update = (r, patch) => withReqs((q) => {
  if (q[r.id]?.uid !== r.uid) return false;
  Object.assign(q[r.id], patch);
  return true;
});

// ---------- Roblox ----------
class ApiError extends Error {
  constructor(res) {
    super("HTTP " + res.status);
    this.status = res.status;
    this.challenge = !!res.headers.get("rblx-challenge-id");
  }
}
const fail = (k, p) => Object.assign(new Error(k), { note: { k, p } });
const timeout = () => AbortSignal.timeout(10000);
async function getJson(url) {
  const r = await fetch(url, { credentials: "include", cache: "no-store", signal: timeout() });
  if (!r.ok) throw new ApiError(r);
  return r.json();
}
const getMe = () => getJson("https://users.roblox.com/v1/users/authenticated");
const getRobux = async (userId) => (await getJson(`https://economy.roblox.com/v1/users/${userId}/currency`)).robux;
async function getResellers(cid) {
  const { data = [] } = await getJson(`${SALES}${cid}/resellers?limit=10`);
  return data
    .filter((o) => Number.isInteger(o.price) && o.price > 0 && o.seller && o.collectibleItemInstanceId && o.collectibleProductId)
    .sort((a, b) => a.price - b.price);
}
const brief = (list) => list.slice(0, 10).map((o) => ({
  id: o.collectibleItemInstanceId, price: o.price, serial: o.serialNumber ?? null,
  sellerId: o.seller.sellerId, seller: String(o.seller.name || o.seller.sellerId),
}));

// Seller pictures, remembered while the worker lives.
const faces = {};
async function avatars(ids = []) {
  const need = ids.filter((id) => Number.isSafeInteger(id) && !faces[id]).slice(0, 50);
  if (need.length) {
    const j = await getJson(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${need.join(",")}&size=48x48&format=Png&isCircular=true`).catch(() => null);
    for (const d of j?.data || []) if (d.imageUrl) faces[d.targetId] = d.imageUrl;
  }
  return { urls: Object.fromEntries(ids.filter((id) => faces[id]).map((id) => [id, faces[id]])) };
}

let csrf = "";
function post(url, body) {
  return fetch(url, {
    method: "POST", credentials: "include", signal: timeout(),
    headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": csrf }, body,
  });
}
// Fetch the CSRF token ahead of time (read-only endpoint) so a purchase needs one round trip less.
async function warmToken() {
  try {
    const r = await post("https://catalog.roblox.com/v1/catalog/items/details", '{"items":[]}');
    csrf = r.headers.get("x-csrf-token") || csrf;
  } catch (e) { /* the purchase fetches it anyway */ }
}

// state: ok | no (nothing spent) | unknown | auth | challenge | rate
async function purchase(r, offer) {
  const url = `${SALES}${r.cid}/purchase-resale`;
  const body = JSON.stringify({
    collectibleItemId: r.cid,
    collectibleItemInstanceId: offer.collectibleItemInstanceId,
    collectibleProductId: offer.collectibleProductId,
    expectedCurrency: 1,
    expectedPrice: offer.price, // Roblox rejects the purchase if the price changed
    expectedPurchaserId: String(r.userId),
    expectedPurchaserType: "User",
    expectedSellerId: offer.seller.sellerId,
    expectedSellerType: offer.seller.sellerType || "User",
    idempotencyKey: crypto.randomUUID(),
  });
  try {
    let res = await post(url, body);
    const token = res.headers.get("x-csrf-token");
    if (res.status === 403 && token && !res.headers.get("rblx-challenge-id")) {
      csrf = token;
      res = await post(url, body); // the first one was refused: retry once with the same key
    }
    if (res.headers.get("rblx-challenge-id")) return { state: "challenge" };
    if (res.status === 401) return { state: "auth" };
    if (res.status === 429) return { state: "rate" };
    if (res.status >= 500) return { state: "unknown" };
    if (!res.ok) return { state: "no", why: "HTTP " + res.status };
    const j = await res.json();
    if (j.pending) return { state: "unknown" }; // may still complete later
    if (j.purchased === true) return { state: "ok" };
    if (j.purchased === false) return { state: "no", why: j.errorMessage || j.purchaseResult || "Roblox" };
    return { state: "unknown" };
  } catch (e) {
    return { state: "unknown" };
  }
}

// ---------- notifications and state ----------
async function say(id, key, params, name, note) {
  await loadLang();
  chrome.notifications.create(id, {
    type: "basic", iconUrl: "icons/icon128.png", priority: 2,
    title: t(key, params), message: [name, note && t(note.k, note.p)].filter(Boolean).join(" — ") || "Limited Hunter",
  });
}
async function badge() {
  const n = Object.values(await getReqs()).filter((r) => LIVE.includes(r.status)).length;
  await chrome.action.setBadgeText({ text: n ? String(n) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#b86a00" });
}
const closeWindow = async (pending) => {
  if (pending?.windowId) await chrome.windows.remove(pending.windowId).catch(() => {});
};
async function pause(r, note) {
  if (await update(r, { status: "paused", note, pending: null, inflight: null })) await say("pause:" + r.id, "tStopped", {}, r.name, note);
  return { error: note };
}
async function pauseAll(note) {
  const open = await withReqs((q) => {
    const windows = [];
    for (const r of Object.values(q)) {
      if (r.status !== "active" && r.status !== "waiting") continue;
      windows.push(r.pending);
      Object.assign(r, { status: "paused", note, pending: null });
    }
    return windows;
  });
  if (!open.length) return;
  await Promise.all(open.map(closeWindow));
  await say("pauseAll", "tStopped", {}, "", note);
}
// A purchase with an unknown result COUNTS AS BOUGHT, so the requested quantity can never be exceeded.
function countUnknown(x) {
  x.bought += 1;
  x.spent += x.inflight || 0;
  x.inflight = null;
  x.status = x.bought >= x.qty ? "done" : "paused";
  x.note = { k: "nUnknown" };
}

// ---------- buying ----------
// One purchase at a time, so balance checks stay true.
let queue = Promise.resolve();
function queued(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}
const buy = (r, offer, token) => queued(() => doBuy(r, offer, token));

async function doBuy({ id, uid }, offer, token) {
  const st = await settings();
  // Claim the request in one step: a confirmed buy needs the same offer token, an unattended one needs auto mode.
  const r = await withReqs((q) => {
    const x = q[id];
    const allowed = x?.uid === uid && (token
      ? x.status === "waiting" && x.pending?.token === token && Date.now() <= x.pending.expires
      : x.status === "active" && x.mode === "auto");
    if (!allowed || offer.price > x.maxPrice || x.bought >= x.qty) return null;
    Object.assign(x, { status: "buying", pending: null, inflight: null });
    return { ...x };
  });
  if (!r) return { error: { k: "eOffer" } };

  if (!r.dry) {
    try {
      if ((await getMe()).id !== r.userId) return pause(r, { k: "nAccount" });
      if (st.reserve > 0 && (await getRobux(r.userId)) - offer.price < st.reserve) return pause(r, { k: "nReserve", p: { v: st.reserve } });
    } catch (e) {
      return pause(r, { k: "nPre" });
    }
    // Cancelled in the meantime: send nothing.
    if (!(await update(r, { inflight: offer.price }))) return { error: { k: "eOffer" } };

    const res = await purchase(r, offer);
    if (res.state === "unknown") {
      await withReqs((q) => { if (q[id]?.uid === uid) countUnknown(q[id]); });
      await addHistory({ id, name: r.name, img: r.img, price: offer.price, unknown: true });
      await say("unknown:" + id, "tStopped", {}, r.name, { k: "nUnknown" });
      return { error: { k: "nUnknown" } };
    }
    if (res.state === "auth" || res.state === "challenge") {
      const note = { k: res.state === "auth" ? "nLogin" : "nVerify" };
      await pause(r, note);
      await pauseAll(note);
      return { error: note };
    }
    if (res.state === "rate") {
      await sess.set({ notBefore: Date.now() + 15000 });
      await update(r, { status: "active", inflight: null });
      return { error: { k: "eRate", p: { s: 15 } } };
    }
    if (res.state === "no") {
      const fails = r.fails + 1;
      const note = { k: "nFail", p: { why: res.why } };
      await update(r, { status: "active", inflight: null, fails, note, skip: { ...r.skip, [offerKey(offer)]: FOREVER } });
      if (fails >= 3 || /insufficient|balance/i.test(res.why)) return pause(r, note);
      return { error: note };
    }
  }

  await withReqs((q) => {
    const x = q[id];
    if (x?.uid !== uid) return;
    x.bought += 1;
    x.spent += offer.price;
    x.fails = 0;
    x.inflight = null;
    x.note = null;
    x.skip[offerKey(offer)] = FOREVER;
    x.status = x.bought >= x.qty ? "done" : "active";
  });
  await addHistory({ id, name: r.name, img: r.img, price: offer.price, dry: r.dry });
  await loadLang();
  await say("ok:" + Date.now(), r.dry ? "tDry" : "tBought", {}, `${r.name} — ${fmt(offer.price)} R$`);
  return { ok: true };
}

// One listing picked by hand in the popup (after its own confirmation dialog).
const sent = new Set();
async function buyNow(m) {
  const st = await settings();
  const [list, me] = await Promise.all([getResellers(m.cid), getMe()]);
  // It must still be the same copy at the same price that the dialog showed.
  const offer = list.find((o) => o.collectibleItemInstanceId === m.instanceId && o.price === m.price);
  if (!offer || sent.has(offerKey(offer))) return { error: { k: "eGone" } };
  if (offer.seller.sellerId === me.id) return { error: { k: "eOwn" } };
  const entry = { id: String(m.assetId), name: String(m.name), img: String(m.img || ""), price: offer.price };
  // Real money only if the dialog said so AND test mode is still off.
  if (m.dry !== false || st.dryRun) {
    await addHistory({ ...entry, dry: true });
    return { ok: true, bought: true, dry: true };
  }
  if (st.reserve > 0 && (await getRobux(me.id)) - offer.price < st.reserve) return { error: { k: "nReserve", p: { v: st.reserve } } };
  sent.add(offerKey(offer));
  const res = await purchase({ cid: m.cid, userId: me.id }, offer);
  if (res.state === "ok") {
    await addHistory(entry);
    return { ok: true, bought: true };
  }
  if (res.state === "unknown") {
    await addHistory({ ...entry, unknown: true });
    return { error: { k: "nUnsure" } };
  }
  sent.delete(offerKey(offer)); // Roblox said no: nothing was spent
  if (res.state === "auth") return { error: { k: "eLogin" } };
  if (res.state === "challenge") return { error: { k: "nVerify" } };
  if (res.state === "rate") return { error: { k: "eRate", p: { s: 15 } } };
  return { error: { k: "nFail", p: { why: res.why } } };
}

async function addHistory(entry) {
  const { history = [] } = await local.get("history");
  await local.set({ history: [{ ...entry, time: Date.now() }, ...history].slice(0, 500) });
}

// ---------- confirmation window ----------
async function ask(r, offer) {
  const token = crypto.randomUUID();
  const claimed = await withReqs((q) => {
    const x = q[r.id];
    if (x?.uid !== r.uid || x.status !== "active") return false;
    Object.assign(x, { status: "waiting", note: null, pending: { offer, token, expires: Date.now() + ASK_MS } });
    return true;
  });
  if (!claimed) return;
  const win = await chrome.windows.create({ url: `confirm.html?id=${r.id}&t=${token}`, type: "popup", width: 380, height: 640, focused: true }).catch(() => null);
  if (win) await withReqs((q) => { const p = q[r.id]?.pending; if (p?.token === token) p.windowId = win.id; });
  await loadLang();
  await say("ask:" + r.id, "tFound", { price: fmt(offer.price) }, r.name);
}
function decline(id, token, noteKey, ms) {
  return withReqs((q) => {
    const x = q[id];
    if (!x || x.status !== "waiting" || x.pending?.token !== token) return;
    x.skip[offerKey(x.pending.offer)] = ms === FOREVER ? FOREVER : Date.now() + ms;
    Object.assign(x, { status: "active", pending: null, note: { k: noteKey } });
  });
}

// ---------- search loop ----------
let timer = null, busy = false, turn = 0;
function kick(ms = 0) {
  if (!timer && !busy) timer = setTimeout(tick, ms);
}
async function tick() {
  timer = null;
  busy = true;
  try {
    const all = Object.values(await getReqs());
    for (const r of all) {
      if (r.status === "waiting" && Date.now() > r.pending.expires) {
        await decline(r.id, r.pending.token, "nExpired", SNOOZE_MS);
        await closeWindow(r.pending);
      }
    }
    const active = all.filter((r) => r.status === "active");
    const { notBefore = 0 } = await sess.get("notBefore");
    if (active.length && Date.now() >= notBefore) {
      const r = active[turn++ % active.length];
      await check(r).catch((e) => checkFailed(r, e));
    }
  } finally {
    busy = false;
    const live = Object.values(await getReqs()).some((r) => LIVE.includes(r.status));
    if (live) kick((await settings()).interval * 1000);
    badge();
  }
}
async function check(r) {
  const list = await getResellers(r.cid);
  await sess.set({ wait: 0 });
  await update(r, { low: list[0]?.price ?? null, top: brief(list), checked: Date.now(), err: null });
  const offer = list.find((o) => o.price <= r.maxPrice && o.seller.sellerId !== r.userId && !(r.skip[offerKey(o)] > Date.now()));
  if (!offer) return;
  if (r.mode === "auto") await buy(r, offer);
  else await ask(r, offer);
}
async function checkFailed(r, e) {
  if (e.status === 401) return pauseAll({ k: "nLogin" });
  if (e.challenge) return pauseAll({ k: "nVerify" });
  if (e.status === 429) {
    const { wait = 0 } = await sess.get("wait");
    const next = Math.min(wait * 2 || 5000, 60000);
    await sess.set({ wait: next, notBefore: Date.now() + next });
    return update(r, { err: { k: "eRate", p: { s: next / 1000 } } });
  }
  return update(r, { err: e.status ? { k: "eHttp", p: { code: e.status } } : { k: "eNet" } });
}

// ---------- popup requests ----------
async function info(id) {
  if (!/^\d+$/.test(id)) throw fail("notLimited");
  const [d, thumb, user] = await Promise.all([
    getJson(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=Asset`),
    getJson(`https://thumbnails.roblox.com/v1/assets?assetIds=${id}&size=420x420&format=Png`).catch(() => null),
    getMe(),
  ]);
  const cid = d.collectibleItemId;
  const limited = !!cid && (d.itemRestrictions || []).some((x) => /Limited|Collectible/.test(x));
  const [list, sales, robux] = await Promise.all([
    limited ? getResellers(cid).catch(() => null) : null,
    limited ? getJson(`${SALES}${cid}/resale-data`).catch(() => null) : null,
    getRobux(user.id).catch(() => null),
  ]);
  const points = (sales?.priceDataPoints || [])
    .map((p) => [Date.parse(p.date), p.value])
    .filter((p) => p[0] && p[1] > 0)
    .sort((a, b) => a[0] - b[0])
    .slice(-180);
  return {
    id, cid, limited, name: d.name, img: thumb?.data?.[0]?.imageUrl || "", userId: user.id, robux, points,
    lowest: list?.[0]?.price ?? (d.lowestResalePrice || null), top: list ? brief(list) : [], rap: sales?.recentAveragePrice || null,
  };
}

function validate({ maxPrice, qty, mode }) {
  const ok = Number.isSafeInteger(maxPrice) && maxPrice >= 1 && Number.isInteger(qty) && qty >= 1 && qty <= MAX_QTY && (mode === "ask" || mode === "auto");
  if (!ok) throw fail("eInput");
}
async function create(m) {
  validate(m);
  const it = await info(m.id);
  if (!it.limited) throw fail("notLimited");
  const { dryRun } = await settings();
  await withReqs((q) => {
    if (q[m.id] && q[m.id].status !== "done") throw fail("eExists");
    q[m.id] = {
      id: m.id, uid: crypto.randomUUID(), cid: it.cid, name: it.name, img: it.img, userId: it.userId, rap: it.rap,
      maxPrice: m.maxPrice, qty: m.qty, mode: m.mode, dry: dryRun, bought: 0, spent: 0, fails: 0, skip: {},
      low: it.lowest, top: it.top, status: "active", note: null, err: null,
    };
  });
  await warmToken();
  kick();
}
async function edit(m) {
  validate(m);
  const pending = await withReqs((q) => {
    const x = q[m.id];
    if (!x || x.status === "buying") throw fail("eOffer");
    const old = x.pending;
    Object.assign(x, {
      maxPrice: m.maxPrice, qty: m.qty, mode: m.mode, skip: {}, fails: 0, pending: null, note: x.status === "paused" ? x.note : null,
      status: x.bought >= m.qty ? "done" : x.status === "paused" ? "paused" : "active",
    });
    return old;
  });
  await closeWindow(pending);
  await warmToken();
  kick();
}

async function saveSettings(m) {
  const s = await settings();
  if (typeof m.dryRun === "boolean") s.dryRun = m.dryRun;
  if (typeof m.sound === "boolean") s.sound = m.sound;
  if (Number.isSafeInteger(m.reserve) && m.reserve >= 0) s.reserve = m.reserve;
  if (Number.isInteger(m.interval) && m.interval >= 1 && m.interval <= 25) s.interval = m.interval;
  if (m.lang === "auto" || m.lang in LANGS) s.lang = m.lang;
  await local.set({ settings: s });
}

async function handle(m) {
  if (m.type === "info") return info(m.id);
  if (m.type === "avatars") return avatars(m.ids);
  if (m.type === "peek") {
    const list = await getResellers(m.cid);
    return { top: brief(list), lowest: list[0]?.price ?? null };
  }
  if (m.type === "buyNow") return queued(() => buyNow(m));
  if (m.type === "create") await create(m);
  if (m.type === "edit") await edit(m);
  if (m.type === "pause") {
    await closeWindow(await withReqs((q) => {
      const x = q[m.id];
      if (!x || (x.status !== "active" && x.status !== "waiting")) return null;
      const old = x.pending;
      Object.assign(x, { status: "paused", pending: null, note: null });
      return old;
    }));
  }
  if (m.type === "resume") {
    await withReqs((q) => { if (q[m.id]?.status === "paused") Object.assign(q[m.id], { status: "active", fails: 0, note: null, err: null }); });
    await warmToken();
    kick();
  }
  if (m.type === "remove") {
    await closeWindow(await withReqs((q) => {
      const old = q[m.id]?.pending;
      delete q[m.id];
      return old;
    }));
  }
  if (m.type === "removeAll") {
    const windows = await withReqs((q) => Object.keys(q).map((k) => {
      const old = q[k].pending;
      delete q[k];
      return old;
    }));
    await Promise.all(windows.map(closeWindow));
  }
  if (m.type === "confirm") {
    const r = (await getReqs())[m.id];
    if (!r || r.status !== "waiting" || r.pending.token !== m.token || Date.now() > r.pending.expires) return { error: { k: "cExpired" } };
    if (!m.ok) {
      await decline(m.id, m.token, "nSkipped", FOREVER);
      return { ok: true };
    }
    const out = await buy(r, r.pending.offer, m.token);
    kick();
    return out;
  }
  if (m.type === "settings") await saveSettings(m);
  if (m.type === "checkUpdate") return checkUpdate();
  if (m.type === "updateNow") chrome.runtime.reload();
  badge();
  return { ok: true };
}

const errorNote = (e) => e.note || (e.status === 401 ? { k: "eLogin" }
  : e.status === 429 ? { k: "eRate", p: { s: 30 } }
  : e.status ? { k: "eHttp", p: { code: e.status } } : { k: "eNet" });

// ---------- updates ----------
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
async function checkUpdate() {
  const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, { signal: timeout() }).catch(() => null);
  if (r?.status === 404) return { upd: null };
  if (!r?.ok) return { error: { k: "eNet" } };
  const j = await r.json();
  const v = String(j.tag_name || "").replace(/^v/, "");
  const upd = newer(v, chrome.runtime.getManifest().version) ? { v, url: j.html_url } : null;
  await local.set({ updAvail: upd });
  return { upd };
}
// Reload when the files on disk changed, but never while a request is open: reloading deletes requests.
async function checkDisk() {
  try {
    const m = await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json();
    if (m.version === chrome.runtime.getManifest().version) return local.set({ diskVer: "", updReady: "" });
    const { diskVer } = await local.get("diskVer");
    if (diskVer !== m.version) return local.set({ diskVer: m.version });
    if (Object.values(await getReqs()).some((r) => r.status !== "done")) return local.set({ updReady: m.version });
    chrome.runtime.reload();
  } catch (e) { /* a file may be half written */ }
}

// ---------- start ----------
async function init() {
  try {
    // Our own requests must look like they come from the site, or Roblox refuses the POSTs.
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [1],
      addRules: [{
        id: 1, priority: 1,
        action: { type: "modifyHeaders", requestHeaders: [
          { header: "origin", operation: "set", value: "https://www.roblox.com" },
          { header: "referer", operation: "set", value: "https://www.roblox.com/" },
        ] },
        condition: { initiatorDomains: [chrome.runtime.id], requestDomains: ["roblox.com"], resourceTypes: ["xmlhttprequest"] },
      }],
    });
  } catch (e) {
    console.error(e);
  }
  // The worker was stopped during a purchase: if it was already sent, we do not know the result.
  await withReqs((q) => {
    for (const r of Object.values(q)) {
      if (r.status !== "buying") continue;
      if (r.inflight) countUnknown(r);
      else r.status = "active";
    }
  });
  for (const [name, periodInMinutes] of [["watch", 0.5], ["disk", 1], ["update", 360]]) {
    if (!(await chrome.alarms.get(name))) chrome.alarms.create(name, { delayInMinutes: 0.5, periodInMinutes });
  }
  kick();
}
const ready = init();

chrome.alarms.onAlarm.addListener(async (a) => {
  await ready;
  if (a.name === "watch") kick();
  if (a.name === "disk") checkDisk();
  if (a.name === "update") checkUpdate();
});
chrome.runtime.onInstalled.addListener(() => {
  local.remove(["updAvail", "updReady", "diskVer"]);
  checkUpdate();
});
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  ready.then(() => handle(m)).then(respond, (e) => respond({ error: errorNote(e) }));
  return true;
});
chrome.notifications.onClicked.addListener(async (nid) => {
  chrome.notifications.clear(nid);
  const r = (await getReqs())[nid.split(":")[1]];
  if (!nid.startsWith("ask:") || !r?.pending) return;
  const reopen = () => chrome.windows.create({ url: `confirm.html?id=${r.id}&t=${r.pending.token}`, type: "popup", width: 380, height: 640 });
  if (r.pending.windowId) chrome.windows.update(r.pending.windowId, { focused: true }).catch(reopen);
  else reopen();
});
chrome.windows.onRemoved.addListener(async (windowId) => {
  await ready;
  for (const r of Object.values(await getReqs())) {
    if (r.status !== "waiting" || r.pending.windowId !== windowId) continue;
    const timedOut = Date.now() > r.pending.expires - 1000;
    await decline(r.id, r.pending.token, timedOut ? "nExpired" : "nSkipped", SNOOZE_MS);
  }
  // The last browser window was closed: cancel everything.
  if (!(await chrome.windows.getAll({ windowTypes: ["normal"] })).length) await sess.remove(["reqs", "notBefore", "wait"]);
});
