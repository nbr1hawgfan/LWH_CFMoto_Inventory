/* Load securement training: watch CFMOTO's video, then sign their acknowledgment (Form VTTA 20261104).
   Used by the Training tab and by training.html, the no-PIN page for the dock and temps.
   YouTube, Vimeo and video files are watched inside the page and can't be skipped ahead. A link the page can't play
   (SharePoint, for example) opens in its own window and the form unlocks after the minutes set with the link. */
(function () {
  "use strict";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const FORM = { no: "VTTA 20261104", title: "Vehicle Transportation Training Acknowledgment", says: ["I watched the CFMOTO vehicle transportation training video in its entirety.",
    "I understand the securement requirements presented in this video, and I recognize their importance in preventing vehicle movement, contact, and damage during transportation.",
    "I agree to follow these requirements when handling, loading, securing, or transporting CFMOTO vehicles."] };
  function parse(url) {
    let u; const s = String(url || "").trim(); if (/^data:video\//.test(s)) return { kind: "file", src: s };
    try { u = new URL(s); } catch { return null; } if (u.protocol !== "https:") return null; const h = u.hostname.replace(/^www\.|^m\./, ""); let m;
    if (h === "youtu.be" || /(^|\.)youtube(-nocookie)?\.com$/.test(h)) { const id = h === "youtu.be" ? u.pathname.slice(1).split("/")[0] : u.searchParams.get("v") || (/\/(embed|shorts|live)\/([\w-]+)/.exec(u.pathname) || [])[2]; return id && /^[\w-]{6,20}$/.test(id) ? { kind: "youtube", id } : null; }
    if (/(^|\.)vimeo\.com$/.test(h) && (m = /\/(?:video\/)?(\d+)(?:\/(\w+))?/.exec(u.pathname))) return { kind: "vimeo", id: m[1], h: m[2] || u.searchParams.get("h") || "" };
    if (h === "drive.google.com" && (m = /\/file\/d\/([\w-]+)/.exec(u.pathname))) return { kind: "embed", src: `https://drive.google.com/file/d/${m[1]}/preview`, open: s };
    if (/\.(mp4|webm|m4v|mov)$/i.test(u.pathname)) return { kind: "file", src: s };
    return { kind: "open", src: s };
  }
  const KIND = { youtube: "Plays in the app and tracks the whole video", vimeo: "Plays in the app and tracks the whole video", file: "Plays in the app and tracks the whole video", embed: "Plays in the app. The form unlocks after the minutes you set", open: "Opens in its own window. The form unlocks after the minutes you set" };
  const script = (src, ok) => new Promise((res, rej) => { if (ok()) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("The video player didn't load. Check your connection and try again.")); document.head.appendChild(s); });

  /* Follows the furthest point reached by playing. Jumping ahead goes back to that point. */
  function tracker(p, cb) {
    let far = 0, done = false, last = Date.now();
    return async () => {
      if (done) return; const t = await p.time(), d = await p.length(), now = Date.now(), gap = (now - last) / 1000; last = now; if (!d) return;
      if (t > far + Math.max(2.5, gap * 2 + 1)) { p.seek(far); return; }
      if (t > far) far = t; const f = Math.min(1, far / d); cb.progress(f, d); if (far >= d - Math.max(1, d * .01) || (p.ended && p.ended())) { done = true; cb.progress(1, d); cb.done(100); }
    };
  }
  async function player(box, v, mins, cb) {
    let timer = null; const stop = () => { clearInterval(timer); };
    if (v.kind === "file") {
      box.innerHTML = '<video controls playsinline preload="metadata" controlslist="nodownload noplaybackrate" disablepictureinpicture></video>'; const e = box.firstChild; e.src = v.src; e.onerror = () => cb.fail("The video didn't load. Check the link and your connection.");
      e.onratechange = () => { if (e.playbackRate > 1) e.playbackRate = 1; };
      const tick = tracker({ time: () => e.currentTime, length: () => (isFinite(e.duration) ? e.duration : 0), seek: (x) => (e.currentTime = x) }, cb); timer = setInterval(tick, 300);
    } else if (v.kind === "youtube") {
      box.innerHTML = "<div></div>"; await script("https://www.youtube.com/iframe_api", () => window.YT && window.YT.Player); while (!(window.YT && window.YT.Player)) await new Promise((r) => setTimeout(r, 80));
      const y = new window.YT.Player(box.firstChild, { videoId: v.id, host: "https://www.youtube-nocookie.com", playerVars: { rel: 0, playsinline: 1, modestbranding: 1 }, events: {
        onReady: () => { const tick = tracker({ time: () => y.getCurrentTime(), length: () => y.getDuration(), seek: (x) => y.seekTo(x, true) }, cb); timer = setInterval(tick, 400); }, onPlaybackRateChange: () => { if (y.getPlaybackRate() > 1) y.setPlaybackRate(1); }, onError: () => cb.fail("YouTube won't play this video here. The owner may have turned off playing it in other apps.") } });
    } else if (v.kind === "vimeo") {
      box.innerHTML = "<div></div>"; await script("https://player.vimeo.com/api/player.js", () => window.Vimeo && window.Vimeo.Player);
      const p = new window.Vimeo.Player(box.firstChild, { url: `https://vimeo.com/${v.id}${v.h ? "/" + v.h : ""}`, responsive: true, speed: false }); p.on("error", () => cb.fail("Vimeo won't play this video here."));
      const tick = tracker({ time: () => p.getCurrentTime(), length: () => p.getDuration(), seek: (x) => p.setCurrentTime(x) }, cb); timer = setInterval(tick, 500);
    } else {
      const need = Math.max(1, Number(mins) || 5) * 60; let sec = 0, on = false;
      const go = () => { if (on) return; on = true; const t0 = Date.now(); timer = setInterval(() => { sec = (Date.now() - t0) / 1000; cb.progress(Math.min(1, sec / need), need); if (sec >= need) { stop(); cb.done(null); } }, 1000); };
      if (v.kind === "embed") { box.innerHTML = `<iframe src="${esc(v.src)}" allow="fullscreen" allowfullscreen title="Training video"></iframe>`; go(); }
      else { box.innerHTML = `<div class="vt-open"><p>This video opens in its own window. Watch all of it, then come back here to sign.</p><a class="btn primary" target="_blank" rel="noopener" href="${esc(v.src)}">Open the video</a></div>`; box.querySelector("a").onclick = go; }
    }
    return stop;
  }

  /* finger or mouse signature */
  function pad(c, on) {
    const g = c.getContext("2d"); let down = false, len = 0, p = null;
    const size = () => { const r = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1); if (!r.width) return; c.width = r.width * k; c.height = r.height * k; g.scale(k, k); g.lineWidth = 2.6; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#001A21"; len = 0; on(false); };
    const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.onpointerdown = (e) => { down = true; p = at(e); try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ } e.preventDefault(); };
    c.onpointermove = (e) => { if (!down) return; const n = at(e); g.beginPath(); g.moveTo(...p); g.lineTo(...n); g.stroke(); len += Math.hypot(n[0] - p[0], n[1] - p[1]); p = n; if (len > 60) on(true); };
    c.onpointerup = c.onpointercancel = () => { down = false; }; size();
    return { clear: size, ok: () => len > 60, png() { const w = c.width, h = c.height, d = g.getImageData(0, 0, w, h).data; let a = w, b = h, x = 0, y = 0; for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) if (d[(j * w + i) * 4 + 3]) { a = Math.min(a, i); x = Math.max(x, i); b = Math.min(b, j); y = Math.max(y, j); }
      a = Math.max(0, a - 6); b = Math.max(0, b - 6); const W = Math.min(w, x + 6) - a, Hh = Math.min(h, y + 6) - b, s = Math.min(1, 520 / W, 170 / Hh), o = document.createElement("canvas"); o.width = Math.max(1, Math.round(W * s)); o.height = Math.max(1, Math.round(Hh * s)); o.getContext("2d").drawImage(c, a, b, W, Hh, 0, 0, o.width, o.height); return o.toDataURL("image/png"); } };
  }

  /* the whole flow in one element. o: { training, name, company, sign(record) -> saved record, next: text for the last button } */
  function mount(el, o) {
    const t = o.training || {}, v = parse(t.url); let stop = null, pct = null, sig = null, alive = true;
    if (!v) { el.innerHTML = `<div class="vt-none"><h2>${esc(t.title || "Tying down CFMOTO vehicles for transport")}</h2><p>The video hasn't been added yet. Check back soon.</p></div>`; return () => {}; }
    el.innerHTML = `<div class="vtx"><div class="vt-step"><h2>1. Watch the video</h2><p class="info">${esc(t.title || "Tying down CFMOTO vehicles for transport")}. Watch all of it. The form opens when it ends.</p><div class="vt-box"></div><div class="vt-bar"><i></i></div><p class="vt-say" role="status">Not started</p></div>
      <form class="vt-step vt-form locked"><h2>2. Sign the acknowledgment</h2><p class="vt-lock">Finish the video to sign.</p><fieldset disabled><p>My signature below means:</p><ol>${FORM.says.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
        <div class="vt-grid"><label>Your full name<input name="person" autocomplete="off" maxlength="80" value="${esc(o.name || "")}"></label><label>Company<input name="company" autocomplete="off" maxlength="80" list="vtCo" value="${esc(o.company ?? "Logistics Warehouse, Inc.")}"><small>Temps: enter your staffing agency</small></label><label>Your role<input name="role" autocomplete="off" maxlength="60" list="vtRole" placeholder="Forklift operator, loader..."></label></div>
        <datalist id="vtCo"><option>Logistics Warehouse, Inc.</option></datalist><datalist id="vtRole"><option>Forklift operator</option><option>Loader</option><option>Material handler</option><option>Dock lead</option><option>Supervisor</option><option>Driver</option></datalist>
        <label class="vt-sig">Sign here with your finger or mouse<canvas></canvas></label><button type="button" class="btn small" data-clear>Clear signature</button><p class="form-err" role="alert"></p><button class="btn primary vt-go">Sign and finish</button></fieldset></form></div>`;
    const q = (s) => el.querySelector(s), form = q("form"), say = q(".vt-say"), err = q(".form-err"), mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const cb = { progress: (f, d) => { q(".vt-bar i").style.width = (f * 100).toFixed(1) + "%"; if (f < 1) say.textContent = `${mmss(f * d)} of ${mmss(d)}`; }, fail: (m) => { say.textContent = m; say.classList.add("bad"); },
      done: (p) => { if (!alive) return; pct = p; if (stop) stop(); say.textContent = "Finished. Sign below."; form.classList.remove("locked"); form.querySelector("fieldset").disabled = false; q(".vt-lock").hidden = true; sig = pad(q("canvas"), () => {}); } };
    player(q(".vt-box"), v, t.minutes, cb).then((s) => { stop = s; if (!alive) s(); }).catch((e) => cb.fail(e.message));
    q("[data-clear]").onclick = () => sig && sig.clear(); const cid = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
    form.onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(["person", "company", "role"].map((k) => [k, form.elements[k].value.trim().replace(/\s+/g, " ")]));
      err.textContent = !/\S+\s+\S+/.test(f.person) ? "Enter your first and last name." : !f.company ? "Enter your company." : !f.role ? "Enter your role." : !sig || !sig.ok() ? "Sign in the box above." : ""; if (err.textContent) return;
      const b = q(".vt-go"); b.disabled = true; b.textContent = "Saving";
      try {
        const r = await o.sign({ ...f, signature: sig.png(), watched_pct: pct, client_id: cid });
        el.innerHTML = `<div class="vt-done"><h2>Signed. Thank you, ${esc(f.person.split(" ")[0])}.</h2><p>${esc(FORM.title)}, form ${FORM.no}, saved ${esc(new Date(r.created_at || Date.now()).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }))}.</p><div class="ans-act"><button type="button" class="btn" data-pdf>Download my signed form</button><button type="button" class="btn primary" data-next>${esc(o.next || "Done")}</button></div></div>`;
        q("[data-pdf]").onclick = () => pdf([{ ...f, ...r }], `CFMOTO training ${f.person}`).catch((x) => alert(x.message)); q("[data-next]").onclick = () => (o.done ? o.done() : mount(el, o));
      } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = "Sign and finish"; }
    };
    return () => { alive = false; if (stop) stop(); };
  }

  /* fills CFMOTO's own PDF form, one page per person */
  const FORM_URL = "assets/forms/vtta-form.pdf";
  async function pdf(rows, name) {
    await script("assets/js/pdf-lib.min.js", () => window.PDFLib); const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const src = await PDFDocument.load(await (await fetch(window.VTT.formUrl || FORM_URL)).arrayBuffer()), out = await PDFDocument.create(), F = await out.embedFont(StandardFonts.Helvetica), ink = rgb(0, .1, .13);
    const safe = (s) => String(s || "").replace(/[\u2018\u2019]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF]/g, (c) => c.normalize("NFD").replace(/[^\x20-\x7E]/g, "") || "?");
    for (const r of rows) {
      const [p] = await out.copyPages(src, [0]); out.addPage(p);
      const put = (s, x, y, w, z = 11) => { s = safe(s); while (z > 6 && F.widthOfTextAtSize(s, z) > w) z -= .5; p.drawText(s, { x, y, size: z, font: F, color: ink }); };
      put(r.company, 128, 217.5, 440); put(r.person, 199, 190.5, 372); put(r.role, 193, 163.5, 378);
      const d = String(r.signed_date || new Date(r.created_at || Date.now()).toLocaleDateString("en-CA")).split("-"); put(`${d[1]}/${d[2]}/${d[0]}`, 498, 127.5, 74);
      if (r.signature) { const g = await out.embedPng(r.signature), k = Math.min(240 / g.width, 32 / g.height, 1); p.drawImage(g, { x: 216, y: 127, width: g.width * k, height: g.height * k }); }
      put(`Signed electronically ${new Date(r.created_at || Date.now()).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" })} Central${r.id ? `, record ${r.id}` : ""}${r.watched_pct ? ", full video played" : ""}`, 29, 104, 400, 7.5);
    }
    const u = URL.createObjectURL(new Blob([await out.save()], { type: "application/pdf" })), a = document.createElement("a"); a.href = u; a.download = `${name}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000);
  }
  window.VTT = { FORM, KIND, parse, mount, pdf };
})();
