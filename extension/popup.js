// Popup UI. STR, LANGS, t, fmt, lang and loadLang come from i18n.js and i18n-ui.js
const $ = (s) => document.querySelector(s);
const send = (m) => chrome.runtime.sendMessage(m);
const STATES = { active: "stActive", waiting: "stWaiting", buying: "stBuying", paused: "stPaused", done: "stDone" };
const ICONS = {
  pause: "M9 6v12M15 6v12", edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", trash: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12",
  refresh: "M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6", chevron: "M6 9l6 6 6-6", check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l4 2",
};
// Digits only (Arabic-Indic digits are accepted too).
const num = (s) => Number(String(s).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/\D/g, ""));
const rs = (n) => fmt(n) + " R$";
const note = (n) => t(n.k, n.p);

// Item and seller names are written by Roblox users: always textContent, never innerHTML.
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k || k === 0));
  return node;
}
function svg(tag, attrs, ...kids) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids.filter(Boolean));
  return node;
}
const icon = (name) => svg("svg", { viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" }, svg("path", { d: ICONS[name] }));
const p = (textContent, className = "") => el("p", { textContent, className });

let pageId = null, item = null, view = "home", tab = "auto", days = 90, buying = null;
let reqs = {}, conf = {}, purchases = [], shownLang = "";
const faces = {};

// ---------- messages ----------
let toastTimer = 0;
function toast(text, kind = "bad") {
  const box = $("#toast");
  clearTimeout(toastTimer);
  box.hidden = !text;
  box.textContent = text || "";
  box.className = kind;
  if (text) toastTimer = setTimeout(() => { box.hidden = true; }, kind === "bad" ? 8000 : 4000);
}
async function call(m) {
  const res = await send(m);
  if (res?.error) toast(note(res.error));
  return res;
}
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.dataset.t);
}

// ---------- controls ----------
function stepper(value, min, max, onChange) {
  const input = el("input", { inputMode: "numeric", maxLength: 2, value });
  const set = (v) => { input.value = Math.min(max, Math.max(min, v || min)); onChange(Number(input.value)); };
  input.oninput = () => onChange(num(input.value));
  input.onchange = () => set(num(input.value));
  const box = el("div", { className: "stepper" },
    el("button", { type: "button", textContent: "−", onclick: () => set(num(input.value) - 1) }),
    input,
    el("button", { type: "button", textContent: "+", onclick: () => set(num(input.value) + 1) }));
  box.input = input;
  return box;
}
function segmented(name, value, onChange) {
  return el("div", { className: "seg" }, ...[["ask", t("askMode")], ["auto", t("autoMode")]].map(([v, text]) => el("label", {},
    el("input", { type: "radio", name, value: v, checked: v === value, onchange: () => onChange(v) }),
    el("span", { textContent: text }))));
}
function dropdown(options, value, onPick) {
  const current = Math.max(0, options.findIndex((o) => o[0] === value));
  const list = el("ul", { hidden: true, tabIndex: -1, role: "listbox" });
  const button = el("button", { type: "button" }, el("span", { textContent: options[current][1] }), icon("chevron"));
  button.setAttribute("aria-haspopup", "listbox");
  let at = current;
  const mark = () => {
    [...list.children].forEach((li, i) => li.classList.toggle("focus", i === at));
    list.children[at].scrollIntoView({ block: "nearest" });
  };
  const open = (state) => {
    list.hidden = !state;
    button.setAttribute("aria-expanded", state);
    if (!state) return;
    at = current;
    list.focus({ preventScroll: true });
    mark();
  };
  const pick = (v) => { open(false); button.focus(); onPick(v); };
  list.append(...options.map(([v, text], i) => {
    const li = el("li", { role: "option", onclick: () => pick(v) }, el("span", { textContent: text }), i === current && icon("check"));
    li.setAttribute("aria-selected", i === current);
    return li;
  }));
  button.onclick = () => open(list.hidden);
  list.onblur = () => setTimeout(() => open(false), 150);
  list.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      at = (at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
      mark();
    } else if (e.key === "Enter" || e.key === " ") pick(options[at][0]);
    else if (e.key === "Escape") { open(false); button.focus(); }
    else return;
    e.preventDefault();
  };
  return el("div", { className: "select" }, button, list);
}
// Resolves true only when the OK button is pressed.
function modal({ title, body = [], ok, check }) {
  return new Promise((done) => {
    const box = $("#modal");
    const close = (v) => { box.hidden = true; box.replaceChildren(); document.onkeydown = null; done(v); };
    const yes = el("button", { type: "button", className: "btn buy", textContent: ok, disabled: !!check, onclick: () => close(true) });
    const no = el("button", { type: "button", className: "btn", textContent: t("cancel"), onclick: () => close(false) });
    const agree = check && el("label", { className: "check" },
      el("input", { type: "checkbox", onchange: (e) => { yes.disabled = !e.target.checked; } }), el("span", { textContent: check }));
    const dialog = el("div", { className: "dialog" }, el("h2", { textContent: title }), ...body, agree, el("div", { className: "actions" }, no, yes));
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    box.replaceChildren(dialog);
    box.hidden = false;
    document.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); close(false); } };
    no.focus();
  });
}

