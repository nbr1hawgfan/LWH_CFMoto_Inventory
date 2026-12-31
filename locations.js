/* Locations: dealer deliveries by distance from Fort Smith. Pick a distance and see the loads that stay inside it.
   Shown only to the sign-ins listed in config.js > locationsFor. The map and city lookup come from dealers.js. */
(function () {
  "use strict";
  const A = window.App, X = window.Brain, G = window.DealerMap, U = window.UnitArt, { $, esc, num, plural, fail, S } = A;
  const W = 975, HH = 610, ROAD = 1.2, STEPS = [50, 100, 150, 200, 250, 300, 400], still = matchMedia("(prefers-reduced-motion:reduce)");      // ROAD: roads run about 20% longer than a straight line
  const M = { r: 150, days: 0, key: null, k: 1, x: 0, y: 0, out: [], open: [], pts: [] };
  let BB = null, geo = null, glide = 0;
  const road = (mi) => Math.round(mi * ROAD / 5) * 5, s_ = (n, w) => (n === 1 ? w : w + "s"), refOf = (o) => X.refBase(o.arcbest_ref) || o.order_no;

  function gather() {
    const from = M.days ? X.add(BB.today, 1 - M.days) : "0", D = new Map(); M.lost = 0;
    const stop = (x) => { const st = X.up(x.state), k = `${X.plainName(x.dealer)}|${X.up(x.city)}|${st}`; let d = D.get(k); if (!d) { const at = x.state && geo.find(x.city, st, x.zip); if (!at) return null; d = { k, name: x.dealer, city: X.tc(x.city).replace(/^Mc([a-z])/, (_, c) => "Mc" + c.toUpperCase()), st, mi: G.miles(at[0], at[1]), xy: G.project(at[0], at[1], st), out: [], open: [] }; D.set(k, d); } return d; };
    const load = (o, rows, kind) => { const ds = [...new Set(rows.map(stop))]; if (ds.includes(null)) { M.lost++; return null; } const l = { ...o, rows, ds, min: Math.min(...ds.map((d) => d.mi)), max: Math.max(...ds.map((d) => d.mi)) }; ds.forEach((d) => d[kind].push(l)); return l; };
    M.out = X.loadsByCarrier(BB).outs.filter((l) => l.d >= from).map((l) => load({ ref: l.ref, d: l.d, car: l.car, n: l.n }, l.rows, "out")).filter(Boolean);
    M.open = [...X.group(BB.open, refOf)].map(([ref, a]) => load({ ref, at: a[0].appt_at, status: a[0].order_status || a[0].status || "", n: X.sum(a, (o) => o.n) }, a, "open")).filter(Boolean);
    M.pts = [...D.values()].sort((a, b) => a.xy[1] - b.xy[1]); M.from = M.out.length ? M.out[M.out.length - 1].d : BB.first; M.weeks = Math.max(1, (X.D(BB.today) - X.D(M.from)) / 6048e5);
  }
  const inside = (l, r) => l.max <= (r || M.r), partly = (l, r) => l.min <= (r || M.r) && l.max > (r || M.r);
  const per = (n) => (n / M.weeks >= .95 ? `about ${+(n / M.weeks).toFixed(1)} a week` : n ? `about one every ${Math.max(2, Math.round(M.weeks / n))} weeks` : "none yet");

  /* ---------- the map, framed on the distance ---------- */
  function ring(r) {
    const rad = Math.PI / 180, la = G.at[0] * rad, lo = G.at[1] * rad, a = r / 3959, p = [];
    for (let i = 0; i < 90; i++) { const b = i * 4 * rad, y = Math.asin(Math.sin(la) * Math.cos(a) + Math.cos(la) * Math.sin(a) * Math.cos(b)), x = lo + Math.atan2(Math.sin(b) * Math.sin(a) * Math.cos(la), Math.cos(a) - Math.sin(la) * Math.sin(y)); p.push(G.project(y / rad, x / rad, "")); } return p;
  }
  const px = () => W / Math.max(1, $("lcSvg").getBoundingClientRect().width);
  function view() {
    $("lcG").setAttribute("transform", `translate(${M.x.toFixed(1)} ${M.y.toFixed(1)}) scale(${M.k.toFixed(3)})`); const u = Math.min(px(), 1.7) / M.k;
    $("lcPins").querySelectorAll("[data-i]").forEach((g) => { const d = M.pts[+g.dataset.i], s = (d.mi <= M.r ? 1 + .1 * Math.min(4, d.out.length) : .62) * u * (d.k === M.key ? 1.3 : 1); g.setAttribute("transform", `translate(${d.xy[0].toFixed(2)} ${d.xy[1].toFixed(2)}) scale(${s.toFixed(4)})`); });
    $("lcPins").querySelector(".home").setAttribute("transform", `translate(${G.home.map((v) => v.toFixed(2)).join(" ")}) scale(${u.toFixed(4)})`);
    $("lcStates").style.strokeWidth = (1.2 * u).toFixed(3); $("lcRing").style.strokeWidth = (2 * u).toFixed(3); $("lcRing").style.strokeDasharray = `${(7 * u).toFixed(2)} ${(5 * u).toFixed(2)}`;
  }
  function frame(quick) {
    cancelAnimationFrame(glide); const y = ring(M.r).map((p) => p[1]), k = Math.min(9, .84 * HH / (Math.max(...y) - Math.min(...y))), a = { k: M.k, x: M.x, y: M.y }, b = { k, x: W / 2 - G.home[0] * k, y: HH / 2 - G.home[1] * k }, ms = quick || still.matches ? 0 : 420, t0 = performance.now();
    const f = (t) => { const e = ms ? Math.max(0, Math.min(1, (t - t0) / ms)) : 1, q = 1 - Math.pow(1 - e, 3); ["k", "x", "y"].forEach((n) => (M[n] = a[n] + (b[n] - a[n]) * q)); view(); if (e < 1) glide = requestAnimationFrame(f); }; if (ms) glide = requestAnimationFrame(f); else f(t0);
  }
  function draw() {
    const names = M.pts.filter((d) => d.mi <= M.r).length <= 16, seen = new Set(); $("lcRing").setAttribute("d", "M" + ring(M.r).map((p) => p.map((v) => v.toFixed(2)).join(" ")).join("L") + "Z");
    $("lcPins").innerHTML = M.pts.map((d, i) => { const near = d.mi <= M.r, c = `${d.city}|${d.st}`, tag = near && names && !seen.has(c); if (tag) seen.add(c); return `<g class="pin ${d.out.length ? (d.open.length ? "both" : "got") : "wait"}${near ? "" : " far"}${d.k === M.key ? " on" : ""}" data-i="${i}"${near ? ` role="button" tabindex="0"` : ' aria-hidden="true"'} aria-label="${esc(d.name)}, ${esc(d.city)}, ${d.st}: ${num(d.mi)} miles, ${plural(d.out.length, "load")} out, ${num(d.open.length)} to come"><path d="${G.PIN}"></path><circle cy="-18" r="3.6"></circle>${tag ? `<text ${d.xy[0] < G.home[0] && d.mi < 150 && Math.abs(d.xy[1] - G.home[1]) < 25 ? 'x="-13" text-anchor="end"' : 'x="13"'} y="-13">${esc(d.city)}</text>` : ""}</g>`; }).join("")
      + `<g class="home" aria-hidden="true"><circle r="13"></circle><circle r="6"></circle><text y="29">Fort Smith</text></g>`; view();
  }

  /* ---------- the panel ---------- */
  const mixOf = (rows, n) => U.mix([...X.group(rows, (r) => r.g + "|" + r.color)].map(([k, a]) => { const [g, c] = k.split("|"); return { g, c, n: X.sum(a, n), name: `${(BB.types.get(g) || {}).name || "Not on item list"}, ${X.nice(c)}` }; }));
  const card = (l, open) => `<div class="cl"><span><strong>${esc(l.ds.map((d) => d.name).filter((v, i, z) => z.indexOf(v) === i).join("; "))}</strong><small>${esc(l.ds.map((d) => `${d.city}, ${d.st}`).filter((v, i, z) => z.indexOf(v) === i).join("; "))}, ${num(l.max)} miles</small><small>${open ? esc(l.at ? `Pickup ${X.fd(X.iso(new Date(l.at)), { weekday: "short", month: "short", day: "numeric" })}` : l.status || "Not booked") : `${esc(X.fd(l.d, { weekday: "short", month: "short", day: "numeric" }))}, ${esc(l.car.name)}`}, load <button type="button" class="btn link" data-load="${esc(l.ref)}">${esc(l.ref)}</button></small>${partly(l) ? '<small class="lc-w">Also has a stop past your line.</small>' : ""}</span><span class="ucs">${mixOf(l.rows, open ? (o) => o.n : () => 1)}</span></div>`;
  function side() {
    const el = $("lcSide"), d = M.key && M.pts.find((p) => p.k === M.key);
    if (d) { el.innerHTML = `<button type="button" class="btn link dm-back" data-back>Everything within ${num(M.r)} miles</button><h2>${esc(d.name)}</h2><p class="dm-where">${esc(d.city)}, ${d.st}. ${num(d.mi)} miles in a straight line, about ${num(road(d.mi))} by road.</p>
        <div class="dm-nums"><div><b>${num(d.out.length)}</b>${s_(d.out.length, "load")} out</div><div class="w"><b>${num(d.open.length)}</b>${s_(d.open.length, "load")} to come</div></div>
        ${d.open.length ? `<h3 class="cm-h">Loads to come</h3>${d.open.map((l) => card(l, true)).join("")}` : ""}${d.out.length ? `<h3 class="cm-h">Loads out</h3>${d.out.map((l) => card(l)).join("")}` : ""}`; return; }
    const o = M.out.filter((l) => inside(l)), c = M.open.filter((l) => inside(l)), po = M.out.filter((l) => partly(l)), pc = M.open.filter((l) => partly(l)), pct = M.out.length ? 100 * o.length / M.out.length : 0, trip = (a) => X.sum(a, (l) => 2 * l.max * ROAD), near = M.pts.filter((p) => p.mi <= M.r).sort((a, b) => a.mi - b.mi);
    el.innerHTML = `<h2>Within ${num(M.r)} miles</h2><div class="dm-nums"><div><b>${num(o.length)}</b>${s_(o.length, "load")} out</div><div><b>${num(X.sum(o, (l) => l.n))}</b>units</div><div class="w"><b>${num(c.length)}</b>${s_(c.length, "load")} to come</div></div>
      <p class="dm-where">${o.length ? `${pct < 1 ? "Under 1%" : Math.round(pct) + "%"} of all ${num(M.out.length)} loads, ${per(o.length)} since ${esc(X.fd(M.from))}. Hauling them would have been about ${num(Math.round(trip(o) / 10) * 10)} miles by road, out and back.` : `None of the ${num(M.out.length)} loads stayed this close.`}${c.length ? ` The loads to come add about ${num(Math.round(trip(c) / 10) * 10)}.` : ""}${po.length + pc.length ? ` ${plural(po.length + pc.length, "more load")} ${po.length + pc.length === 1 ? "has" : "have"} a stop inside and another farther out.` : ""}</p>
      <h3 class="cm-h">Where to draw the line</h3><table class="lc-t"><thead><tr><th>Miles</th><th class="r">Loads out</th><th class="r">A week</th><th class="r">To come</th></tr></thead><tbody>${STEPS.map((r) => { const n = M.out.filter((l) => inside(l, r)).length; return `<tr${r === M.r ? ' class="on"' : ""}><td><button type="button" class="btn link" data-r="${r}">${r}</button></td><td class="r"><b>${num(n)}</b></td><td class="r">${(n / M.weeks).toFixed(1)}</td><td class="r"><b>${num(M.open.filter((l) => inside(l, r)).length)}</b></td></tr>`; }).join("")}</tbody></table>
      <h3 class="cm-h">Dealers inside</h3>${near.map((p) => `<button type="button" class="dl" data-key="${esc(p.k)}"><span><strong>${esc(p.name)}</strong><small>${esc(p.city)}, ${p.st}. ${num(p.mi)} miles, about ${num(road(p.mi))} by road${p.open.length ? ` · <span class="rep">${plural(p.open.length, "load")} to come</span>` : ""}</small></span><b>${num(p.out.length)}</b></button>`).join("") || '<p class="info">No dealers this close.</p>'}
      <div class="ans-act"><button type="button" class="btn small" data-xl>Export to Excel</button></div>`;
  }
  function set(o, move) { Object.assign(M, o); $("lcTip").hidden = true; $("lcR").value = M.r; $("lcN").textContent = `${num(M.r)} miles`; $("lcR").setAttribute("aria-valuetext", `${M.r} miles`); $("lcDays").querySelectorAll("button").forEach((b) => b.classList.toggle("active", +b.dataset.d === M.days)); draw(); side(); if (move) frame(move === "quick"); }
  function redo(how) { gather(); if (M.key && !M.pts.some((p) => p.k === M.key)) M.key = null; set({}, how); $("lcFine").textContent = `The line on the map is straight-line distance. Road miles are an estimate, about 20% longer. A load counts only when every stop is inside the line. Dealers are placed by city. Loads coming in aren't here, because our records don't show the city they ship from.${M.lost ? ` ${plural(M.lost, "load")} had a dealer with no city we could place.` : ""}`; }
  async function show(B) { BB = B; try { geo = await G.geo(); } catch (e) { return fail(e); } if (!$("lcStates").firstChild) $("lcStates").innerHTML = Object.entries(geo.us.states).map(([s, v]) => `<path d="${v.d}" class="has"></path>`).join(""); redo("quick"); }

  $("lcR").oninput = () => set({ r: +$("lcR").value, key: null }, true);
  $("lcDays").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) { M.days = +b.dataset.d; redo(); } };
  $("lcSide").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset; if ("back" in d) { set({ key: null }); } else if (d.r) set({ r: +d.r, key: null }, true); else if (d.key) { set({ key: d.key }); $("lcSide").scrollTop = 0; } else if (d.load) window.Hub.ask(d.load);
    else if ("xl" in d) { const row = (l, open) => [l.ref, open ? l.status : l.d, open ? (l.at ? X.iso(new Date(l.at)) : "") : l.car.name, l.ds.map((x) => x.name).join("; "), l.ds.map((x) => `${x.city}, ${x.st}`).join("; "), l.n, l.max, road(l.max), partly(l) ? "Yes" : ""], hit = (l) => inside(l) || partly(l);
      window.Hub.xl(`Locations within ${M.r} miles`, [["Loads out", [["Load", "Date", "Carrier", "Dealers", "Cities", "Units", "Miles, farthest stop", "Road miles, estimate", "Has a stop past the line"], ...M.out.filter(hit).map((l) => row(l))]], ["Loads to come", [["Load", "Status", "Pickup", "Dealers", "Cities", "Units", "Miles, farthest stop", "Road miles, estimate", "Has a stop past the line"], ...M.open.filter(hit).map((l) => row(l, true))]], ["By distance", [["Within miles", "Loads out", "Loads out a week", "Loads to come"], ...STEPS.map((r) => { const n = M.out.filter((l) => inside(l, r)).length; return [r, n, +(n / M.weeks).toFixed(2), M.open.filter((l) => inside(l, r)).length]; })]]]); } };
  const tip = $("lcTip"), pinAt = (t) => t && t.closest && t.closest(".pin:not(.far)");
  function hover(t) { const g = pinAt(t); if (!g) { tip.hidden = true; return; } const d = M.pts[+g.dataset.i]; tip.innerHTML = `<strong>${esc(d.name)}</strong><span>${esc(d.city)}, ${d.st}. ${num(d.mi)} miles. ${plural(d.out.length, "load")} out${d.open.length ? `, ${num(d.open.length)} to come` : ""}</span>`; tip.hidden = false; const r = $("lcMap").getBoundingClientRect(), b = g.querySelector("path").getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(6, Math.min(r.width - w - 6, b.left + b.width / 2 - r.left - w / 2)) + "px"; tip.style.top = (b.top - r.top - h - 8 < 4 ? b.bottom - r.top + 8 : b.top - r.top - h - 8) + "px"; }
  const svg = $("lcSvg"), pick = (t) => { const g = pinAt(t); if (g) { tip.hidden = true; set({ key: M.pts[+g.dataset.i].k }); $("lcSide").scrollTop = 0; if (innerWidth <= 1000) $("lcSide").scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" }); } };
  svg.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") hover(e.target); }); svg.addEventListener("pointerleave", () => hover(null)); svg.addEventListener("focusin", (e) => hover(e.target)); svg.addEventListener("focusout", () => hover(null));
  svg.addEventListener("click", (e) => pick(e.target)); svg.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && pinAt(e.target)) { e.preventDefault(); pick(e.target); } });
  addEventListener("resize", () => { if (S.tab === "locations" && geo) view(); });
  window.LocationMap = { show, _m: M };
})();
