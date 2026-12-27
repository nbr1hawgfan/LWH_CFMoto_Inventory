/* CFMOTO look: navigation shell and the home page drawings. All data work stays in app.js / orders.js.
   app.js calls MotoLook.render() after every dashboard refresh. */
(function () {
  "use strict";
  const { $, S, esc, num, plural, isoLocal, api, runSearch, showTab, cfg } = window.App;

  /* ---------- shell ---------- */
  const nav = document.querySelector(".tabs");
  const more = (on) => { nav.classList.toggle("more-open", on); document.querySelectorAll(".more-btn").forEach((b) => b.setAttribute("aria-expanded", String(on))); };
  function sync() {
    const t = nav.querySelector(".tab.active"); if (!t) return;
    const label = t.querySelector("span").textContent.trim();
    if ($("pageTitle").textContent !== label) $("pageTitle").textContent = label;
    document.body.dataset.tab = t.dataset.tab;
    $("moreM").classList.toggle("on", !!t.closest(".sheet"));
  }
  new MutationObserver((m) => { if (m.some((x) => x.target.classList.contains("tab"))) sync(); }).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("click", (e) => {
    if (e.target.closest(".more-btn")) return more(!nav.classList.contains("more-open"));
    if (e.target.closest(".tab,#logoutBtn") || !e.target.closest(".sheet")) more(false);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") more(false); });
  sync();

  /* ---------- paint ---------- */
  const PAINT = { "NEBULA BLACK": "#16191C", "FOREST GREEN": "#2F5D3A", "TWILIGHT BLUE": "#27407A", "ZEPHYR BLUE": "#6FA9D6",
                  "TT KANATI": "repeating-linear-gradient(35deg,#6B5B41 0 5px,#A3946F 5px 9px,#4A4A33 9px 13px)" };
  const paint = (c) => PAINT[String(c || "").toUpperCase()] || "#8C9A9D";
  const nice = (c) => String(c || "No color").toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase()).replace(/^Tt /, "TT ");
  const quoted = (v) => (/\s/.test(v) ? `"${v}"` : v);

  /* ---------- the lineup: one mark per unit ---------- */
  function lineup(d) {
    const names = cfg.typeNames || {}, master = new Map((d.item_master || []).map((m) => [m.item_number.toUpperCase(), m]));
    const models = new Map(), seen = new Map();
    (d.item_colors || []).forEach((r) => {
      const m = master.get(String(r.item_number).toUpperCase()), g = m ? names[m.model_group] || m.model_group : "Not on item list";
      if (!models.has(g)) models.set(g, { g, n: 0, ca: 0, colors: new Map() });
      const x = models.get(g), u = Number(r.units), c = String(r.color || "").toUpperCase();
      x.n += u; if (m && m.ship_to === "California") x.ca += u;
      const k = x.colors.get(c) || { c, n: 0, items: [] }; k.n += u; k.items.push(r.item_number); x.colors.set(c, k);
      seen.set(c, (seen.get(c) || 0) + u);
    });
    $("lineup").innerHTML = [...models.values()].sort((a, b) => b.n - a.n).map((m) => `<div class="model">
        <h3>${esc(m.g)}<small>${m.ca ? `${num(m.ca)} California only` : "&nbsp;"}</small></h3><div class="n">${num(m.n)}</div>
        <div class="units">${[...m.colors.values()].sort((a, b) => b.n - a.n).map((k) => `<button type="button" class="ug" style="--p:${paint(k.c)}" data-find="${esc(k.items.map((i) => i).join("\n"))}" data-color="${esc(k.c)}"
          data-one="${k.items.length === 1 ? 1 : ""}" aria-label="${esc(m.g)}, ${esc(nice(k.c))}: ${plural(k.n, "unit")}">${window.UnitArt.forItem(k.items[0], k.c)}${"<i></i>".repeat(Math.min(k.n, 150))}<em>${num(k.n)}</em></button>`).join("")}</div></div>`).join("")
      || '<p class="empty">No units on hand.</p>';
    $("paint").innerHTML = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => `<span><i style="background:${paint(c)}"></i>${esc(nice(c))}</span>`).join("");
  }
  // item numbers are per model and color, so a list of them opens exactly the units shown
  $("lineup").addEventListener("click", (e) => { const b = e.target.closest(".ug"); if (!b) return;
    runSearch(b.dataset.one ? `item:${quoted(b.dataset.find)} color:${quoted(b.dataset.color)}` : b.dataset.find); });

  /* ---------- last 14 days ---------- */
  function flow(d) {
    const by = {}, rows = [];
    d.activity.forEach((a) => { (by[a.date] = by[a.date] || {})[a.direction] = Number(a.pallets) || 0; });
    for (let i = 13; i >= 0; i--) { const t = new Date(); t.setDate(t.getDate() - i); const b = by[isoLocal(t)] || {}; rows.push({ t, i: b.Inbound || 0, o: b.Outbound || 0 }); }
    const max = Math.max(1, ...rows.map((r) => Math.max(r.i, r.o))), sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const h = (v) => (v ? Math.max(2, v / max * 100).toFixed(1) : 0);
    $("dashActivity").innerHTML = `<div class="flow-key"><span><i></i><strong>${num(sum("i"))}</strong>received</span><span class="o"><i></i><strong>${num(sum("o"))}</strong>shipped</span></div>
      <div class="flow" role="img" aria-label="Last 14 days: ${sum("i")} units received, ${sum("o")} shipped">${rows.map((r) =>
        `<div title="${r.t.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}: ${num(r.i)} received, ${num(r.o)} shipped"><i style="height:${h(r.i)}%"></i><i class="o" style="height:${h(r.o)}%"></i></div>`).join("")}</div>
      <div class="flow-x">${rows.map((r) => `<span>${r.t.getMonth() + 1}/${r.t.getDate()}</span>`).join("")}</div>`;
  }

  /* ---------- the map: units shipped to dealers, by state, from the open-orders list ---------- */
  const POS = { AK:[1,1],ME:[1,11],VT:[2,10],NH:[2,11],WA:[3,1],ID:[3,2],MT:[3,3],ND:[3,4],MN:[3,5],IL:[3,6],WI:[3,7],MI:[3,8],NY:[3,9],RI:[3,10],MA:[3,11],
    OR:[4,1],NV:[4,2],WY:[4,3],SD:[4,4],IA:[4,5],IN:[4,6],OH:[4,7],PA:[4,8],NJ:[4,9],CT:[4,10],CA:[5,1],UT:[5,2],CO:[5,3],NE:[5,4],MO:[5,5],KY:[5,6],WV:[5,7],VA:[5,8],MD:[5,9],DE:[5,10],
    AZ:[6,2],NM:[6,3],KS:[6,4],AR:[6,5],TN:[6,6],NC:[6,7],SC:[6,8],DC:[6,9],OK:[7,4],LA:[7,5],MS:[7,6],AL:[7,7],GA:[7,8],HI:[8,1],TX:[8,4],FL:[8,9] };
  const NAME = { AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"Washington, DC",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming" };
  let O = null, pick = null, G = null;      // G: the counted units (brain.js), once loaded, so Home, Ask and the dealer map all agree
  function map() {
    const by = {}; let total = 0, first = "", last = ""; const dealers = new Set();
    (G ? [...G.outs.map((o) => ({ dealer: o.dealer, city: o.city, state: o.state, shipped: 1, ship_date: o.d })), ...G.open.map((l) => ({ dealer: l.dealer, city: l.city, state: l.state, open_qty: l.n }))] : O.lines).forEach((l) => {
      const s = String(l.state || "").trim().toUpperCase(), sh = Number(l.shipped) || 0, x = by[s] = by[s] || { sh: 0, op: 0, d: new Map() };
      x.sh += sh; x.op += Number(l.open_qty) || 0; total += sh;
      const k = `${window.Brain ? window.Brain.plainName(l.dealer) : l.dealer}|${String(l.city || "").toUpperCase()}`, y = x.d.get(k) || { dealer: l.dealer, city: l.city, sh: 0, op: 0 }; y.sh += sh; y.op += Number(l.open_qty) || 0; x.d.set(k, y);
      if (sh) { dealers.add(k + s); if (l.ship_date) { if (!first || l.ship_date < first) first = l.ship_date; if (l.ship_date > last) last = l.ship_date; } }
    });
    const states = Object.keys(by).filter((s) => POS[s] && by[s].sh > 0).length;
    const day = (v) => new Date(v + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric" });
    $("shipBig").textContent = num(total);
    $("shipSay").textContent = `units shipped to ${plural(dealers.size, "dealer")} in ${plural(states, "state")}`;
    $("shipSince").textContent = first ? `${day(first)} to ${day(last)}${G ? "" : ", for loads on the orders list"}` : "";
    const lv = (n) => (n >= 30 ? 4 : n >= 15 ? 3 : n >= 8 ? 2 : 1);
    $("map").innerHTML = Object.entries(POS).map(([s, [r, c]]) => {
      const x = by[s], at = `style="grid-row:${r};grid-column:${c}"`;
      if (!x || (!x.sh && !x.op)) return `<div class="st" ${at}>${s}</div>`;
      return `<button type="button" class="st ${x.sh ? "s" + lv(x.sh) : "next"}" ${at} data-st="${s}" aria-pressed="${pick === s}" aria-label="${NAME[s]}: ${num(x.sh)} shipped, ${num(x.op)} on order">${s}<b>${x.sh ? num(x.sh) : "+" + num(x.op)}</b></button>`;
    }).join("");
    const b = $("stateBox"); b.hidden = !pick || !by[pick];
    if (!b.hidden) { const x = by[pick];
      b.innerHTML = `<button type="button" class="x" id="stateX">Close</button><h3>${NAME[pick]}: ${num(x.sh)} shipped${x.op ? `, ${num(x.op)} on order` : ""}</h3><ul>${[...x.d.values()].sort((p, q) => q.sh + q.op - p.sh - p.op).map((y) =>
        `<li><div>${esc(y.dealer)} <span>${esc(y.city)}</span></div><b>${[y.sh ? num(y.sh) + " shipped" : "", y.op ? num(y.op) + " on order" : ""].filter(Boolean).join(", ")}</b></li>`).join("")}</ul>`;
      $("stateX").onclick = () => { pick = null; map(); }; }
  }
  $("map").addEventListener("click", (e) => { const b = e.target.closest("[data-st]"); if (!b) return; pick = pick === b.dataset.st ? null : b.dataset.st; map(); const n = document.querySelector(`[data-st="${b.dataset.st}"]`); if (n) n.focus({ preventScroll: true }); if (pick && innerWidth <= 1000) $("stateBox").scrollIntoView({ block: "center" }); });

  /* ---------- pickups booked from now on (dock appointment app), and what open orders need beyond stock ---------- */
  function toOrders(q) { $("ordQ").value = q; showTab("orders"); }
  function pickups() {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const m = new Map();
    O.lines.filter((l) => l.appt_at && Number(l.open_qty) > 0 && new Date(l.appt_at) >= start).forEach((l) => {
      const x = m.get(l.arcbest_ref) || { ref: l.arcbest_ref, at: l.appt_at, dealer: l.dealer, where: [l.city, l.state].filter(Boolean).join(", "), n: 0, items: new Map() };
      x.n += Number(l.open_qty); x.items.set(l.item_number, (x.items.get(l.item_number) || 0) + Number(l.open_qty)); m.set(l.arcbest_ref, x);
    });
    const all = [...m.values()].sort((a, b) => (a.at < b.at ? -1 : 1)), show = all.slice(0, 7);
    $("pickSub").textContent = all.length ? `${plural(all.length, "load")} booked, ${plural(all.reduce((a, x) => a + x.n, 0), "unit")}.` : "";
    $("pickups").innerHTML = show.map((x) => { const t = new Date(x.at);
      return `<button type="button" class="pk" data-ref="${esc(x.ref)}"><time>${t.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}<span>${t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span></time>
        <div>${esc(x.dealer)}<span>${esc(x.where)}</span></div><span class="ucs">${window.UnitArt.mix([...x.items].map(([item, n]) => ({ item, n: x.items.size > 1 ? n : "" })))}</span><b class="q">${num(x.n)}</b></button>`; }).join("") || '<p class="info">No pickups booked yet.</p>';
  }
  $("pickups").addEventListener("click", (e) => { const b = e.target.closest("[data-ref]"); if (b) toOrders(b.dataset.ref); });
  function need() {
    const rows = O.items.filter((i) => Number(i.available) < 0).sort((a, b) => a.available - b.available);
    $("secNeed").hidden = !rows.length || cfg.showNeeds === false;
    $("needTotal").textContent = plural(rows.reduce((t, i) => t - Number(i.available), 0), "unit");
    const color = (i) => { const m = String(i.model || "").toUpperCase(); return Object.keys(PAINT).find((c) => m.endsWith(c)) || i.color || ""; };
    $("need").innerHTML = rows.map((i) => { const c = color(i), name = (cfg.typeNames || {})[i.model_group] || i.model_group || i.model || i.item_number;
      return `<button type="button" data-item="${esc(i.item_number)}" style="--p:${paint(c)}">${window.UnitArt.mini(i.model_group, c) || "<i></i>"}<span>${esc(name)}<span>${esc(nice(c))}: ${num(i.allocated)} ordered, ${num(i.on_hand)} on hand</span></span><b>${num(-i.available)}</b></button>`; }).join("");
  }
  $("need").addEventListener("click", (e) => { const b = e.target.closest("[data-item]"); if (b) toOrders(b.dataset.item); });

  let at = 0, busyNow = false;
  async function orders() {
    if (!S.features.open_orders) { $("ship").classList.add("no-orders"); $("secPick").hidden = $("secNeed").hidden = true; return; }
    if (busyNow || (O && Date.now() - at < 5 * 60000)) return;
    busyNow = true;
    try { O = await api("orders"); at = Date.now(); map(); pickups(); need(); }
    catch { if (!O) $("shipSay").textContent = "Shipping totals aren't available right now"; }
    finally { busyNow = false; }
  }

  function render(d) {
    lineup(d); flow(d);
    const last = d.activity.reduce((a, x) => (x.date > a ? x.date : a), "");       // the latest day that had loads, with that day's numbers
    if (last) { const n = (k) => d.activity.filter((x) => x.date === last && x.direction === k).reduce((a, x) => a + Number(x.pallets), 0);
      $("tToday").textContent = `${num(n("Inbound"))} / ${num(n("Outbound"))}`;
      $("tTodayLbl").textContent = "received / shipped " + (last === isoLocal(new Date()) ? "today" : new Date(last + "T12:00").toLocaleDateString("en-US", { month: "long", day: "numeric" })); }
    $("cardCounts").hidden = $("cardCats").hidden = $("cardAreas").hidden = true;   // counts keep their own page under More
    const w = d.locations.map((l) => l.label.replace(/\s*\(.*\)$/, ""));
    $("whereSay").textContent = w.length > 1 ? `Every unit across ${w.join(" and ")}, in its paint color. Select a group to list the units.` : `Every unit at ${w[0] || "Fort Smith"}, in its paint color. Select a group to list the units.`;
    orders();
  }
  window.MotoLook = { render, units: (B) => { G = B; if (O) map(); } };
})();
