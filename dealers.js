/* Dealer map: a pin on every dealer's city, and the units they received lined up by model and color.
   All drawn here from geo/*.json; no map service, key or cost. */
(function () {
  "use strict";
  const A = window.App, X = window.Brain, U = window.UnitArt, { $, esc, num, plural, fail, S } = A;
  const M = { days: 90, model: "", show: "all", key: null, st: null, dealer: null, q: "", geo: null, k: 1, x: 0, y: 0, places: [], play: 0, want: null };
  const NS = "http://www.w3.org/2000/svg", W = 975, HH = 610, HOME = [35.35, -94.39], still = matchMedia("(prefers-reduced-motion:reduce)");

  /* the same US projection the outlines were drawn with (Albers, with Alaska and Hawaii moved in) */
  const rad = Math.PI / 180;
  const albers = (p1, p2, rot, cx, cy, k, tx, ty) => { const s1 = Math.sin(p1 * rad), n = (s1 + Math.sin(p2 * rad)) / 2, c = 1 + s1 * (2 * n - s1), r0 = Math.sqrt(c) / n, raw = (lo, la) => { const r = Math.sqrt(c - 2 * n * Math.sin(la)) / n; return [r * Math.sin(lo * n), r0 - r * Math.cos(lo * n)]; }, o = raw(cx * rad, cy * rad); return (la, lo) => { const p = raw((lo + rot) * rad, la * rad); return [tx + k * (p[0] - o[0]), ty - k * (p[1] - o[1])]; }; };
  const K = 1300, L48 = albers(29.5, 45.5, 96, -.6, 38.7, K, 487.5, 305), AK = albers(55, 65, 154, -2, 58.5, K * .35, 487.5 - .307 * K, 305 + .201 * K), HI = albers(8, 18, 157, -3, 19.9, K, 487.5 - .205 * K, 305 + .212 * K);
  const project = (la, lo, st) => (st === "AK" ? AK : st === "HI" ? HI : L48)(la, lo);
  const miles = (la, lo) => { const a = HOME[0] * rad, b = la * rad, d = (lo - HOME[1]) * rad; return Math.round(3959 * Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)))); };

  async function geo() {
    if (M.geo) return M.geo; const [us, pl] = await Promise.all(["geo/us-map.json", "geo/places.json"].map(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error("The map didn't load. Check your connection and try again."); return r.json(); }));
    const city = {}, zip = {}, open = (o, k) => (typeof o[k] === "string" ? (o[k] = new Map(o[k].split(";").map((x) => { const [n, p] = x.split(":"); return [n, p.split(",").map((v) => v / 100)]; }))) : o[k]);
    const key = (s) => String(s || "").toUpperCase().replace(/\bSAINT\b/g, "ST").replace(/\bMOUNT\b/g, "MT").replace(/\bFORT\b/g, "FT").replace(/[^A-Z0-9]/g, "");
    M.geo = { us, find: (c, st, z) => { const a = open(pl.city, st), h = a && a.get(key(c)); if (h) return h; z = String(z || "").slice(0, 5); const b = /^\d{5}$/.test(z) && open(pl.zip, z.slice(0, 3)); return (b && b.get(z.slice(3))) || null; } };
    $("dmStates").innerHTML = Object.entries(us.states).map(([s, v]) => `<path d="${v.d}" data-st="${s}"></path>`).join(""); return M.geo;
  }

  /* one place per city, each with its dealers */
  function gather(B) {
    const from = M.days ? X.add(B.today, 1 - M.days) : "0", P = new Map(), lost = []; M.from = from < B.first ? B.first : from;
    const put = (x, what) => { if (M.model && x.g !== M.model) return; const k = `${String(x.city || "").toUpperCase()}|${X.up(x.state)}`; let p = P.get(k);
      if (!p) { const at = x.state && M.geo.find(x.city, X.up(x.state), x.zip); if (!at) { if (what === "outs") lost.push(x); return; } p = { k, city: x.city, st: X.up(x.state), xy: project(at[0], at[1], X.up(x.state)), mi: miles(at[0], at[1]), dealers: new Map(), n: 0, w: 0 }; P.set(k, p); }
      const nk = X.plainName(x.dealer); let d = p.dealers.get(nk); if (!d) { d = { name: x.dealer, outs: [], open: [], n: 0, w: 0 }; p.dealers.set(nk, d); } d[what].push(x); const c = what === "outs" ? 1 : x.n; d[what === "outs" ? "n" : "w"] += c; p[what === "outs" ? "n" : "w"] += c; };
    B.outs.forEach((o) => { if (o.d >= from) put(o, "outs"); }); B.open.forEach((o) => put(o, "open"));
    M.lost = lost; M.places = [...P.values()].filter((p) => (M.show === "got" ? p.n : M.show === "wait" ? p.w : p.n || p.w)).sort((a, b) => a.xy[1] - b.xy[1]);
  }
  const names = (p) => [...p.dealers.values()].filter((d) => (M.show === "got" ? d.n : M.show === "wait" ? d.w : true)).sort((a, b) => b.n - a.n || b.w - a.w);
  const kind = (p) => (p.n ? (p.w ? "both" : "got") : "wait");

  /* ---------- drawing ---------- */
  const PIN = "M0 0C-2 -7 -9 -10.5 -9 -18A9 9 0 1 1 9 -18C9 -10.5 2 -7 0 0Z";
  const px = () => W / Math.max(1, $("dmSvg").getBoundingClientRect().width);     // map units in one screen pixel
  function size() {
    const u = Math.min(px(), 1.55) / M.k, big = Math.max(6, ...M.places.map((p) => p.n || p.w)), grow = Math.min(1.5, 1 + (M.k - 1) * .12);
    $("dmPins").querySelectorAll(".pin").forEach((g) => { const p = M.places[+g.dataset.i], s = (.52 + .6 * Math.sqrt((p.n || p.w) / big)) * grow * u * (g.classList.contains("on") ? 1.35 : 1); g.setAttribute("transform", `translate(${p.xy[0].toFixed(1)} ${p.xy[1].toFixed(1)}) scale(${s.toFixed(3)})`); });
    const h = $("dmPins").querySelector(".home"); if (h) { const [x, y] = L48(...HOME); h.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(u * 1.05).toFixed(3)})`); }
    $("dmArcs").style.strokeWidth = (1.3 * u).toFixed(2); $("dmStates").style.strokeWidth = (1 * u).toFixed(2);
  }
  const arc = (p) => { const [a, b] = L48(...HOME), [x, y] = p.xy, d = Math.hypot(x - a, y - b); return `M${a.toFixed(1)} ${b.toFixed(1)}Q${((a + x) / 2).toFixed(1)} ${((b + y) / 2 - d * .22).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; };
  function draw() {
    const on = new Set(M.places.filter((p) => p.n).map((p) => p.st)); $("dmStates").querySelectorAll("path").forEach((e) => { e.classList.toggle("has", on.has(e.dataset.st)); e.classList.toggle("sel", e.dataset.st === M.st); });
    $("dmArcs").innerHTML = M.places.map((p, i) => (p.n ? `<path pathLength="1" d="${arc(p)}" data-i="${i}" class="${p.k === M.key ? "on" : ""}"></path>` : "")).join("");
    $("dmPins").innerHTML = M.places.map((p, i) => `<g class="pin ${kind(p)}${p.k === M.key ? " on" : ""}" data-i="${i}" role="button" tabindex="0" aria-label="${esc(names(p).map((d) => d.name).join(", "))}, ${esc(p.city)}, ${p.st}: ${plural(p.n, "unit")} received${p.w ? `, ${num(p.w)} on order` : ""}"><path d="${PIN}"></path><circle cy="-18" r="3.6"></circle></g>`).join("") + `<g class="home" aria-hidden="true"><circle r="13"></circle><circle r="6"></circle><text y="29">Fort Smith</text></g>`;
    const s = $("dmPins").querySelector(".pin.on"); if (s) s.parentNode.appendChild(s); view();
  }
  const view = () => { M.x = Math.min(0, Math.max(W - W * M.k, M.x)); M.y = Math.min(0, Math.max(HH - HH * M.k, M.y)); $("dmG").setAttribute("transform", `translate(${M.x.toFixed(1)} ${M.y.toFixed(1)}) scale(${M.k.toFixed(3)})`); $("dmSvg").classList.toggle("free", M.k > 1.01); size(); };
  let glide = 0;
  function go(k, cx, cy) {      // glide so that map point cx, cy ends up in the middle
    cancelAnimationFrame(glide); const a = { k: M.k, x: M.x, y: M.y }, b = { k, x: W / 2 - cx * k, y: HH / 2 - cy * k }, t0 = performance.now(), ms = still.matches ? 0 : 520;
    const f = (t) => { const e = ms ? Math.min(1, (t - t0) / ms) : 1, q = 1 - Math.pow(1 - e, 3); M.k = a.k + (b.k - a.k) * q; M.x = a.x + (b.x - a.x) * q; M.y = a.y + (b.y - a.y) * q; view(); if (e < 1) glide = requestAnimationFrame(f); }; glide = requestAnimationFrame(f);
  }
  const mid = () => [(W / 2 - M.x) / M.k, (HH / 2 - M.y) / M.k], whole = () => go(1, W / 2, HH / 2);
  const toState = (s) => { const b = M.geo.us.states[s].b, k = Math.min(7, .72 * Math.min(W / (b[2] - b[0]), HH / (b[3] - b[1]))); go(Math.max(1, k), (b[0] + b[2]) / 2, (b[1] + b[3]) / 2); };

  /* ---------- the panel ---------- */
  function lineup(rows, count) {
    const T = H().types, g = [...X.group(rows, (x) => x.g + "|" + x.color)].map(([k, a]) => { const [t, c] = k.split("|"); return { t: T.get(t), c, n: X.sum(a, count) }; }).sort((a, b) => b.n - a.n);
    return g.map((r) => { const name = r.t ? r.t.name : "Not on item list", cap = Math.min(r.n, 12), four = r.t && /4$/.test(r.t.art); return `<div class="lu"><p><strong>${num(r.n)}</strong> ${esc(name)}, ${esc(X.nice(r.c))}</p><div class="lu-row${four ? " long" : ""}">${r.t ? Array.from({ length: cap }, () => `<span>${U.svg(r.t.art, r.c, { label: name })}</span>`).join("") : ""}${r.n > cap ? `<em>and ${num(r.n - cap)} more</em>` : ""}</div></div>`; }).join("");
  }
  let BB = null; const H = () => BB;
  const row = (p, d) => `<button type="button" class="dl" data-k="${esc(p.k)}" data-n="${esc(d.name)}"><span><strong>${esc(d.name)}</strong><small>${esc(p.city)}, ${p.st}${d.w ? ` · ${num(d.w)} on order` : ""}</small></span><b>${d.n ? num(d.n) : ""}</b></button>`;
  function side() {
    const B = BB, all = M.places.flatMap((p) => names(p).map((d) => ({ p, d }))), el = $("dmSide"), p = M.key && M.places.find((x) => x.k === M.key), range = M.days ? `the last ${M.days} days` : `since ${X.fd(B.first)}`;
    if (p) {
      const ds = names(p), d = ds.find((x) => x.name === M.dealer) || ds[0], last = d.outs[0], loads = [...X.group(d.outs, (o) => X.refBase(o.ref))], bk = B.books.filter((b) => b.out && X.plainName(b.dealer) === X.plainName(d.name));
      el.innerHTML = `<button type="button" class="btn link dm-back" data-back>${M.st ? "Back to " + esc(X.STATES[M.st] || M.st) : "All dealers"}</button>
        ${ds.length > 1 ? `<p class="info">${plural(ds.length, "dealer")} deliver to ${esc(p.city)}</p><div class="dm-ds">${ds.map((x) => `<button type="button" class="chip" data-pick="${esc(x.name)}" aria-pressed="${x === d}">${esc(x.name)}</button>`).join("")}</div>` : ""}
        <h2>${esc(d.name)}</h2><p class="dm-where">${esc(p.city)}, ${esc(X.STATES[p.st] || p.st)}. ${num(p.mi)} miles from Fort Smith.</p>
        <div class="dm-nums"><div><b>${num(d.n)}</b>${d.n === 1 ? "unit" : "units"} received</div><div><b>${num(loads.length)}</b>${loads.length === 1 ? "load" : "loads"}</div>${d.w ? `<div class="w"><b>${num(d.w)}</b>on order</div>` : ""}</div>
        ${d.n ? lineup(d.outs, () => 1) : `<p>Nothing shipped here ${M.days ? "in " : ""}${esc(range)}.</p>`}
        ${d.w ? `<h3 class="dm-w">Still on order</h3>${lineup(d.open, (x) => x.n)}` : ""}
        ${bk.length ? `<p><strong>Next pickup:</strong> ${esc(X.fdw(bk[0].day))} at ${esc(X.clock(bk[0].time))}, ${plural(bk[0].n, "unit")}.</p>` : ""}
        ${last ? `<p class="fine">Last shipped ${esc(X.fdw(last.d))}. ${loads.length > 1 ? "Loads" : "Load"}: ${loads.slice(0, 8).map(([r]) => `<button type="button" class="btn link" data-load="${esc(r)}">${esc(r)}</button>`).join(" ")}</p>` : ""}`;
      return;
    }
    const in_ = M.st ? all.filter((x) => x.p.st === M.st) : all, q = M.q.trim().toLowerCase(), hit = in_.filter((x) => !q || `${x.d.name} ${x.p.city} ${x.p.st} ${X.STATES[x.p.st] || ""}`.toLowerCase().includes(q)).sort((a, b) => b.d.n - a.d.n || b.d.w - a.d.w);
    const got = in_.filter((x) => x.d.n), n = X.sum(got, (x) => x.d.n), far = got.slice().sort((a, b) => b.p.mi - a.p.mi)[0];
    el.innerHTML = `${M.st ? '<button type="button" class="btn link dm-back" data-back>Whole US</button>' : ""}<h2>${M.st ? esc(X.STATES[M.st] || M.st) : "Coast to coast"}</h2>
      <div class="dm-nums"><div><b>${num(n)}</b>units</div><div><b>${num(got.length)}</b>${got.length === 1 ? "dealer" : "dealers"}</div>${M.st ? "" : `<div><b>${num(new Set(got.map((x) => x.p.st)).size)}</b>states</div>`}</div>
      <p class="dm-where">Received ${M.days ? "in " : ""}${esc(range)}.${far && !M.st ? ` The farthest is ${esc(far.d.name)} in ${esc(far.p.city)}, ${far.p.st}, ${num(far.p.mi)} miles from Fort Smith.` : ""}</p>
      ${M.st ? lineup(got.flatMap((x) => x.d.outs), () => 1) : ""}
      <input id="dmQ" type="search" autocomplete="off" data-1p-ignore data-lpignore="true" placeholder="Find a dealer or city" aria-label="Find a dealer or city" value="${esc(M.q)}"><div id="dmList">${list(hit)}</div>`;
    $("dmQ").oninput = (e) => { M.q = e.target.value; const v = M.q.trim().toLowerCase(); $("dmList").innerHTML = list(in_.filter((x) => !v || `${x.d.name} ${x.p.city} ${x.p.st} ${X.STATES[x.p.st] || ""}`.toLowerCase().includes(v)).sort((a, b) => b.d.n - a.d.n || b.d.w - a.d.w)); };
  }
  const list = (h) => (h.length ? h.map((x) => row(x.p, x.d)).join("") + `<div class="ans-act"><button type="button" class="btn small" data-xl>Export to Excel</button></div>` : '<p class="info">No dealers match.</p>');
  function pick(key, dealer, move) { stop(); M.key = key; M.dealer = dealer || null; const p = M.places.find((x) => x.k === key); draw(); side(); $("dmSide").scrollTop = 0; if (p && move) go(Math.max(M.k, 3), ...p.xy); if (innerWidth <= 1000) $("dmSide").scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" }); }

  /* ---------- play the rollout: every load since the first, in order ---------- */
  function stop() { if (!M.play) return; clearTimeout(M.play); M.play = 0; $("dmPlay").textContent = "Play the rollout"; $("dmClock").hidden = true; $("dmMap").classList.remove("playing"); draw(); side(); }
  function play() {
    if (M.play) return stop(); M.key = M.st = M.dealer = null; M.q = ""; M.show = "got"; M.days = 0; controls(); gather(BB); draw(); side(); whole();
    const days = [...new Set(BB.outs.map((o) => o.d))].sort(), step = Math.min(520, 12000 / days.length), at = new Map(); M.places.forEach((p, i) => p.dealers.forEach((d) => d.outs.forEach((o) => { if (!at.has(o.d)) at.set(o.d, new Set()); at.get(o.d).add(i); })));
    const map = $("dmMap"), pin = (i) => map.querySelector(`.pin[data-i="${i}"]`), line = (i) => map.querySelector(`#dmArcs [data-i="${i}"]`), seen = new Set(), c = $("dmClock"); map.classList.add("playing"); c.hidden = false; $("dmPlay").textContent = "Stop"; let n = 0, j = 0;
    const tick = () => { if (j >= days.length) { M.play = setTimeout(stop, 2600); return; }
      const d = days[j++]; n += BB.outs.filter((o) => o.d === d && (!M.model || o.g === M.model)).length; c.firstChild.textContent = num(n); c.lastChild.textContent = `units shipped by ${X.fd(d)}`;
      (at.get(d) || []).forEach((i) => { const a = line(i), g = pin(i); if (a) { a.classList.remove("fly"); void a.getBoundingClientRect(); a.classList.add("fly"); } if (g && !seen.has(i)) { seen.add(i); g.classList.add("in"); } });
      M.play = setTimeout(tick, step); };
    M.play = setTimeout(tick, 650); if (innerWidth <= 1000) map.scrollIntoView({ block: "center" });
  }

  /* ---------- wiring ---------- */
  function controls() { $("dmDays").querySelectorAll("button").forEach((b) => b.classList.toggle("active", +b.dataset.d === M.days)); $("dmShow").value = M.show; $("dmModel").value = M.model; }
  function redo() { stop(); gather(BB); if (M.key && !M.places.some((p) => p.k === M.key)) M.key = null; controls(); draw(); side(); $("dmFine").textContent = `Pins sit on the delivery city from the orders list; bigger pins received more. Miles are straight-line. Records start ${X.fd(BB.first)}.${M.lost.length ? ` ${plural(M.lost.length, "unit")} went to dealers with no city on file, so they aren't on the map.` : ""}`; }
  async function show(B) {
    BB = B; if (!$("dmModel").options.length) $("dmModel").innerHTML = '<option value="">Every model</option>' + [...B.types.values()].map((t) => `<option value="${esc(t.group)}">${esc(t.name)}</option>`).join("");
    try { await geo(); } catch (e) { return fail(e); } redo();
    if (M.want) { const w = M.want; M.want = null; M.key = M.st = null; M.model = ""; M.show = "all"; M.days = 0; redo(); if (w.state) { M.st = w.state; draw(); side(); toState(w.state); } else { const h = M.places.flatMap((p) => names(p).filter((d) => w.dealers.includes(d.name)).map((d) => [p, d])); if (h.length === 1) pick(h[0][0].k, h[0][1].name, true); else if (h.length) { M.q = w.dealers[0].split(" ").slice(0, 2).join(" "); side(); whole(); } } }
  }
  $("dmDays").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) { M.days = +b.dataset.d; redo(); } };
  $("dmModel").onchange = () => { M.model = $("dmModel").value; redo(); }; $("dmShow").onchange = () => { M.show = $("dmShow").value; redo(); }; $("dmPlay").onclick = play;
  document.querySelector(".dm-zoom").onclick = (e) => { const z = e.target.dataset.z; if (z === "all") { M.st = M.key = null; M.q = ""; draw(); side(); whole(); } else if (z) go(Math.max(1, Math.min(12, M.k * (z === "in" ? 1.7 : 1 / 1.7))), ...mid()); };
  $("dmSide").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if ("back" in d) { if (M.key) { M.key = null; draw(); side(); if (M.st) toState(M.st); else whole(); } else { M.st = null; draw(); side(); whole(); } return; }
    if (d.k) return pick(d.k, d.n, true); if (d.pick) { M.dealer = d.pick; return side(); } if (d.load) return window.Hub.ask(d.load);
    if ("xl" in d) window.Hub.xl("Dealers", [["Dealers", [["Dealer", "City", "State", "Units received", "On order", "Last shipped", "Miles from Fort Smith"], ...M.places.flatMap((p) => names(p).map((x) => [x.name, p.city, p.st, x.n, x.w, x.outs[0] ? x.outs[0].d : "", p.mi])).sort((a, b) => b[3] - a[3])]]]); };
  const svg = $("dmSvg"), tip = $("dmTip");
  const hover = (t, e) => { const g = t && t.closest && t.closest(".pin"), i = g ? +g.dataset.i : -1; $("dmArcs").querySelectorAll(".hot").forEach((a) => a.classList.remove("hot")); if (i < 0 || M.play) { tip.hidden = true; return; }
    const p = M.places[i], a = $("dmArcs").querySelector(`[data-i="${i}"]`); if (a) a.classList.add("hot"); tip.innerHTML = names(p).slice(0, 4).map((d) => `<strong>${esc(d.name)}</strong>`).join("") + `<span>${esc(p.city)}, ${p.st}. ${p.n ? plural(p.n, "unit") + " received" : ""}${p.n && p.w ? ", " : ""}${p.w ? num(p.w) + " on order" : ""}</span>`; tip.hidden = false;
    const r = $("dmMap").getBoundingClientRect(), b = g.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, x = b.left + b.width / 2 - r.left; tip.style.left = Math.max(6, Math.min(r.width - w - 6, x - w / 2)) + "px"; tip.style.top = (b.top - r.top - h - 8 < 4 ? b.bottom - r.top + 8 : b.top - r.top - h - 8) + "px"; };
  svg.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") hover(e.target); }); svg.addEventListener("pointerleave", () => hover(null)); svg.addEventListener("focusin", (e) => hover(e.target)); svg.addEventListener("focusout", () => hover(null));
  /* drag to move, pinch to zoom; a still press is a click */
  const P = new Map(); let moved = false, was = null;
  const pt = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * HH / r.height]; };
  svg.addEventListener("pointerdown", (e) => { P.set(e.pointerId, pt(e)); if (P.size === 1) moved = false; was = null; });
  svg.addEventListener("pointermove", (e) => { const o = P.get(e.pointerId); if (!o) return; const n = pt(e);
    if (P.size === 1) { const dx = n[0] - o[0], dy = n[1] - o[1]; if (!moved && Math.hypot(dx, dy) < 6 * px()) return; if (M.k <= 1.01) return; if (!moved) { moved = true; try { svg.setPointerCapture(e.pointerId); } catch { /* fine */ } } tip.hidden = true; M.x += dx; M.y += dy; P.set(e.pointerId, n); view(); }
    else { P.set(e.pointerId, n); moved = true; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (was) { const k = Math.max(1, Math.min(12, M.k * d / was)), f = k / M.k; M.x = c[0] - (c[0] - M.x) * f; M.y = c[1] - (c[1] - M.y) * f; M.k = k; view(); } was = d; } });
  ["pointerup", "pointercancel"].forEach((n) => window.addEventListener(n, (e) => { P.delete(e.pointerId); was = null; }));
  svg.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const c = pt(e), k = Math.max(1, Math.min(12, M.k * Math.exp(-e.deltaY * .01))), f = k / M.k; M.x = c[0] - (c[0] - M.x) * f; M.y = c[1] - (c[1] - M.y) * f; M.k = k; view(); }, { passive: false });
  svg.addEventListener("click", (e) => { if (moved) { moved = false; return; } const g = e.target.closest(".pin"), s = e.target.closest("[data-st]"); if (g) return pick(M.places[+g.dataset.i].k); if (s) { stop(); M.q = ""; const st = s.dataset.st; if (st === M.st) { M.st = M.key = null; draw(); side(); whole(); } else { M.st = st; M.key = null; draw(); side(); toState(st); } } });
  svg.addEventListener("keydown", (e) => { const g = e.target.closest(".pin"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pick(M.places[+g.dataset.i].k); } });
  addEventListener("resize", () => { if (S.tab === "dealers" && M.geo) size(); });
  window.DealerMap = { show, open: (w) => { M.want = w; A.showTab("dealers"); }, geo, project, miles, PIN, home: L48(...HOME), at: HOME, _p: project, _m: M };
})();
