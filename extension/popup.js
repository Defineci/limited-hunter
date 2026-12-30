// STR, LANGS, t, fmt, lang and loadLang come from i18n.js
STR.tabHome = ["Home","Ana menü","Inicio","Início","Accueil","Start","Главная","Beranda","主页","الرئيسية"];
// Arabic is right-to-left: keep "95 R$" from being shown as "$R 95".
for (const row of Object.values(STR)) row[9] = row[9].replace(/(\{\w+\} )?R\$/g, "\u2066$&\u2069");

const $ = (s) => document.querySelector(s);
const send = (m) => chrome.runtime.sendMessage(m);
const STATES = { active: "stActive", waiting: "stWaiting", buying: "stBuying", paused: "stPaused", done: "stDone" };
// Digits only (Arabic-Indic digits are accepted too).
const num = (s) => Number(String(s).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/\D/g, ""));

// Item names are written by Roblox users: always textContent, never innerHTML.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
}
function svg(tag, attrs, ...kids) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids.filter(Boolean));
  return node;
}

let pageId = null, item = null, view = "home", reqs = {}, conf = {}, shownLang = "";

function showMsg(note) {
  $("#msg").hidden = !note;
  $("#msg").textContent = note ? t(note.k, note.p) : "";
  if (note) scrollTo(0, 0);
}
async function call(m) {
  const res = await send(m);
  showMsg(res?.error);
  return res;
}
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.dataset.t);
  $("#lang").replaceChildren(el("option", { value: "auto", textContent: t("langAuto") }),
    ...Object.entries(LANGS).map(([value, textContent]) => el("option", { value, textContent })));
}

// ---------- confirmations ----------
// Resolves true only when the OK button is pressed.
function sheet(title, nodes, okText, mustCheck) {
  return new Promise((done) => {
    const box = $("#sheet");
    const close = (v) => { box.hidden = true; box.replaceChildren(); document.body.classList.remove("modal"); done(v); };
    const ok = el("button", { type: "button", className: "buy", textContent: okText, disabled: !!mustCheck, onclick: () => close(true) });
    const cancel = el("button", { type: "button", textContent: t("cancel"), onclick: () => close(false) });
    const check = mustCheck && el("label", { className: "check" },
      el("input", { type: "checkbox", onchange: (e) => { ok.disabled = !e.target.checked; } }), el("span", { textContent: mustCheck }));
    box.replaceChildren(el("div", { className: "card stack" }, el("h1", { textContent: title }), ...nodes, check, el("div", { className: "actions" }, cancel, ok)));
    box.hidden = false;
    document.body.classList.add("modal");
    cancel.focus();
  });
}
const line = (textContent, className = "") => el("p", { textContent, className });

// The last step before anything may be bought: shows exactly what can be spent.
function confirmSpend({ name, price, qty, mode, dry, ref, robux, lowest, ok }) {
  const total = price * qty;
  const lines = [line(name, "strong"), line(t("sheetLine", { qty, price: fmt(price), total: fmt(total) }))];
  if (ref && price > ref * 1.2) lines.push(line(t("warnHigh", { n: Math.round((price / ref - 1) * 100) }), "warn"));
  if (robux != null && total > robux) lines.push(line(t("warnBal", { robux: fmt(robux) }), "warn"));
  if (lowest && lowest <= price) lines.push(line(t("warnNow", { price: fmt(lowest) })));
  lines.push(line(t(mode === "auto" ? "autoMode" : "askMode"), "muted"), line(t(dry ? "dryLine" : "realBuy"), dry ? "good" : "warn"));
  return sheet(t("sheetNew"), lines, ok, mode === "auto" && t("autoCheck", { total: fmt(total) }));
}

