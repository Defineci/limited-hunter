// Money-safety tests against a fake chrome and a fake Roblox. Run: node test/safety.js
const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const dir = path.join(__dirname, "..", "extension");
const ev = { addListener() {} };
const area = (start = {}) => {
  const d = structuredClone(start);
  return {
    d,
    get: async (k) => structuredClone(Object.fromEntries([].concat(k).filter((x) => x in d).map((x) => [x, d[x]]))),
    set: async (o) => Object.assign(d, structuredClone(o)),
    remove: async (k) => [].concat(k).forEach((x) => delete d[x]),
  };
};

function world({ settings = {}, session = {} } = {}) {
  const w = { posts: [], price: 90, robux: 1000, userId: 7, n: 0, buyReply: () => [200, { purchased: true }] };
  const sess = area(session), local = area({ settings: { dryRun: false, reserve: 0, interval: 1, ...settings } });
  const res = (status, body, headers = {}) => ({ ok: status < 300, status, json: async () => body, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
  const fetch = async (url, init = {}) => {
    if (url.includes("purchase-resale")) {
      w.posts.push(JSON.parse(init.body));
      const [status, body, headers] = w.buyReply();
      return res(status, body, headers);
    }
    if (url.includes("/resellers")) return res(200, { data: [{ price: w.price, seller: { sellerId: 55, sellerType: "User", name: "seller" }, collectibleItemInstanceId: w.fixed || "i" + w.n++, collectibleProductId: "p" }] });
    if (url.includes("resale-data")) return res(200, { recentAveragePrice: 100, priceDataPoints: [] });
    if (url.includes("authenticated")) return res(200, { id: w.userId });
    if (url.includes("/currency")) return res(200, { robux: w.robux });
    if (url.includes("items/1/details?")) return res(200, { name: "Test", collectibleItemId: "cid", itemRestrictions: ["Collectible"] });
    return res(200, { data: [] });
  };
  const chrome = {
    runtime: { id: "x", onMessage: { addListener: (f) => (w.onMessage = f) }, onInstalled: ev, getURL: (p) => p, getManifest: () => ({ version: "1.0.0" }), reload() {} },
    i18n: { getUILanguage: () => "en-US" },
    storage: { session: sess, local },
    alarms: { get: async () => null, create() {}, onAlarm: ev },
    declarativeNetRequest: { updateSessionRules: async () => {} },
    notifications: { create() {}, clear() {}, onClicked: ev },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    windows: { create: async () => ({ id: 1 }), remove: async () => {}, update: async () => {}, onRemoved: ev, getAll: async () => [1] },
  };
  const ctx = vm.createContext({ chrome, fetch, crypto, AbortSignal, structuredClone, console, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 20)) });
  const load = (file) => vm.runInContext(fs.readFileSync(path.join(dir, file), "utf8"), ctx, { filename: file });
  ctx.importScripts = (...files) => files.forEach(load);
  load("background.js");
  w.ctx = ctx;
  w.history = () => local.d.history || [];
  w.send = (m) => new Promise((done) => w.onMessage(m, { id: "x" }, done));
  w.req = () => sess.d.reqs?.["1"];
  w.wait = () => new Promise((done) => setTimeout(done, 600)); // busy CI machines can stall
  w.create = (p = {}) => w.send({ type: "create", id: "1", maxPrice: 100, qty: 2, mode: "auto", ...p });
  w.confirm = (token = w.req().pending.token) => w.send({ type: "confirm", id: "1", token, ok: true });
  w.buyNow = (p = {}) => w.send({ type: "buyNow", assetId: "1", cid: "cid", instanceId: "z", price: 90, name: "Test", img: "", dry: false, ...p });
  w.stop = () => w.send({ type: "removeAll" });
  return w;
}