// ---------- actions (everything that can spend asks first) ----------
function confirmSpend({ name, price, qty, mode, dry, ref, robux, lowest, ok }) {
  const total = price * qty;
  const body = [p(name, "strong"), p(t("sheetLine", { qty, price: fmt(price), total: fmt(total) }))];
  if (ref && price > ref * 1.2) body.push(p(t("warnHigh", { n: Math.round((price / ref - 1) * 100) }), "warn"));
  if (robux != null && total > robux) body.push(p(t("warnBal", { robux: fmt(robux) }), "warn"));
  if (lowest && lowest <= price) body.push(p(t("warnNow", { price: fmt(lowest) })));
  body.push(p(t(mode === "auto" ? "autoMode" : "askMode")), p(t(dry ? "dryLine" : "realBuy"), dry ? "green" : "warn"));
  return modal({ title: t("sheetNew"), body, ok, check: mode === "auto" && t("autoCheck", { total: fmt(total) }) });
}
async function start(qty) {
  const price = num($("#price").value);
  if (!(price >= 1 && qty >= 1 && qty <= 50)) return toast(t("eInput"));
  const mode = $("input[name=mode]:checked").value;
  const yes = await confirmSpend({ name: item.name, price, qty, mode, dry: conf.dryRun, ref: item.rap || item.lowest, robux: item.robux, lowest: item.lowest, ok: t("start") });
  if (yes) await call({ type: "create", id: item.id, maxPrice: price, qty, mode });
}
async function editRequest(id) {
  const r = reqs[id];
  if (!r) return;
  let qty = r.qty, mode = r.mode;
  const price = el("input", { inputMode: "numeric", maxLength: 13, value: fmt(r.maxPrice), oninput: (e) => formatMoney(e.target) });
  const field = (key, control) => el("div", { className: "field" }, el("span", { textContent: t(key) }), control);
  const body = [
    field("maxPrice", el("div", { className: "money" }, price, el("i", { textContent: "R$" }))),
    field("qty", stepper(qty, 1, 50, (v) => { qty = v; })),
    field("whenFound", segmented("editMode", mode, (v) => { mode = v; })),
  ];
  if (!(await modal({ title: t("edit"), body, ok: t("save") }))) return;
  const maxPrice = num(price.value);
  if (!(maxPrice >= 1 && Number.isInteger(qty) && qty >= 1 && qty <= 50)) return toast(t("eInput"));
  const left = qty - r.bought;
  if (left > 0 && !(await confirmSpend({ name: r.name, price: maxPrice, qty: left, mode, dry: r.dry, ref: r.rap || r.low, lowest: r.low, ok: t("save") }))) return;
  await call({ type: "edit", id, maxPrice, qty, mode });
}
async function resume(id) {
  const r = reqs[id];
  if (!r) return;
  const body = [p(r.name, "strong"), p(t("resumeLine", { n: r.qty - r.bought, price: fmt(r.maxPrice) })),
    r.note && p(note(r.note), "warn"), p(t(r.mode === "auto" ? "autoMode" : "askMode"))];
  if (await modal({ title: t("resumeQ"), body: body.filter(Boolean), ok: t("resume") })) call({ type: "resume", id });
}
// Buy one specific listing by hand.
async function buyNow(offer) {
  const dry = conf.dryRun;
  const body = [
    p(item.name, "strong"),
    el("div", { className: "offer" }, avatar(offer.sellerId),
      el("div", { className: "grow" }, el("b", { textContent: offer.seller }), el("small", { textContent: serialText(offer) })),
      el("b", { className: "price", textContent: rs(offer.price) })),
  ];
  const mine = reqs[item.id];
  if (mine && mine.status !== "done") body.push(p(t("buyNowSeparate")));
  if (item.rap && offer.price > item.rap * 1.2) body.push(p(t("vsAvg", { n: "+" + Math.round((offer.price / item.rap - 1) * 100) }), "warn"));
  body.push(p(t(dry ? "dryLine" : "realBuy"), dry ? "green" : "warn"));
  if (!(await modal({ title: t("buyNowQ"), body, ok: t("cBuy", { price: fmt(offer.price) }) }))) return;
  buying = offer.id;
  update();
  const res = await call({ type: "buyNow", assetId: item.id, cid: item.cid, instanceId: offer.id, price: offer.price, name: item.name, img: item.img, dry });
  buying = null;
  if (res?.bought) {
    toast(`${t(res.dry ? "tDry" : "tBought")}: ${rs(offer.price)}`, "good");
    if (!res.dry) {
      item.top = item.top.filter((o) => o.id !== offer.id);
      if (item.robux != null) item.robux -= offer.price;
    }
  } else if (!res?.error) toast(t("eReload"));
  update();
}
function openConfirm(id) {
  const pending = reqs[id]?.pending;
  if (!pending) return;
  const reopen = () => chrome.windows.create({ url: `confirm.html?id=${id}&t=${pending.token}`, type: "popup", width: 380, height: 640 });
  if (pending.windowId) chrome.windows.update(pending.windowId, { focused: true }).catch(reopen);
  else reopen();
}