async function start(qty) {
  const price = num($("#price").value);
  if (!(price >= 1 && qty >= 1 && qty <= 50)) return showMsg({ k: "eInput" });
  showMsg(null);
  const mode = $("input[name=mode]:checked").value;
  const yes = await confirmSpend({ name: item.name, price, qty, mode, dry: conf.dryRun, ref: item.rap || item.lowest, robux: item.robux, lowest: item.lowest, ok: t("start") });
  if (yes) await call({ type: "create", id: item.id, maxPrice: price, qty, mode });
}

async function editRequest(id) {
  const r = reqs[id];
  const price = el("input", { inputMode: "numeric", maxLength: 13, value: fmt(r.maxPrice), oninput: (e) => formatMoney(e.target) });
  const qty = el("input", { type: "number", min: 1, max: 50, value: r.qty });
  const mode = el("select", {}, el("option", { value: "ask", textContent: t("askMode") }), el("option", { value: "auto", textContent: t("autoMode") }));
  mode.value = r.mode;
  const field = (key, input) => el("label", {}, el("span", { textContent: t(key) }), input);
  if (!(await sheet(t("edit"), [field("maxPrice", price), field("qty", qty), mode], t("save")))) return;
  const maxPrice = num(price.value), count = Number(qty.value);
  if (!(maxPrice >= 1 && Number.isInteger(count) && count >= 1 && count <= 50)) return showMsg({ k: "eInput" });
  const left = count - r.bought;
  if (left > 0 && !(await confirmSpend({ name: r.name, price: maxPrice, qty: left, mode: mode.value, dry: r.dry, ref: r.rap || r.low, lowest: r.low, ok: t("save") }))) return;
  await call({ type: "edit", id, maxPrice, qty: count, mode: mode.value });
}

async function resume(id) {
  const r = reqs[id];
  const lines = [line(r.name, "strong"), line(t("resumeLine", { n: r.qty - r.bought, price: fmt(r.maxPrice) })),
    r.note && line(t(r.note.k, r.note.p), "warn"), line(t(r.mode === "auto" ? "autoMode" : "askMode"), "muted")];
  if (await sheet(t("resumeQ"), lines.filter(Boolean), t("resume"))) call({ type: "resume", id });
}

function openConfirm(id) {
  const p = reqs[id]?.pending;
  if (!p) return;
  const reopen = () => chrome.windows.create({ url: `confirm.html?id=${id}&t=${p.token}`, type: "popup", width: 380, height: 640 });
  if (p.windowId) chrome.windows.update(p.windowId, { focused: true }).catch(reopen);
  else reopen();
}

// ---------- request cards ----------
const stat = (key, value, cls = "") => el("div", { className: "stat " + cls }, el("small", { textContent: t(key) }), el("b", { className: "num", textContent: fmt(value) }));

