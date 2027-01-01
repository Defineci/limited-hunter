// The window that asks before a purchase. STR, t, fmt, lang and loadLang come from i18n.js and i18n-ui.js
const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);

(async () => {
  await loadLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.dataset.t);

  const { reqs = {} } = await chrome.storage.session.get("reqs");
  const { settings = {} } = await chrome.storage.local.get("settings");
  const r = reqs[q.get("id")];
  const closeOnly = (note) => {
    $("#msg").textContent = t(note.k, note.p);
    $("#yes").hidden = true;
    $("#no").disabled = false;
    $("#no").textContent = t("cClose");
    $("#no").onclick = () => window.close();
  };
  if (!r || r.pending?.token !== q.get("t")) {
    for (const s of [".offer", ".countdown", "#img", "#price"]) $(s).hidden = true;
    return closeOnly({ k: "cExpired" });
  }

  const { offer, expires } = r.pending;
  const sellerId = offer.seller.sellerId;
  $("#img").src = r.img || "icons/icon128.png";
  $("#name").textContent = r.name;
  $("#price").textContent = fmt(offer.price) + " R$";
  if (r.rap) {
    const diff = Math.round((offer.price / r.rap - 1) * 100);
    $("#vs").textContent = t("vsAvg", { n: (diff > 0 ? "+" : "") + diff }).replace(/%([+-])/, "$1%"); // Turkish: -%24
    $("#vs").className = "delta " + (diff <= 0 ? "green" : "red");
    $("#vs").hidden = false;
  }
  $("#seller").textContent = String(offer.seller.name || sellerId);
  $("#serial").textContent = offer.serialNumber ? t("serial", { n: offer.serialNumber }) : t("noSerial");
  $("#detail").textContent = t("cDetail", { n: r.bought + 1, q: r.qty, price: fmt(r.maxPrice) });
  chrome.runtime.sendMessage({ type: "avatars", ids: [sellerId] }).then((res) => {
    if (res?.urls?.[sellerId]) $("#avatar").src = res.urls[sellerId];
  });
  $("#dry").hidden = !r.dry;
  $("#yes").textContent = t("cBuy", { price: fmt(offer.price) });
  // Short delay against accidental clicks. The Buy button never gets focus, so Enter cannot buy by itself.
  setTimeout(() => { $("#yes").disabled = false; }, 400);

  const tick = () => {
    const ms = expires - Date.now();
    $("#left").style.width = Math.max(0, ms / 450) + "%"; // the offer lasts 45 s
    if (ms <= 0) window.close();
  };
  const timer = setInterval(tick, 250);
  tick();

  const answer = async (ok) => {
    $("#yes").disabled = $("#no").disabled = true;
    clearInterval(timer);
    const res = await chrome.runtime.sendMessage({ type: "confirm", id: r.id, token: q.get("t"), ok });
    if (res?.error) closeOnly(res.error);
    else window.close();
  };
  $("#yes").onclick = () => answer(true);
  $("#no").onclick = () => answer(false);

  if (settings.sound !== false) {
    try {
      const audio = new AudioContext();
      for (const [freq, at] of [[660, 0], [990, 0.16]]) {
        const tone = audio.createOscillator(), gain = audio.createGain();
        tone.frequency.value = freq;
        gain.gain.value = 0.15;
        tone.connect(gain).connect(audio.destination);
        tone.start(audio.currentTime + at);
        tone.stop(audio.currentTime + at + 0.13);
      }
    } catch (e) { /* no sound is fine */ }
  }
})();