// ---------- request cards ----------
function requestCard(r) {
  const act = (key, name, onclick) => {
    const b = el("button", { type: "button", className: "btn icon-only", title: t(key), onclick }, icon(name));
    b.setAttribute("aria-label", t(key));
    return b;
  };
  const main = (key, onclick) => el("button", { type: "button", className: "btn buy", textContent: t(key), onclick });
  const cell = (key, value, className) => el("div", {}, el("small", { textContent: t(key) }), el("b", { className, textContent: value }));
  const gap = r.low == null ? t("noListings") : r.low <= r.maxPrice ? t("inRange") : t("gap", { n: Math.ceil((r.low / r.maxPrice - 1) * 100) });
  const status = r.err && r.status === "active" ? el("span", { className: "warn", textContent: note(r.err) })
    : el("span", { className: r.status === "paused" ? "warn" : "", textContent: r.note ? note(r.note) : gap });
  const primary = r.status === "waiting" ? main("openConfirm", () => openConfirm(r.id))
    : r.status === "paused" ? main("resume", () => resume(r.id)) : el("span", { className: "grow" });
  return el("article", { className: "req " + r.status },
    el("div", { className: "req-top" },
      el("img", { className: "thumb", src: r.img || "icons/icon48.png", alt: "" }),
      el("div", { className: "grow" },
        el("a", { className: "name", textContent: r.name, title: r.name, href: `https://www.roblox.com/catalog/${r.id}`, target: "_blank" }),
        el("div", { className: "meta" }, el("small", { textContent: t(r.mode === "auto" ? "autoMode" : "askMode") }),
          r.dry && el("span", { className: "tag amber", textContent: t("dryBadge") }))),
      el("span", { className: "chip " + r.status, textContent: t(STATES[r.status]) })),
    el("div", { className: "req-nums" },
      cell("yourLimit", rs(r.maxPrice), "amber"),
      cell("lowest", r.low == null ? "–" : rs(r.low), r.low != null && r.low <= r.maxPrice ? "green" : "")),
    el("div", { className: "bar" }, el("i", { style: `width:${(r.bought / r.qty) * 100}%` })),
    el("div", { className: "req-foot" }, el("span", { textContent: t("progress", { b: r.bought, q: r.qty }) }), el("span", { textContent: t("spent", { v: fmt(r.spent) }) })),
    el("div", { className: "req-foot" }, status, r.status === "active" && el("span", { className: "ago" })),
    el("div", { className: "actions" }, primary,
      (r.status === "active" || r.status === "waiting") && act("pause", "pause", () => call({ type: "pause", id: r.id })),
      r.status !== "buying" && act("edit", "edit", () => editRequest(r.id)),
      act("remove", "trash", () => call({ type: "remove", id: r.id }))));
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
// An open request's limit wins over whatever is still typed in the hidden form.
function currentLimit() {
  const r = reqs[item.id];
  return (r && r.status !== "done" && r.maxPrice) || num($("#price").value) || 0;
}
// Returns true when the box needs to be drawn again.
function changed(box, ...parts) {
  const sig = JSON.stringify([lang, ...parts]);
  if (box.dataset.sig === sig) return false;
  box.dataset.sig = sig;
  return true;
}
function renderHead() {
  const box = $("#itemHead");
  if (!changed(box, item.lowest, item.rap)) return;
  const quote = (key, v) => el("div", { className: "quote" }, el("small", { textContent: t(key) }), el("b", { textContent: v == null ? "–" : rs(v) }));
  const diff = item.lowest && item.rap ? Math.round((item.lowest / item.rap - 1) * 100) : null;
  box.replaceChildren(el("div", { className: "item-head" },
    el("img", { className: "art", src: item.img || "icons/icon128.png", alt: "" }),
    el("div", { className: "grow" }, el("h1", { textContent: item.name, title: item.name }),
      el("div", { className: "quotes" }, quote("lowest", item.lowest), quote("average", item.rap),
        diff != null && el("span", { className: "delta " + (diff <= 0 ? "green" : "red"), title: t("vsAvg", { n: (diff > 0 ? "+" : "") + diff }), textContent: (diff > 0 ? "+" : "") + diff + "%" })))));
}
function formatMoney(input) {
  const value = num(input.value);
  input.value = value ? fmt(Math.min(value, 999999999)) : "";
}
function setPrice(value) {
  $("#price").value = value ? fmt(value) : "";
  totals();
}
function renderMeter() {
  const prices = item.top.map((o) => o.price);
  const base = [item.lowest, item.rap, ...prices].filter(Boolean);
  $(".meter").hidden = !base.length;
  if (!base.length) return;
  const range = $("#range");
  const price = num($("#price").value);
  const min = Math.max(1, Math.floor(Math.min(...base) * 0.88));
  const max = Math.ceil(Math.max(item.rap || 0, item.lowest || 0, ...prices.slice(0, 6)) * 1.04);
  range.min = min;
  range.max = max;
  if (document.activeElement !== range) range.value = price || min;
  $("#ticks").replaceChildren(...prices.filter((v) => v <= max).map((v) =>
    el("i", { className: v <= price ? "hit" : "", style: `left:${((v - min) / (max - min || 1)) * 100}%` })));
  const hits = prices.filter((v) => v <= price).length;
  $("#match").textContent = !price ? "" : hits ? t("match", { n: hits }) : t("noMatch");
  $("#match").className = hits ? "green" : "";
}
function renderChips() {
  const chip = (textContent, value) => value >= 1 && el("button", { type: "button", textContent, onclick: () => setPrice(Math.floor(value)) });
  $("#chips").replaceChildren(...[chip(t("lowest"), item.lowest), chip(t("average") + " \u2066−10%\u2069", item.rap * 0.9), chip(t("average") + " \u2066−20%\u2069", item.rap * 0.8)].filter(Boolean));
}
function totals() {
  const price = num($("#price").value), qty = num(qtyStep.input.value);
  $("#total").textContent = price && qty ? rs(price * qty) : "–";
  $("#many").textContent = t("buyN", { n: qty || 1 });
  const gain = item?.rap && price ? Math.floor(item.rap * 0.7) - price : null;
  $("#resale").textContent = gain == null ? "" : t("resale", { v: (gain > 0 ? "+" : "") + fmt(gain) });
  $("#resale").className = gain > 0 ? "green" : "";
  if (item) renderMeter();
}

function avatar(sellerId) {
  const img = el("img", { className: "avatar", alt: "" });
  if (faces[sellerId]) img.src = faces[sellerId];
  return img;
}
const serialText = (offer) => (offer.serial ? t("serial", { n: offer.serial }) : t("noSerial"));
async function loadAvatars() {
  const ids = [...new Set(item.top.map((o) => o.sellerId))].filter((id) => !(id in faces));
  if (!ids.length) return;
  for (const id of ids) faces[id] = "";
  const res = await send({ type: "avatars", ids });
  Object.assign(faces, res?.urls);
  update();
}
function renderSellers() {
  const box = $("#p-sellers");
  const limit = currentLimit();
  loadAvatars();
  if (!changed(box, limit, buying, item.top, item.top.map((o) => faces[o.sellerId]))) return;
  const again = el("button", { type: "button", className: "btn small icon-only", title: t("refresh"), onclick: () => refresh(true) }, icon("refresh"));
  again.setAttribute("aria-label", t("refresh"));
  const rows = item.top.map((o) => {
    const own = o.sellerId === item.userId;
    return el("li", {}, avatar(o.sellerId),
      el("div", { className: "who" }, el("b", { textContent: o.seller }), el("small", { textContent: serialText(o) })),
      el("span", { className: "price" + (o.price <= limit ? " hit" : ""), textContent: rs(o.price) }),
      el("button", { type: "button", className: "btn small row-buy", textContent: t(own ? "yours" : "buy"), disabled: own || !!buying, onclick: () => buyNow(o) }));
  });
  box.replaceChildren(el("div", { className: "list-head" }, el("b", { textContent: t("listings") }), again),
    rows.length ? el("ul", { className: "sellers" }, ...rows) : p(t("noListings"), "notice"));
}
async function refresh(loud) {
  const res = await (loud ? call : send)({ type: "peek", cid: item.cid });
  if (!res?.top) return;
  Object.assign(item, { top: res.top, lowest: res.lowest });
  update();
}

function chart(points, limit) {
  const W = 340, H = 156, top = 8, bottom = 18;
  const values = points.map((pt) => pt[1]).concat(limit ? [limit] : []);
  let min = Math.min(...values), max = Math.max(...values);
  const pad = (max - min) * 0.1 || max * 0.1;
  min = Math.max(0, min - pad);
  max += pad;
  const first = points[0][0], last = points.at(-1)[0], span = last - first || 1;
  const x = (at) => ((at - first) / span) * W;
  const y = (v) => top + ((max - v) / (max - min)) * (H - top - bottom);
  const path = points.map(([at, v]) => `${x(at).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const date = (at) => new Date(at).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const label = (text, attrs) => {
    const node = svg("text", { class: "axis", ...attrs });
    node.textContent = text;
    return node;
  };
  const cursor = svg("line", { class: "cursor", y1: top, y2: H - bottom, x1: -9, x2: -9 });
  const dot = svg("circle", { class: "dot", r: 4, cx: -9, cy: -9 });
  const picture = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart" },
    svg("line", { class: "grid", x1: 0, x2: W, y1: H - bottom, y2: H - bottom }),
    svg("polygon", { class: "area", points: `0,${H - bottom} ${path} ${W},${H - bottom}` }),
    svg("polyline", { class: "trend", points: path }),
    limit && svg("line", { class: "limit", x1: 0, x2: W, y1: y(limit), y2: y(limit) }),
    cursor, dot,
    label(date(first), { x: 0, y: H - 4 }),
    label(date(last), { x: W, y: H - 4, "text-anchor": "end" }));
  const tip = el("div", { className: "tip", hidden: true });
  const move = (px, py) => {
    cursor.setAttribute("x1", px);
    cursor.setAttribute("x2", px);
    dot.setAttribute("cx", px);
    dot.setAttribute("cy", py);
  };
  picture.onpointermove = (e) => {
    const rect = picture.getBoundingClientRect();
    const at = first + ((e.clientX - rect.left) / rect.width) * span;
    const near = points.reduce((a, b) => (Math.abs(b[0] - at) < Math.abs(a[0] - at) ? b : a));
    move(x(near[0]), y(near[1]));
    tip.textContent = `${date(near[0])}   ${rs(near[1])}`;
    tip.hidden = false;
    tip.style.left = Math.min(Math.max((x(near[0]) / W) * rect.width - 40, 6), rect.width - 110) + "px";
  };
  picture.onpointerleave = () => { tip.hidden = true; move(-9, -9); };
  return el("div", { className: "chart-box" }, picture, tip);
}
function renderChart() {
  const box = $("#p-chart");
  const limit = currentLimit();
  if (!changed(box, days, limit, item.points.length)) return;
  const end = item.points.at(-1)?.[0] || 0;
  const points = item.points.filter((pt) => pt[0] >= end - days * 86400000);
  const ranges = el("div", { className: "chips" }, ...[30, 90, 180].map((d) => {
    const b = el("button", { type: "button", textContent: t("days", { n: d }), onclick: () => { days = d; renderChart(); } });
    b.setAttribute("aria-pressed", d === days);
    return b;
  }));
  if (points.length < 2) return box.replaceChildren(ranges, p(t("noHistory"), "notice"));
  const values = points.map((pt) => pt[1]);
  const stat = (key, v) => el("div", {}, el("small", { textContent: t(key) }), el("b", { textContent: rs(v) }));
  box.replaceChildren(ranges, chart(points, limit), el("div", { className: "stats3" },
    stat("low", Math.min(...values)), stat("high", Math.max(...values)),
    stat("average", Math.round(values.reduce((a, b) => a + b, 0) / values.length))));
}

// ---------- pages ----------
function renderHome(list) {
  const box = $("#list");
  $("#homeFoot").hidden = !list.length;
  if (list.length) {
    box.dataset.sig = "";
    return keyed(box, list);
  }
  if (!changed(box, "empty")) return;
  box.replaceChildren(el("div", { className: "empty" },
    el("img", { src: "icons/icon128.png", alt: "" }),
    el("h1", { textContent: t("emptyTitle") }),
    el("ol", { className: "steps" }, ...["step1", "step2", "step3"].map((k) => el("li", { textContent: t(k) }))),
    el("small", { textContent: t("closeNote") })));
}
function renderItem() {
  const limited = !!item?.limited;
  $("#subtabs").hidden = !limited;
  const shown = limited ? tab : "auto";
  for (const name of ["auto", "sellers", "chart"]) {
    $("#p-" + name).hidden = shown !== name;
    $(`[data-tab=${name}]`).setAttribute("aria-selected", shown === name);
  }
  const mine = reqs[pageId];
  keyed($("#mine"), mine ? [mine] : []);
  $("#form").hidden = !limited || !!(mine && mine.status !== "done");
  if (!item) return;
  if (mine?.checked && (mine.status === "active" || mine.status === "waiting")) Object.assign(item, { lowest: mine.low, top: mine.top || item.top });
  renderHead();
  if (!limited) return $("#mine").replaceChildren(p(t("notLimited"), "notice"));
  if (tab === "auto") totals();
  if (tab === "sellers") renderSellers();
  if (tab === "chart") renderChart();
}
function renderHistory() {
  const box = $("#v-hist");
  if (!changed(box, purchases.length, purchases[0]?.time)) return;
  if (!purchases.length) return box.replaceChildren(el("div", { className: "empty" }, icon("clock"), p(t("histEmpty"), "muted")));
  const real = purchases.filter((h) => !h.dry);
  box.replaceChildren(
    el("div", { className: "total-card" },
      el("b", { textContent: t("histTotal", { v: fmt(real.reduce((sum, h) => sum + h.price, 0)) }) }),
      el("small", { textContent: t("purchases", { n: real.length }) })),
    el("ul", { className: "hist" }, ...purchases.map((h) => el("li", {},
      el("img", { className: "thumb", src: h.img || "icons/icon48.png", alt: "" }),
      el("div", { className: "grow" },
        el("a", { className: "name", textContent: h.name, href: `https://www.roblox.com/catalog/${h.id}`, target: "_blank" }),
        el("div", { className: "meta" },
          el("small", { textContent: new Date(h.time).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) }),
          h.dry && el("span", { className: "tag amber", textContent: t("dryBadge") }),
          h.unknown && el("span", { className: "tag", textContent: t("unsure") }))),
      el("span", { className: "price", textContent: rs(h.price) })))));
}
function renderSettings({ updAvail, updReady }) {
  if (changed($("#langBox"), conf.lang)) {
    $("#langBox").replaceChildren(dropdown([["auto", t("langAuto")], ...Object.entries(LANGS)], conf.lang, (v) => call({ type: "settings", lang: v })));
  }
  if (document.activeElement !== $("#reserve")) $("#reserve").value = conf.reserve;
  if (document.activeElement !== intervalStep.input) intervalStep.input.value = conf.interval;
  $("#dryRun").checked = conf.dryRun;
  $("#sound").checked = conf.sound;
  $("#ver").textContent = t("version", { v: chrome.runtime.getManifest().version });
  const box = $("#update");
  box.hidden = !updReady && !updAvail;
  if (!changed(box, updReady, updAvail?.v)) return;
  if (updReady) {
    box.replaceChildren(el("span", { textContent: t("updReady", { v: updReady }) }),
      el("button", { type: "button", className: "btn small", textContent: t("loadNow"), onclick: () => send({ type: "updateNow" }) }));
  } else if (updAvail) {
    box.replaceChildren(el("a", { textContent: t("updAvail", { v: updAvail.v }), href: updAvail.url, target: "_blank" }));
  }
}