function requestCard(r) {
  const button = (key, onclick, className = "") => el("button", { type: "button", textContent: t(key), className, onclick });
  const small = (textContent, className = "") => el("small", { textContent, className });
  const gap = r.low == null ? t("noListings") : r.low <= r.maxPrice ? t("inRange") : t("gap", { n: Math.ceil((r.low / r.maxPrice - 1) * 100) });
  return el("article", { className: "card stack req " + r.status },
    el("div", { className: "head" },
      el("img", { src: r.img || "icons/icon48.png", alt: "" }),
      el("div", {},
        el("a", { textContent: r.name, title: r.name, href: `https://www.roblox.com/catalog/${r.id}`, target: "_blank" }),
        small(t(r.mode === "auto" ? "autoMode" : "askMode") + (r.dry ? " · " + t("dryBadge") : ""))),
      el("span", { className: "pill", textContent: t(STATES[r.status]) })),
    el("progress", { max: r.qty, value: r.bought }),
    el("div", { className: "split" }, small(t("progress", { b: r.bought, q: r.qty })), small(t("spent", { v: fmt(r.spent) }))),
    el("div", { className: "stats" }, stat("yourLimit", r.maxPrice, "target"), stat("lowest", r.low, r.low != null && r.low <= r.maxPrice ? "good" : "")),
    el("div", { className: "split" }, small(gap), r.status === "active" && small("", "ago")),
    r.err && r.status === "active" && small(t(r.err.k, r.err.p), "warn"),
    r.note && small(t(r.note.k, r.note.p), r.status === "paused" ? "warn" : ""),
    el("div", { className: "actions" },
      r.status === "waiting" && button("openConfirm", () => openConfirm(r.id), "buy"),
      r.status === "paused" && button("resume", () => resume(r.id), "buy"),
      (r.status === "active" || r.status === "waiting") && button("pause", () => call({ type: "pause", id: r.id })),
      r.status !== "buying" && button("edit", () => editRequest(r.id)),
      button("remove", () => call({ type: "remove", id: r.id }), "stop")));
}
// Re-creates a card only when something visible changed, so buttons are not swapped under the mouse.
function keyed(box, rows) {
  const old = new Map([...box.children].map((c) => [c.dataset.key, c]));
  const next = rows.map((r) => {
    const sig = JSON.stringify([lang, r.uid, r.status, r.bought, r.qty, r.spent, r.low, r.maxPrice, r.mode, r.note, r.err]);
    let card = old.get(r.id);
    if (!card || card.dataset.sig !== sig) {
      card = requestCard(r);
      Object.assign(card.dataset, { key: r.id, sig });
    }
    card.dataset.checked = r.checked || "";
    return card;
  });
  if (next.length !== box.children.length || next.some((c, i) => c !== box.children[i])) box.replaceChildren(...next);
}
function tickAgo() {
  for (const node of document.querySelectorAll(".ago")) {
    const at = Number(node.closest(".req").dataset.checked);
    node.textContent = at ? t("ago", { s: Math.max(0, Math.round((Date.now() - at) / 1000)) }) : "";
  }
}

// ---------- item page ----------
function chart(points, limit, lowest) {
  if (points.length < 2) return el("p", { className: "muted", textContent: t("noHistory") });
  const W = 340, H = 96;
  const values = points.map((p) => p[1]).concat(limit || [], lowest || []);
  let min = Math.min(...values), max = Math.max(...values);
  const pad = (max - min) * 0.1 || max * 0.1;
  min -= pad;
  max += pad;
  const y = (v) => ((H * (max - v)) / (max - min)).toFixed(1);
  const first = points[0][0], span = points.at(-1)[0] - first || 1;
  const path = points.map(([at, v]) => `${((W * (at - first)) / span).toFixed(1)},${y(v)}`).join(" ");
  return svg("svg", { viewBox: `0 -5 ${W} ${H + 10}`, class: "chart" },
    svg("polygon", { points: `0,${H} ${path} ${W},${H}`, class: "area" }),
    svg("polyline", { points: path, class: "trend" }),
    limit && svg("line", { x1: 0, x2: W, y1: y(limit), y2: y(limit), class: "limit" }),
    lowest && svg("circle", { cx: W - 5, cy: y(lowest), r: 4.5, class: "dot" }));
}
// An open request's limit wins over whatever is still typed in the hidden form.
function typedLimit() {
  const r = reqs[item.id];
  return (r && r.status !== "done" && r.maxPrice) || num($("#price").value) || null;
}

