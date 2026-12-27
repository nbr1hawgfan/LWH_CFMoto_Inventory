/* Carrier map: which trucking companies haul CFMOTO freight out of Fort Smith, where they take it, and the lanes with enough freight for a regular truck.
   For ArcBest and LWH sign-ins only (app.js hides the tab). Names come from brain.js > carrierNames; the map itself from dealers.js. */
(function () {
  "use strict";
  const A = window.App, X = window.Brain, G = window.DealerMap, { $, esc, num, plural, fail, S, toast, openModal } = A;
  const W = 975, HH = 610, still = matchMedia("(prefers-reduced-motion:reduce)");
  const M = { view: "car", days: 90, pick: "all", car: null, st: null, q: "", k: 1, x: 0, y: 0, loads: [], cars: [], lanes: [], places: [], mid: null, want: null, play: 0 };
  let BB = null, geo = null;
  const nm = (s) => X.STATES[s] || s, list = (a, n) => (a.length > n ? a.slice(0, n).join(", ") + ` and ${a.length - n} more` : a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0] || "");
  const plain = (l) => (l.car.broker ? `${l.car.name}, truck not recorded` : l.car.name);

  /* the middle of each state's biggest piece, for its number */
  function middles() {
    M.mid = {}; Object.entries(geo.us.states).forEach(([s, v]) => { let best = [0, 0, 0]; v.d.split("M").filter(Boolean).forEach((r) => { const p = r.replace(/Z/g, "").split("L").map((c) => c.split(",").map(Number)); let a = 0, x = 0, y = 0; p.forEach(([x0, y0], i) => { const [x1, y1] = p[(i + 1) % p.length], c = x0 * y1 - x1 * y0; a += c; x += (x0 + x1) * c; y += (y0 + y1) * c; }); if (Math.abs(a) > Math.abs(best[0])) best = [a, x / (3 * a), y / (3 * a)]; }); M.mid[s] = best.slice(1); });
  }
  function gather() {
    const from = M.days ? X.add(BB.today, 1 - M.days) : "0", T = X.loadsByCarrier(BB); M.loads = T.outs.filter((l) => l.d >= from); M.from = M.loads.length ? M.loads[M.loads.length - 1].d : BB.first;
    M.weeks = Math.max(1, (X.D(BB.today) - X.D(M.from)) / 6048e5);
    M.cars = [...T.by.values()].map((c) => ({ ...c, outs: c.outs.filter((l) => l.d >= from), ins: c.ins.filter((l) => l.d >= from) })).filter((c) => c.outs.length).map((c) => { const by = X.group(c.outs.flatMap((l) => l.states.map((s) => ({ s, l }))), (x) => x.s); return { ...c, states: [...by.keys()], again: [...by].filter(([, a]) => a.length > 1).map(([s]) => s), units: X.sum(c.outs, (l) => l.n) }; }).sort((a, b) => b.outs.length - a.outs.length || b.ins.length - a.ins.length || (a.name < b.name ? -1 : 1));
    const ran = X.group(M.loads.flatMap((l) => l.states.map((st) => ({ st, l }))), (x) => x.st); BB.open.forEach((o) => { const st = X.up(o.state); if (M.mid[st] && !ran.has(st)) ran.set(st, []); });      // a state whose first load is still to come is a lane too
    M.lanes = [...ran].map(([st, a]) => { const ls = a.map((x) => x.l), open = BB.open.filter((o) => X.up(o.state) === st), rows = ls.flatMap((l) => l.rows.filter((r) => X.up(r.state) === st)); return { st, loads: ls, cars: new Set(ls.filter((l) => !l.car.broker).map((l) => l.car.key)).size, units: rows.length, rows, open: X.sum(open, (o) => o.n), openLoads: new Set(open.map((o) => X.refBase(o.arcbest_ref) || o.order_no)).size }; }).sort((a, b) => b.loads.length - a.loads.length || b.openLoads - a.openLoads || (nm(a.st) < nm(b.st) ? -1 : 1));
    M.ran = M.lanes.filter((l) => l.loads.length).length; M.come = new Set(BB.open.map((o) => X.refBase(o.arcbest_ref) || o.order_no)).size;
    const P = new Map(); M.lost = 0; M.loads.forEach((l) => { const seen = new Set(); l.rows.forEach((r) => { const s = X.up(r.state), k = `${X.up(r.city)}|${s}`; let p = P.get(k); if (!p) { const at = r.state && geo.find(r.city, s, r.zip); if (!at) { M.lost++; return; } p = { k, city: r.city, st: s, xy: G.project(at[0], at[1], s), mi: G.miles(at[0], at[1]), loads: [] }; P.set(k, p); } if (!seen.has(k)) { seen.add(k); p.loads.push(l); } }); });
    M.places = [...P.values()].sort((a, b) => a.xy[1] - b.xy[1]);
  }
  const shown = () => M.cars.filter((c) => M.pick === "all" || (M.pick === "more" ? c.outs.length > 1 : M.pick === "both" ? c.ins.length : true));
  const car = () => M.car && M.cars.find((c) => c.key === M.car), lane = () => M.st && M.lanes.find((l) => l.st === M.st);

  /* ---------- drawing ---------- */
  const px = () => W / Math.max(1, $("cmSvg").getBoundingClientRect().width);
  const arc = ([x, y]) => { const [a, b] = G.home, d = Math.hypot(x - a, y - b); return `M${a.toFixed(1)} ${b.toFixed(1)}Q${((a + x) / 2).toFixed(1)} ${((b + y) / 2 - d * .22).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; };
  const lv = (n) => (!n ? 0 : n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : 1);
  function size() {
    const u = Math.min(px(), 1.55) / M.k, grow = Math.min(1.5, 1 + (M.k - 1) * .12);
    $("cmPins").querySelectorAll("[data-i]").forEach((g) => { const p = M.places[+g.dataset.i], s = (.6 + .22 * Math.min(4, p.loads.length - 1)) * grow * u * (g.classList.contains("on") ? 1.25 : 1); g.setAttribute("transform", `translate(${p.xy[0].toFixed(1)} ${p.xy[1].toFixed(1)}) scale(${s.toFixed(3)})`); });
    $("cmPins").querySelectorAll("[data-l]").forEach((g) => { const s = g.dataset.l, b = geo.us.states[s].b, room = Math.min(b[2] - b[0], b[3] - b[1]) / u, [x, y] = M.mid[s]; g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(u * grow).toFixed(3)})`); g.toggleAttribute("hidden", room < 17); });
    const h = $("cmPins").querySelector(".home"); if (h) h.setAttribute("transform", `translate(${G.home.map((v) => v.toFixed(1)).join(" ")}) scale(${(u * 1.05).toFixed(3)})`);
    $("cmArcs").style.strokeWidth = (1.3 * u).toFixed(2); $("cmStates").style.strokeWidth = u.toFixed(2);
  }
  function draw() {
    const c = car(), byLane = M.view === "lane" && !c, L = new Map(M.lanes.map((l) => [l.st, l])), sel = lane(), keys = new Set(shown().map((x) => x.key)), mine = (l) => (c ? l.car.key === c.key : M.pick === "all" || keys.has(l.car.key));
    $("cmMap").classList.toggle("one", !!c);
    $("cmStates").querySelectorAll("path").forEach((e) => { const l = L.get(e.dataset.st), hit = c && c.states.includes(e.dataset.st); e.setAttribute("class", [byLane && l ? "s" + lv(l.loads.length) : (c ? hit : l) ? "has" : "", hit ? "mine" : "", e.dataset.st === M.st ? "sel" : ""].join(" ").trim()); });
    const pins = byLane ? [] : M.places.map((p, i) => [p, i, p.loads.filter(mine)]).filter((x) => x[2].length);
    $("cmArcs").innerHTML = byLane ? (sel ? `<path pathLength="1" class="on fly" d="${arc(M.mid[M.st])}"></path>` : "") : pins.map(([p, i]) => `<path pathLength="1" d="${arc(p.xy)}" data-a="${i}" class="${c ? "on fly" : ""}"></path>`).join("");
    $("cmPins").innerHTML = (byLane ? M.lanes.filter((l) => l.loads.length).map((l) => `<g class="lbl s${lv(l.loads.length)}" data-l="${l.st}" aria-hidden="true"><text y="6">${num(l.loads.length)}</text></g>`).join("")
      : pins.map(([p, i, a]) => `<g class="pin got${c ? " on" : ""}" data-i="${i}" role="button" tabindex="0" aria-label="${esc(p.city)}, ${p.st}: ${plural(a.length, "load")}, ${esc(list([...new Set(a.map(plain))], 3))}"><path d="${G.PIN}"></path><circle cy="-18" r="3.6"></circle></g>`).join("")) + `<g class="home" aria-hidden="true"><circle r="13"></circle><circle r="6"></circle><text y="29">Fort Smith</text></g>`;
    $("cmKey").innerHTML = byLane ? '<span class="cap">Loads to each state:</span>' + [["1 to 2", 1], ["3 to 5", 2], ["6 to 9", 3], ["10 or more", 4]].map(([t, n]) => `<span><i class="sq s${n}"></i>${t}</span>`).join("") : `<span><i class="got"></i>${c ? `Where ${esc(c.name)} has delivered` : "Delivery city, bigger with more loads"}</span>`;
    view();
  }
  const view = () => { M.x = Math.min(0, Math.max(W - W * M.k, M.x)); M.y = Math.min(0, Math.max(HH - HH * M.k, M.y)); $("cmG").setAttribute("transform", `translate(${M.x.toFixed(1)} ${M.y.toFixed(1)}) scale(${M.k.toFixed(3)})`); $("cmSvg").classList.toggle("free", M.k > 1.01); size(); };
  let glide = 0;
  function go(k, cx, cy) { cancelAnimationFrame(glide); const a = { k: M.k, x: M.x, y: M.y }, b = { k, x: W / 2 - cx * k, y: HH / 2 - cy * k }, t0 = performance.now(), ms = still.matches ? 0 : 520; const f = (t) => { const e = ms ? Math.max(0, Math.min(1, (t - t0) / ms)) : 1, q = 1 - Math.pow(1 - e, 3); M.k = a.k + (b.k - a.k) * q; M.x = a.x + (b.x - a.x) * q; M.y = a.y + (b.y - a.y) * q; view(); if (e < 1) glide = requestAnimationFrame(f); }; glide = requestAnimationFrame(f); }
  const whole = () => go(1, W / 2, HH / 2);

  /* ---------- the panel ---------- */
  const nums = (a) => `<div class="dm-nums">${a.map(([n, t, c]) => `<div${c ? ` class="${c}"` : ""}><b>${num(n)}</b>${t}</div>`).join("")}</div>`, s_ = (n, w) => (n === 1 ? w : w + "s");
  const carRow = (c, note, n) => `<button type="button" class="dl" data-car="${esc(c.key)}"><span><strong>${esc(c.name)}</strong><small>${note}</small></span><b>${num(n)}</b></button>`;
  const cNote = (c) => esc(list(c.states.map(nm), 4) || "State not recorded") + (c.again.length ? ` · <span class="rep">repeats ${esc(list(c.again.map(nm), 2))}</span>` : "") + (c.ins.length ? ` · brings loads in too` : "");
  const loadRows = (ls) => ls.map((l) => { const d = [...X.group(l.rows, (r) => `${r.dealer}|${r.city}|${r.state}`)]; return `<div class="cl"><span><strong>${d.map(([, a]) => `${esc(a[0].dealer || "Dealer not recorded")}`).join("<br>")}</strong><small>${esc(d.map(([, a]) => [a[0].city, X.up(a[0].state)].filter(Boolean).join(", ")).filter((v, i, z) => z.indexOf(v) === i).join("; "))}</small><small>${esc(X.fd(l.d, { weekday: "short", month: "short", day: "numeric" }))}, ${plural(l.n, "unit")}, load <button type="button" class="btn link" data-load="${esc(l.ref)}">${esc(l.ref)}</button></small></span><span class="ucs">${window.UnitArt.mix([...X.group(l.rows, (r) => r.g + "|" + r.color)].map(([k, a]) => { const [g, c] = k.split("|"); return { g, c, n: a.length, name: `${(BB.types.get(g) || {}).name || "Not on item list"}, ${X.nice(c)}` }; }))}</span></div>`; }).join("");
  function carList(q) { const v = q.trim().toLowerCase(), r = shown().filter((c) => !v || `${c.name} ${c.states.join(" ")} ${c.states.map(nm).join(" ")} ${c.outs.flatMap((l) => l.rows.map((x) => x.city + " " + x.dealer)).join(" ")}`.toLowerCase().includes(v)); return r.length ? r.map((c) => carRow(c, cNote(c), c.outs.length)).join("") + '<div class="ans-act"><button type="button" class="btn small" data-xl>Export to Excel</button></div>' : '<p class="info">No carriers match.</p>'; }
  const per = (n) => { const w = n / M.weeks; return w >= .95 ? `about ${w >= 9.5 ? Math.round(w) : +w.toFixed(1)} a week` : `about one every ${Math.max(2, Math.round(1 / w))} weeks`; };
  function pitch(l) { return `Fort Smith, AR to ${nm(l.st)}\n${l.loads.length ? `${plural(l.loads.length, "load")} since ${X.fd(M.from)}, ${per(l.loads.length)}\n${plural(l.units, "unit")}, ${+(l.units / l.loads.length).toFixed(1)} per load\n` : ""}${l.openLoads ? `${plural(l.openLoads, "more load")} on open orders now, ${plural(l.open, "unit")}` : "No open orders right now"}\nDelivery cities: ${list([...new Set([...l.rows, ...BB.open.filter((o) => X.up(o.state) === l.st)].map((r) => X.tc(r.city)).filter(Boolean))], 12)}`; }
  function side() {
    const el = $("cmSide"), c = car(), l = lane(), range = M.days ? `in the last ${M.days} days` : `since ${X.fd(M.from)}`;
    if (c) {
      const mi = Math.max(0, ...M.places.filter((p) => p.loads.some((x) => x.car.key === c.key)).map((p) => p.mi)), days = new Set([...c.outs, ...c.ins].map((x) => x.d)).size;
      el.innerHTML = `<button type="button" class="btn link dm-back" data-back>${M.st ? "Back to " + esc(nm(M.st)) : "All carriers"}</button><h2>${esc(c.name)}</h2>
        ${nums([[c.outs.length, s_(c.outs.length, "load") + " out"], ...(c.ins.length ? [[c.ins.length, s_(c.ins.length, "load") + " in"]] : []), [c.units, s_(c.units, "unit")], [c.states.length, s_(c.states.length, "state")]])}
        ${c.again.length ? `<p class="cm-hit">Has gone to ${esc(list(c.again.map(nm), 3))} more than once.</p>` : ""}
        <p class="dm-where">At our dock on ${plural(days, "day")} ${esc(range)}.${mi ? ` Farthest run: ${num(mi)} miles.` : ""}${c.ins.length ? " Also brings CFMOTO loads in, so the truck is already coming to Fort Smith." : ""}</p>
        <h3 class="cm-h">Loads out</h3>${loadRows(c.outs)}`; return;
    }
    if (l) {
      const by = [...X.group(l.loads, (x) => (x.car.broker ? "*" + x.car.name : x.car.key))].sort((a, b) => b[1].length - a[1].length), other = M.cars.filter((x) => x.outs.length > 1 && !x.states.includes(l.st)).length;
      el.innerHTML = `<button type="button" class="btn link dm-back" data-back>${M.view === "lane" ? "All lanes" : "All carriers"}</button><h2>Fort Smith to ${esc(nm(l.st))}</h2>
        ${nums([[l.loads.length, s_(l.loads.length, "load")], [l.cars, s_(l.cars, "carrier")], [l.openLoads, s_(l.openLoads, "load") + " to come", "w"]])}
        <p class="dm-where">${l.loads.length ? `${esc(per(l.loads.length)[0].toUpperCase() + per(l.loads.length).slice(1))} since ${esc(X.fd(M.from))}.` : "No loads have gone here yet."} ${l.openLoads ? `Open orders hold ${plural(l.openLoads, "more load")} for ${esc(nm(l.st))}, ${plural(l.open, "unit")}.` : "No open orders for this state right now."}</p>
        <div class="ans-act"><button type="button" class="btn small" data-copy>Copy lane summary</button></div>
        ${!l.loads.length ? `<h3 class="cm-h">Waiting on units</h3>${[...X.group(BB.open.filter((o) => X.up(o.state) === l.st), (o) => o.dealer)].map(([d, a]) => `<div class="dl flat"><span><strong>${esc(d)}</strong><small>${esc(a[0].city)}</small></span><b>${num(X.sum(a, (o) => o.n))}</b></div>`).join("")}` : ""}
        ${l.loads.length ? '<h3 class="cm-h">Carriers that have run it</h3>' : ""}${by.map(([k, a]) => { const x = M.cars.find((y) => y.key === k); return x ? carRow(x, `${esc(a.map((y) => X.fds(y.d)).join(", "))}${x.outs.length > a.length ? ` · ${num(x.outs.length)} loads out in all` : ""}${x.ins.length ? " · brings loads in too" : ""}`, a.length) : `<div class="dl flat"><span><strong>${esc(a[0].car.name)}</strong><small>Broker. The truck wasn't recorded.</small></span><b>${num(a.length)}</b></div>`; }).join("")}
        ${l.loads.length ? '<h3 class="cm-h">Where it goes</h3>' : ""}${[...X.group(l.rows, (r) => `${r.dealer}|${r.city}`)].sort((a, b) => b[1].length - a[1].length).map(([, a]) => `<div class="dl flat"><span><strong>${esc(a[0].dealer)}</strong><small>${esc(a[0].city)}, ${plural(new Set(a.map((r) => X.refBase(r.ref))).size, "load")}</small></span><b>${num(a.length)}</b></div>`).join("")}`; return;
    }
    if (M.view === "lane") {
      const t = M.lanes[0]; el.innerHTML = `<h2>Lanes out of Fort Smith</h2>${nums([[M.loads.length, "loads"], [M.ran, "states"], [M.come, "loads to come", "w"]])}
        <p class="dm-where">${t && t.loads.length ? `The busiest lane is ${esc(nm(t.st))}: ${plural(t.loads.length, "load")} on ${plural(t.cars, "different carrier")}.` : "No loads in these dates."} Select a state to see who has run it and what is still to come.</p>
        <div class="cm-l">${M.lanes.map((x) => `<button type="button" class="dl" data-lane="${x.st}"><span><strong>${esc(nm(x.st))}</strong><small>${x.loads.length ? plural(x.cars, "carrier") : "None shipped yet"}${x.openLoads ? ` · <span class="rep">${plural(x.openLoads, "load")} to come</span>` : ""}</small></span><b>${num(x.loads.length)}</b></button>`).join("")}</div><div class="ans-act"><button type="button" class="btn small" data-xl>Export to Excel</button></div>`; return;
    }
    const more = M.cars.filter((x) => x.outs.length > 1).length, both = M.cars.filter((x) => x.ins.length).length, br = [...X.group(M.loads.filter((x) => x.car.broker), (x) => x.car.name)];
    el.innerHTML = `<h2>Who hauls it</h2>${nums([[M.loads.length, "loads out"], [M.cars.length, "carriers"], [M.ran, "states"]])}
      <p class="dm-where">${plural(more, "carrier")} ${more === 1 ? "has" : "have"} come more than once, and ${num(both)} also ${both === 1 ? "brings" : "bring"} loads in.${br.map(([n, a]) => ` ${plural(a.length, "load")} went through ${esc(n)} with no truck recorded.`).join("")}</p>
      <input id="cmQ" class="dm-q" type="search" autocomplete="off" data-1p-ignore data-lpignore="true" placeholder="Find a carrier, city or state" aria-label="Find a carrier, city or state" value="${esc(M.q)}"><div id="cmList">${carList(M.q)}</div>`;
    $("cmQ").oninput = (e) => { M.q = e.target.value; $("cmList").innerHTML = carList(M.q); };
  }
  function set(o, move) { stop(); $("cmTip").hidden = true; Object.assign(M, o); controls(); draw(); side(); $("cmSide").scrollTop = 0; const c = car();
    if (move !== false) { const pts = c ? M.places.filter((p) => p.loads.some((l) => l.car.key === c.key)).map((p) => p.xy) : M.st && geo.us.states[M.st] ? [geo.us.states[M.st].b.slice(0, 2), geo.us.states[M.st].b.slice(2)] : null;
      if (pts && pts.length) { const a = [...pts, G.home], x = a.map((p) => p[0]), y = a.map((p) => p[1]), x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y); go(Math.max(1, Math.min(3, .7 * Math.min(W / (x1 - x0 + 1), HH / (y1 - y0 + 1)))), (x0 + x1) / 2, (y0 + y1) / 2 - 15); } else whole(); }
    if ((o.car || o.st) && innerWidth <= 1000) $("cmSide").scrollIntoView({ block: "start", behavior: still.matches ? "auto" : "smooth" }); }

  /* ---------- play: every load in order, naming the truck ---------- */
  function stop() { if (!M.play) return; clearTimeout(M.play); M.play = 0; $("cmPlay").textContent = "Play the loads"; $("cmClock").hidden = true; $("cmMap").classList.remove("playing"); draw(); }
  function play() {
    if (M.play) return stop(); set({ view: "car", pick: "all", car: null, st: null, q: "" }); const days = [...X.group(M.loads.slice().reverse(), (l) => l.d)], step = Math.min(900, 14000 / days.length), c = $("cmClock"), map = $("cmMap"); let j = 0, n = 0; const who = new Set();
    map.classList.add("playing"); c.hidden = false; $("cmPlay").textContent = "Stop";
    const tick = () => { if (j >= days.length) { M.play = setTimeout(stop, 2800); return; } const [d, a] = days[j++]; n += a.length; a.forEach((l) => l.car.broker || who.add(l.car.key)); c.children[0].textContent = num(n); c.children[1].textContent = `loads on ${plural(who.size, "carrier")} by ${X.fd(d)}`;
      M.places.forEach((p, i) => { if (!p.loads.some((l) => l.d === d)) return; const g = map.querySelector(`.pin[data-i="${i}"]`), r = map.querySelector(`[data-a="${i}"]`); if (r) { r.classList.remove("fly"); void r.getBoundingClientRect(); r.classList.add("fly"); } if (g) g.classList.add("in"); }); M.play = setTimeout(tick, step); };
    M.play = setTimeout(tick, 650); if (innerWidth <= 1000) map.scrollIntoView({ block: "center" });
  }

  /* ---------- wiring ---------- */
  function controls() { $("cmDays").querySelectorAll("button").forEach((b) => b.classList.toggle("active", +b.dataset.d === M.days)); $("cmView").querySelectorAll("button").forEach((b) => { b.classList.toggle("active", b.dataset.v === M.view); b.setAttribute("aria-pressed", b.dataset.v === M.view); }); $("cmPick").value = M.pick; $("cmPick").hidden = M.view === "lane"; }
  function redo() { gather(); if (M.car && !car()) M.car = null; if (M.st && !lane()) M.st = null; set({}); $("cmFine").textContent = `Carrier names come from our shipping records, with different spellings of the same name counted together. A load with stops in two states counts once in each. Our records don't hold where a carrier is based. Records start ${X.fd(BB.first)}.${M.lost ? ` ${plural(M.lost, "unit")} went to dealers with no city on file, so they aren't on the map.` : ""}`; }
  async function show(B) {
    BB = B; try { geo = await G.geo(); } catch (e) { return fail(e); }
    if (!M.mid) { middles(); $("cmStates").innerHTML = Object.entries(geo.us.states).map(([s, v]) => `<path d="${v.d}" data-st="${s}"></path>`).join(""); }
    if (M.want) { Object.assign(M, { days: 0, pick: "all", car: null, st: null, q: "", view: "car" }, M.want); M.want = null; } redo();
  }
  $("cmDays").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) { M.days = +b.dataset.d; redo(); } };
  $("cmView").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) set({ view: b.dataset.v, car: null, st: null }); };
  $("cmPick").onchange = () => set({ pick: $("cmPick").value, car: null, st: null }); $("cmPlay").onclick = play;
  $("cmZoom").onclick = (e) => { const z = e.target.dataset.z; if (z === "all") set({ car: null, st: null }); else if (z) go(Math.max(1, Math.min(12, M.k * (z === "in" ? 1.7 : 1 / 1.7))), (W / 2 - M.x) / M.k, (HH / 2 - M.y) / M.k); };
  $("cmSide").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if ("back" in d) return M.car ? set({ car: null }) : set({ st: null }); if (d.car) return set({ car: d.car }); if (d.lane) return set({ st: d.lane }); if (d.load) return window.Hub.ask(d.load);
    if ("copy" in d) { const t = pitch(lane()); return (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Copied. It has no dealer or carrier names in it.")).catch(() => openModal("Copy lane summary", `<textarea rows="7" style="width:100%">${esc(t)}</textarea>`, [{ label: "Close" }])); }
    if ("xl" in d) window.Hub.xl("Carriers", [["Carriers", [["Carrier", "Loads out", "Loads in", "Units out", "States", "Repeat states", "Last load out"], ...M.cars.map((c) => [c.name, c.outs.length, c.ins.length, c.units, c.states.join(", "), c.again.join(", "), c.outs[0].d])]],
      ["Lanes", [["State", "Loads", "Carriers", "Units", "Loads to come", "Units on order"], ...M.lanes.map((l) => [nm(l.st), l.loads.length, l.cars, l.units, l.openLoads, l.open])]],
      ["Loads", [["Date", "Load", "Carrier", "Units", "Dealers", "Cities"], ...M.loads.map((l) => [l.d, l.ref, plain(l), l.n, [...new Set(l.rows.map((r) => r.dealer))].join("; "), [...new Set(l.rows.map((r) => `${r.city}, ${r.state}`))].join("; ")])]]]); };
  const svg = $("cmSvg"), tip = $("cmTip");
  function hover(t) {
    const g = t && t.closest && t.closest(".pin"), s = !g && M.view === "lane" && !M.car && t && t.closest && t.closest("[data-st]"), l = s && M.lanes.find((x) => x.st === s.dataset.st); $("cmArcs").querySelectorAll(".hot").forEach((a) => a.classList.remove("hot")); if (M.play || (!g && !l)) { tip.hidden = true; return; }
    if (g) { const p = M.places[+g.dataset.i], c = car(), a = p.loads.filter((x) => !c || x.car.key === c.key), r = $("cmArcs").querySelector(`[data-a="${g.dataset.i}"]`); if (r) r.classList.add("hot"); tip.innerHTML = [...new Set(a.map(plain))].slice(0, 5).map((n) => `<strong>${esc(n)}</strong>`).join("") + `<span>${esc(p.city)}, ${p.st}. ${plural(a.length, "load")}, ${num(p.mi)} miles</span>`; }
    else tip.innerHTML = `<strong>${esc(nm(l.st))}</strong><span>${plural(l.loads.length, "load")} on ${plural(l.cars, "carrier")}${l.openLoads ? `, ${num(l.openLoads)} to come` : ""}</span>`;
    tip.hidden = false; const r = $("cmMap").getBoundingClientRect(), b = (g || s).getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, x = b.left + b.width / 2 - r.left; tip.style.left = Math.max(6, Math.min(r.width - w - 6, x - w / 2)) + "px"; tip.style.top = (b.top - r.top - h - 8 < 4 ? Math.min(r.height - h - 6, b.bottom - r.top + 8) : b.top - r.top - h - 8) + "px";
  }
  svg.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") hover(e.target); }); svg.addEventListener("pointerleave", () => hover(null)); svg.addEventListener("focusin", (e) => hover(e.target)); svg.addEventListener("focusout", () => hover(null));
  const P = new Map(); let moved = false, was = null; const pt = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * HH / r.height]; };
  const zoomAt = (c, k) => { k = Math.max(1, Math.min(12, k)); const f = k / M.k; M.x = c[0] - (c[0] - M.x) * f; M.y = c[1] - (c[1] - M.y) * f; M.k = k; view(); };
  svg.addEventListener("pointerdown", (e) => { P.set(e.pointerId, pt(e)); if (P.size === 1) moved = false; was = null; });
  svg.addEventListener("pointermove", (e) => { const o = P.get(e.pointerId); if (!o) return; const n = pt(e);
    if (P.size === 1) { const dx = n[0] - o[0], dy = n[1] - o[1]; if (!moved && Math.hypot(dx, dy) < 6 * px()) return; if (M.k <= 1.01) return; if (!moved) { moved = true; try { svg.setPointerCapture(e.pointerId); } catch { /* fine */ } } tip.hidden = true; M.x += dx; M.y += dy; P.set(e.pointerId, n); view(); }
    else { P.set(e.pointerId, n); moved = true; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (was) zoomAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], M.k * d / was); was = d; } });
  ["pointerup", "pointercancel"].forEach((n) => window.addEventListener(n, (e) => { P.delete(e.pointerId); was = null; }));
  svg.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomAt(pt(e), M.k * Math.exp(-e.deltaY * .01)); }, { passive: false });
  const pinPick = (g) => { const p = M.places[+g.dataset.i], a = p.loads.filter((l) => !l.car.broker), k = new Set(a.map((l) => l.car.key)); if (M.car) return; if (k.size === 1) set({ car: a[0].car.key }); else { set({ st: p.st }); } };
  svg.addEventListener("click", (e) => { if (moved) { moved = false; return; } const g = e.target.closest(".pin"), s = e.target.closest("[data-st]"); if (g) return pinPick(g); if (s && M.lanes.some((l) => l.st === s.dataset.st)) set({ st: s.dataset.st === M.st && !M.car ? null : s.dataset.st, car: null }); });
  svg.addEventListener("keydown", (e) => { const g = e.target.closest(".pin"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pinPick(g); } });
  addEventListener("resize", () => { if (S.tab === "carriers" && geo) size(); });
  window.CarrierMap = { show, open: (w) => { M.want = w; A.showTab("carriers"); }, stop, _m: M };
})();