function update() {
  const list = Object.values(reqs);
  $("#dry").hidden = !conf.dryRun;
  $("#count").textContent = list.length || "";
  $("nav [data-view=item]").hidden = !pageId;
  for (const name of ["home", "item", "hist", "set"]) {
    $("#v-" + name).hidden = view !== name;
    const button = $(`nav [data-view=${name}]`);
    if (view === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (item?.robux != null) {
    $("#robux").textContent = rs(item.robux);
    $("#robux").hidden = false;
  }
  if (view === "home") renderHome(list);
  if (view === "item") renderItem();
  if (view === "hist") renderHistory();
  tickAgo();
}
async function paint() {
  const session = await chrome.storage.session.get("reqs");
  const store = await chrome.storage.local.get(["settings", "history", "updAvail", "updReady"]);
  await loadLang();
  reqs = session.reqs || {};
  conf = { dryRun: true, reserve: 0, interval: 2, sound: true, lang: "auto", ...store.settings };
  purchases = store.history || [];
  if (shownLang !== lang) {
    shownLang = lang;
    applyLang();
    const mode = $("input[name=mode]:checked")?.value || "ask";
    $("#modeBox").replaceChildren(segmented("mode", mode, () => {}));
    if (item) renderChips();
  }
  update();
  renderSettings(store);
}

// ---------- start ----------
const qtyStep = stepper(1, 1, 50, () => totals());
const intervalStep = stepper(2, 1, 25, (v) => { if (v >= 1 && v <= 25) call({ type: "settings", interval: v }); });
$("#qtyBox").append(qtyStep);
$("#intervalBox").append(intervalStep);
for (const button of document.querySelectorAll("nav button")) {
  button.onclick = () => {
    view = button.dataset.view;
    toast("");
    $("#updState").textContent = "";
    $("#main").scrollTop = 0;
    paint();
  };
}
for (const button of document.querySelectorAll("[data-tab]")) {
  button.onclick = () => {
    tab = button.dataset.tab;
    $("#main").scrollTop = 0;
    update();
  };
}
$("#price").oninput = (e) => { formatMoney(e.target); totals(); };
$("#range").oninput = (e) => setPrice(Number(e.target.value));
$("#one").onclick = () => start(1);
$("#form").onsubmit = (e) => { e.preventDefault(); start(num(qtyStep.input.value)); };
$("#stopAll").onclick = () => call({ type: "removeAll" });
$("#reserve").onchange = (e) => { if (e.target.value.trim()) call({ type: "settings", reserve: num(e.target.value) }); };
$("#sound").onchange = (e) => call({ type: "settings", sound: e.target.checked });
$("#dryRun").onchange = async (e) => {
  const dryRun = e.target.checked;
  if (!dryRun && !(await modal({ title: t("realQ"), body: [p(t("realLine"), "warn")], ok: t("turnOn") }))) return paint();
  call({ type: "settings", dryRun });
};
$("#check").onclick = async () => {
  const res = await call({ type: "checkUpdate" });
  if (res && !res.error) $("#updState").textContent = res.upd ? t("updAvail", { v: res.upd.v }) : t("upToDate");
};
$("#toast").onclick = () => toast("");
chrome.storage.onChanged.addListener(paint);
setInterval(tickAgo, 1000);
// Keeps the listings fresh, only while nothing is being searched for (to stay under Roblox's rate limit).
setInterval(() => {
  if (view !== "item" || !item?.limited || buying || Object.values(reqs).some((r) => ["active", "waiting", "buying"].includes(r.status))) return;
  refresh(false);
}, 7000);

(async () => {
  const [page] = await chrome.tabs.query({ active: true, currentWindow: true });
  pageId = page?.url?.match(/^https:\/\/www\.roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?catalog\/(\d+)/i)?.[1] || null;
  if (pageId) view = "item";
  await paint();
  if (!pageId) return;
  const res = await call({ type: "info", id: pageId });
  $("#loading").hidden = true;
  if (!res || res.error) return;
  item = { ...res, top: res.top || [], points: res.points || [] };
  renderChips();
  update();
})();