function renderProduct() {
  const limit = typedLimit();
  const sig = JSON.stringify([lang, limit, item.lowest]);
  if ($("#product").dataset.sig === sig) return;
  $("#product").dataset.sig = sig;
  const legend = (key, className) => el("span", { className, textContent: t(key) });
  $("#product").replaceChildren(
    el("div", { className: "product" },
      el("span", { className: "scope" }, el("img", { src: item.img || "icons/icon128.png", alt: "" })),
      el("div", {}, el("h1", { textContent: item.name }), el("div", { className: "stats" }, stat("lowest", item.lowest), stat("average", item.rap)))),
    item.limited
      ? el("div", { className: "card" }, chart(item.points, limit, item.lowest),
          el("div", { className: "legend" }, legend("average", "l1"), legend("yourLimit", "l2"), legend("lowest", "l3")))
      : el("p", { className: "card warn", textContent: t("notLimited") }));
}
function renderListings() {
  const limit = typedLimit() || 0;
  $("#listings").hidden = !item.limited;
  $("#listings").replaceChildren(el("h2", { textContent: t("listings") }),
    ...(item.top.length
      ? item.top.map((o) => el("div", { className: "split" + (o.price <= limit ? " good" : "") },
          el("b", { className: "num", textContent: fmt(o.price) + " R$" }), el("small", { textContent: o.serial ? "#" + o.serial : "" })))
      : [el("p", { className: "muted", textContent: t("noListings") })]));
}
function renderChips() {
  const chip = (textContent, value) => value >= 1 && el("button", { type: "button", textContent, onclick: () => { $("#price").value = fmt(Math.floor(value)); totals(); } });
  $("#chips").replaceChildren(...[chip(t("lowest"), item.lowest), chip(t("average") + " \u2066−10%\u2069", item.rap * 0.9), chip(t("average") + " \u2066−20%\u2069", item.rap * 0.8)].filter(Boolean));
}
function formatMoney(input) {
  const value = num(input.value);
  input.value = value ? fmt(Math.min(value, 999999999)) : "";
}
function totals() {
  const price = num($("#price").value), qty = num($("#qty").value);
  $("#total").textContent = price && qty ? fmt(price * qty) + " R$" : "–";
  $("#many").textContent = t("buyN", { n: qty || 1 });
  const gain = item?.rap && price ? Math.floor(item.rap * 0.7) - price : null;
  $("#resale").textContent = gain == null ? "" : t("resale", { v: (gain > 0 ? "+" : "") + fmt(gain) });
  $("#resale").className = gain > 0 ? "good" : "";
  if (item) {
    renderProduct();
    renderListings();
  }
}

// ---------- pages ----------
function paintHistory(history) {
  const spent = history.filter((h) => !h.dry).reduce((sum, h) => sum + h.price, 0);
  $("#v-hist").replaceChildren(...(history.length ? [
    el("p", { className: "card strong", textContent: t("histTotal", { v: fmt(spent) }) }),
    ...history.map((h) => el("div", { className: "card split" },
      el("div", {},
        el("a", { textContent: h.name, href: `https://www.roblox.com/catalog/${h.id}`, target: "_blank" }),
        el("small", { textContent: [new Date(h.time).toLocaleString(lang), h.dry && t("dryBadge"), h.unknown && t("unsure")].filter(Boolean).join(" · ") })),
      el("b", { className: "num", textContent: fmt(h.price) + " R$" }))),
  ] : [el("p", { className: "card muted", textContent: t("histEmpty") })]));
}
function paintSettings({ updAvail, updReady }) {
  const set = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value; };
  $("#lang").value = conf.lang;
  set("#reserve", conf.reserve);
  set("#interval", conf.interval);
  $("#dryRun").checked = conf.dryRun;
  $("#sound").checked = conf.sound;
  $("#ver").textContent = t("version", { v: chrome.runtime.getManifest().version });
  const box = $("#update");
  box.hidden = !updReady && !updAvail;
  if (updReady) {
    box.replaceChildren(el("span", { textContent: t("updReady", { v: updReady }) }),
      el("button", { type: "button", textContent: t("loadNow"), onclick: () => send({ type: "updateNow" }) }));
  } else if (updAvail) {
    box.replaceChildren(el("a", { textContent: t("updAvail", { v: updAvail.v }), href: updAvail.url, target: "_blank" }));
  }
}