const tests = {
  async "never buys more than asked"() {
    const w = world(); await w.create(); await w.wait();
    assert.equal(w.posts.length, 2, `${w.posts.length} purchases, request: ${JSON.stringify(w.req())}`);
    assert.equal(w.req().status, "done"); assert.equal(w.req().spent, 180);
  },
  async "never buys above the limit"() {
    const w = world(); w.price = 101; await w.create(); await w.wait();
    assert.equal(w.posts.length, 0); await w.stop();
  },
  async "test mode spends nothing"() {
    const w = world({ settings: { dryRun: true } }); await w.create(); await w.wait();
    assert.equal(w.posts.length, 0); assert.equal(w.req().status, "done");
  },
  async "keeps the reserve"() {
    const w = world({ settings: { reserve: 950 } }); await w.create(); await w.wait();
    assert.equal(w.posts.length, 0); assert.equal(w.req().status, "paused");
  },
  async "ask mode buys only after OK, and once on double click"() {
    const w = world(); await w.create({ mode: "ask" }); await w.wait();
    assert.equal(w.posts.length, 0); assert.equal(w.req().status, "waiting");
    const token = w.req().pending.token;
    await Promise.all([w.confirm(token), w.confirm(token)]);
    assert.equal(w.posts.length, 1); assert.equal(w.posts[0].expectedPrice, 90); await w.stop();
  },
  async "a wrong confirmation token buys nothing"() {
    const w = world(); await w.create({ mode: "ask" }); await w.wait(); await w.confirm("wrong");
    assert.equal(w.posts.length, 0); await w.stop();
  },
  async "unknown result counts as bought and pauses"() {
    const w = world(); w.buyReply = () => [500, {}]; await w.create(); await w.wait();
    assert.equal(w.posts.length, 1); assert.equal(w.req().bought, 1); assert.equal(w.req().status, "paused");
  },
  async "verification challenge pauses"() {
    const w = world(); w.buyReply = () => [403, {}, { "rblx-challenge-id": "c" }]; await w.create(); await w.wait();
    assert.equal(w.posts.length, 1); assert.equal(w.req().status, "paused"); assert.equal(w.req().bought, 0);
  },
  async "three refusals pause"() {
    const w = world(); w.buyReply = () => [200, { purchased: false }]; await w.create(); await w.wait();
    assert.equal(w.posts.length, 3); assert.equal(w.req().status, "paused");
  },
  async "account switch spends nothing"() {
    const w = world(); await w.create({ mode: "ask" }); await w.wait(); w.userId = 8; await w.confirm();
    assert.equal(w.posts.length, 0); assert.equal(w.req().status, "paused");
  },
  async "CSRF refusal retries once with the same key"() {
    const w = world(); let k = 0;
    w.buyReply = () => (k++ ? [200, { purchased: true }] : [403, {}, { "x-csrf-token": "t" }]);
    await w.create({ qty: 1 }); await w.wait();
    assert.equal(w.posts.length, 2); assert.equal(w.posts[0].idempotencyKey, w.posts[1].idempotencyKey); assert.equal(w.req().bought, 1);
  },
  async "bad input is refused"() {
    const w = world();
    assert.ok((await w.create({ qty: 0 })).error); assert.ok((await w.create({ maxPrice: 1.5 })).error);
    assert.equal(w.req(), undefined);
  },
  async "pause stops buying and edit keeps it paused"() {
    const w = world(); w.price = 500; await w.create(); await w.send({ type: "pause", id: "1" });
    await w.send({ type: "edit", id: "1", maxPrice: 600, qty: 2, mode: "auto" }); await w.wait();
    assert.equal(w.posts.length, 0); assert.equal(w.req().status, "paused");
  },
  async "worker stopped during a purchase counts as bought"() {
    const w = world({ session: { reqs: { 1: { id: "1", uid: "u", status: "buying", inflight: 90, bought: 0, spent: 0, qty: 2 } } } });
    await w.wait(); assert.equal(w.req().bought, 1); assert.equal(w.req().status, "paused");
  },
  async "buy button: only the listing that was shown, and only once"() {
    const w = world(); w.fixed = "z";
    assert.ok((await w.buyNow({ price: 80 })).error); assert.equal(w.posts.length, 0);
    const [a, b] = await Promise.all([w.buyNow(), w.buyNow()]);
    assert.equal(w.posts.length, 1); assert.ok(a.bought); assert.ok(b.error); assert.equal(w.history().length, 1);
  },
  async "buy button spends nothing in test mode"() {
    const a = world({ settings: { dryRun: true } }); a.fixed = "z"; assert.ok((await a.buyNow()).dry);
    const b = world(); b.fixed = "z"; assert.ok((await b.buyNow({ dry: true })).dry);
    assert.equal(a.posts.length + b.posts.length, 0);
  },
  async "buy button keeps the reserve"() {
    const w = world({ settings: { reserve: 950 } }); w.fixed = "z";
    assert.ok((await w.buyNow()).error); assert.equal(w.posts.length, 0);
  },
  async "every text exists in 10 languages with the same placeholders"() {
    const w = world();
    const rows = vm.runInContext("Object.entries(STR)", w.ctx);
    for (const [key, row] of rows) {
      assert.equal(row.length, 10, key);
      const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
      for (const s of row) assert.ok(s && holes(s) === holes(row[0]), key + ": " + s);
    }
  },
};

(async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(tests)) {
    try { await test(); console.log("PASS", name); }
    catch (e) { failed++; console.log("FAIL", name, "-", e.message); }
  }
  process.exit(failed ? 1 : 0);
})();