async function paint() {
  const session = await chrome.storage.session.get("reqs");
  const store = await chrome.storage.local.get(["settings", "history", "updAvail", "updReady"]);
  await loadLang();
  reqs = session.reqs || {};
  conf = { dryRun: true, reserve: 0, interval: 2, sound: true, lang: "auto", ...store.settings };
  if (shownLang !== lang) {
    shownLang = lang;
    applyLang();
    if (item) renderChips();
  }

  const list = Object.values(reqs);
  $("#dry").hidden = !conf.dryRun;
  $("#count").textContent = list.length || "";
  $("nav [data-view=item]").hidden = !pageId;
  for (const name of ["home", "item", "hist", "set"]) {
    $("#v-" + name).hidden = view !== name;
    const tab = $(`nav [data-view=${name}]`);
    if (view === name) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }

  if (list.length) keyed($("#list"), list);
  else $("#list").replaceChildren(el("div", { className: "card empty" }, el("img", { src: "icons/icon128.png", alt: "" }), line(t("empty"))));
  $("#stopAll").hidden = !list.length;

  const mine = pageId && reqs[pageId];
  keyed($("#mine"), mine ? [mine] : []);
  $("#form").hidden = !item?.limited || !!(mine && mine.status !== "done");
  if (item) {
    if (mine?.checked && (mine.status === "active" || mine.status === "waiting")) Object.assign(item, { lowest: mine.low, top: mine.top });
    totals();
  }
  if (view === "hist") paintHistory(store.history || []);
  paintSettings(store);
  tickAgo();
}

// ---------- events ----------
for (const button of document.querySelectorAll("nav button")) {
  button.onclick = () => {
    view = button.dataset.view;
    showMsg(null);
    $("#updState").textContent = "";
    scrollTo(0, 0);
    paint();
  };
}
for (const button of document.querySelectorAll("[data-step]")) {
  button.onclick = () => {
    $("#qty").value = Math.min(50, Math.max(1, num($("#qty").value) + Number(button.dataset.step)));
    totals();
  };
}
$("#price").oninput = (e) => { formatMoney(e.target); totals(); };
$("#qty").oninput = totals;
$("#one").onclick = () => start(1);
$("#form").onsubmit = (e) => { e.preventDefault(); start(num($("#qty").value)); };
$("#stopAll").onclick = () => call({ type: "removeAll" });
$("#lang").onchange = (e) => call({ type: "settings", lang: e.target.value });
$("#reserve").onchange = (e) => { if (e.target.value.trim()) call({ type: "settings", reserve: num(e.target.value) }); };
$("#interval").onchange = (e) => call({ type: "settings", interval: Number(e.target.value) });
$("#sound").onchange = (e) => call({ type: "settings", sound: e.target.checked });
$("#dryRun").onchange = async (e) => {
  const dryRun = e.target.checked;
  if (!dryRun && !(await sheet(t("realQ"), [line(t("realLine"), "warn")], t("turnOn")))) return paint();
  call({ type: "settings", dryRun });
};
$("#check").onclick = async () => {
  const res = await call({ type: "checkUpdate" });
  if (res && !res.error) $("#updState").textContent = res.upd ? t("updAvail", { v: res.upd.v }) : t("upToDate");
};
chrome.storage.onChanged.addListener(paint);
setInterval(tickAgo, 1000);
// Keeps the item page fresh, only while nothing is being searched for (to stay under Roblox's rate limit).
setInterval(async () => {
  if (view !== "item" || !item?.limited || Object.values(reqs).some((r) => ["active", "waiting", "buying"].includes(r.status))) return;
  const res = await send({ type: "peek", cid: item.cid });
  if (res?.top) {
    Object.assign(item, { top: res.top, lowest: res.lowest });
    totals();
  }
}, 6000);

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  pageId = tab?.url?.match(/^https:\/\/www\.roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?catalog\/(\d+)/i)?.[1] || null;
  if (pageId) view = "item";
  await paint();
  if (!pageId) return;
  const res = await call({ type: "info", id: pageId });
  $("#loading").hidden = true;
  if (!res || res.error) return;
  item = res;
  if (item.robux != null) {
    $("#robux").textContent = fmt(item.robux) + " R$";
    $("#robux").hidden = false;
  }
  renderChips();
  paint();
})();
