/* Open orders + allocation. The WMS has no allocation (a unit is on hand, or scanned to a load and gone), so LWH uploads
   ArcBest's "Orders Submitted Rolling" sheet here and the app nets it against inventory:
     Available = On hand - Allocated (ordered qty not yet shipped against the order's Arcbest Ref / Load ID).
   An order drops out of Allocated as its units are scanned out under the 801 ref in the WMS, and is closed once that
   outbound load is Completed. Server side: cust3_orders / cust3_orders_upload (supabase/sql/05_open_orders.sql).
   Turned on per customer with features.open_orders. */
(function () {
  "use strict";
  const A = window.App;
  const { $, esc, num, plural, fmtDate, fmtStamp, api, busy, toast, fail, openModal, closeModal } = A;
  const O = { r: null, view: "items", showShipped: false, day: null };

  const shipPill = (s) => !s ? "" : `<span class="pill ship ${s === "Everywhere" ? "ev" : s === "Not on item list" ? "no" : "ca"}">${esc(s === "Everywhere" || s === "Not on item list" ? s : s + " only")}</span>`;
  const statusPill = (s) => `<span class="pill ord-${esc(s.toLowerCase())}">${esc(s)}</span>`;
  const clean = (v) => String(v ?? "").replace(/_x000D_/gi, "").replace(/\r/g, "").trim();
  /* Delivery # = ArcBest's 801 ref (or a Delivery # column, if their sheet ever carries one). The pickup time comes from the
     outbound booking for that ref in the dock appointment app. */
  const delNo = (x) => x.delivery_no || x.ref || x.arcbest_ref || "";
  const apptTxt = (v) => v ? fmtStamp(v) : "";
  const delChips = (ds) => (ds || []).map((d) => `<button type="button" class="del-chip" data-ref="${esc(d.ref)}"
      title="${esc([d.dealer, d.state].filter(Boolean).join(", "))}${d.load_id ? " · Load " + esc(d.load_id) : ""} · ${num(d.open)} open${d.appt_at ? " · pickup " + esc(apptTxt(d.appt_at)) : " · no pickup booked"}">
      <b>${esc(delNo(d))}</b><span>${num(d.open)}${d.appt_at ? " · " + esc(apptTxt(d.appt_at)) : ""}</span></button>`).join("");

  /* ArcBest's own order status (their sheet's Status column). Shown beside our WMS status; it never changes what is Allocated. */
  const hasAb = () => O.r.lines.some((l) => l.order_status);
  const abPill = (s) => !s ? '<span class="sub">-</span>' : `<span class="pill ${/hold/i.test(s) ? "ord-hold" : /pend/i.test(s) ? "ord-open" : "ord-ab"}">${esc(/hold/i.test(s) ? "On Hold" : s)}</span>`;

  /* ---------- load + render ---------- */
  async function load() {
    busy(true, "Loading open orders");
    try { O.r = await api("orders"); render(); }
    catch (e) { fail(e); }
    finally { busy(false); }
  }

  function render() {
    const r = O.r; if (!r) return;
    const open = r.lines.filter((l) => l.open_qty > 0);
    const onHand = r.items.reduce((s, i) => s + Number(i.on_hand || 0), 0);
    const alloc = r.items.reduce((s, i) => s + Number(i.allocated || 0), 0);
    const short = r.items.filter((i) => Number(i.available) < 0);
    $("ordOnHand").textContent = num(onHand);
    $("ordAlloc").textContent = num(alloc);
    const sum = (k) => r.items.reduce((s, i) => s + Number(i[k] || 0), 0), pend = sum("pending"), hold = sum("on_hold"), rest = alloc - pend - hold;
    $("ordSplit").hidden = !hasAb();
    $("ordSplit").textContent = `${num(pend)} pending · ${num(hold)} on hold${rest > 0 ? ` · ${num(rest)} other` : ""}`;
    $("ordAvail").textContent = num(onHand - alloc);
    $("ordLoads").textContent = num(new Set(open.map((l) => l.arcbest_ref)).size);
    $("ordOpen").textContent = num(open.reduce((s, l) => s + Number(l.open_qty || 0), 0));
    const up = r.uploads[0];
    $("ordAsOf").textContent = (up ? `Orders from ${up.file_name || "upload"}, ${fmtStamp(up.uploaded_at)} by ${up.uploaded_by}. ` : "No open orders uploaded yet. ")
      + (r.as_of ? `Inventory and shipments as of ${fmtStamp(r.as_of)}.` : "");
    $("ordShort").hidden = !short.length;
    if (short.length) $("ordShort").innerHTML = `<span><strong>Short:</strong> ${short.map((i) => `${esc(i.item_number)} needs ${num(-i.available)} more`).join(" · ")}</span>`;
    $("ordUploadBtn").hidden = !A.isLwh();
    $("ordHistBtn").hidden = !A.isLwh() || !r.uploads.length;
    document.querySelectorAll("#ordSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === O.view));
    $("ordShippedWrap").hidden = O.view !== "orders";
    const stage = O.view === "stage";
    $("ordStage").hidden = $("ordPrintBtn").hidden = !stage; $("ordTableWrap").hidden = stage;
    if (stage) return renderStage();
    O.view === "items" ? renderItems() : renderOrders();
  }

  function renderItems() {
    const f = $("ordQ").value.trim().toUpperCase();
    const rows = O.r.items.filter((i) => f ? [i.item_number, i.model, i.model_group, i.ship_to, ...(i.deliveries || []).flatMap((d) => [d.ref, d.delivery_no, d.load_id, d.dealer])]
        .some((v) => String(v || "").toUpperCase().includes(f))
      : Number(i.on_hand) || Number(i.allocated));   // listed items with none on hand and none ordered show only when filtered
    const ab = hasAb(), z = (v) => Number(v) ? num(v) : '<span class="sub">0</span>';
    $("ordTable").querySelector("thead").innerHTML = `<tr><th>Item #</th><th>Model</th><th>Ships To</th><th class="r">On Hand</th>
      <th class="r">Allocated</th>${ab ? '<th class="r">Pending</th><th class="r">On Hold</th>' : ""}<th class="r">Available</th><th class="r">Open Loads</th><th>Allocated To (Delivery # · open · pickup)</th></tr>`;
    $("ordTable").querySelector("tbody").innerHTML = rows.length ? rows.map((i) => {
      const av = Number(i.available), cls = av < 0 ? "neg" : av === 0 && Number(i.on_hand) ? "zero" : "";
      return `<tr class="${Number(i.allocated) ? "clickable" : ""}" data-item="${esc(i.item_number)}" tabindex="0">
        <td>${esc(i.item_number)}</td><td><span class="with-ua">${window.UnitArt.forItem(i.item_number)}${esc(i.model || "")}</span></td><td>${shipPill(i.ship_to)}</td>
        <td class="r">${num(i.on_hand)}</td><td class="r">${z(i.allocated)}</td>${ab ? `<td class="r">${z(i.pending)}</td><td class="r">${z(i.on_hold)}</td>` : ""}
        <td class="r"><span class="avail ${cls}">${num(av)}</span></td><td class="r">${Number(i.loads) ? num(i.loads) : ""}</td><td class="del-cell">${delChips(i.deliveries)}</td></tr>`;
    }).join("") : `<tr><td class="empty" colspan="${ab ? 10 : 8}">Nothing matches.</td></tr>`;
    const t = (k) => rows.reduce((s, i) => s + Number(i[k] || 0), 0), tav = t("on_hand") - t("allocated");
    const openLoads = new Set(O.r.lines.filter((l) => l.open_qty > 0 && rows.some((i) => i.item_number === l.item_number)).map((l) => l.arcbest_ref)).size;
    $("ordTable").querySelector("tfoot").innerHTML = rows.length ? `<tr><td colspan="3"><b>Total${f ? " (filtered)" : ""}</b></td>
      <td class="r"><b>${num(t("on_hand"))}</b></td><td class="r"><b>${num(t("allocated"))}</b></td>${ab ? `<td class="r"><b>${num(t("pending"))}</b></td><td class="r"><b>${num(t("on_hold"))}</b></td>` : ""}
      <td class="r"><span class="avail ${tav < 0 ? "neg" : ""}">${num(tav)}</span></td><td class="r"><b>${num(openLoads)}</b></td><td></td></tr>` : "";
    $("ordInfo").textContent = "Available = on hand minus allocated. " + (ab ? "Pending and On Hold are ArcBest's status for the allocated units. " : "") + "Select an item to see its orders, or a delivery # to see that load. Pickup times come from the dock appointment bookings.";
  }

  function orderRows() {
    const f = $("ordQ").value.trim().toUpperCase();
    return O.r.lines.filter((l) => (O.showShipped || l.status !== "Shipped") &&
      (!f || [l.arcbest_ref, l.delivery_no, l.load_id, l.order_no, l.dealer, l.city, l.state, l.item_number, l.model, l.status, l.order_status].some((v) => String(v || "").toUpperCase().includes(f))));
  }

  function renderOrders() {
    const rows = orderRows(), ab = hasAb();
    const hasDel = O.r.lines.some((l) => l.delivery_no && l.delivery_no !== l.arcbest_ref);   // only if ArcBest sends a separate Delivery # column
    $("ordTable").querySelector("thead").innerHTML = `<tr><th>Status</th>${ab ? "<th>ArcBest Status</th>" : ""}${hasDel ? "<th>Delivery #</th>" : ""}<th>${hasDel ? "Arcbest Ref" : "Delivery # (Arcbest Ref)"}</th><th>Load ID</th><th>Pickup Appt</th><th>Order #</th><th>Dealer</th>
      <th>City, State</th><th>Item #</th><th>Model</th><th class="r">Qty</th><th class="r">Shipped</th><th class="r">Open</th></tr>`;
    const cols = (hasDel ? 13 : 12) + (ab ? 1 : 0);
    $("ordTable").querySelector("tbody").innerHTML = rows.length ? rows.map((l) => `<tr class="clickable" data-i="${O.r.lines.indexOf(l)}" tabindex="0">
        <td>${statusPill(l.status)}</td>${ab ? `<td>${abPill(l.order_status)}</td>` : ""}${hasDel ? `<td><b>${esc(l.delivery_no)}</b></td>` : ""}<td>${hasDel ? esc(l.arcbest_ref) : `<b>${esc(l.arcbest_ref)}</b>`}</td><td>${esc(l.load_id)}</td>
        <td>${l.appt_at ? esc(apptTxt(l.appt_at)) : l.status === "Shipped" ? "" : '<span class="sub">Not booked</span>'}</td><td>${esc(l.order_no)}</td><td>${esc(l.dealer)}</td>
        <td>${esc([l.city, l.state].filter(Boolean).join(", "))}</td><td>${esc(l.item_number)}${l.ship_to === "Not on item list" ? " " + shipPill(l.ship_to) : ""}</td>
        <td>${esc(l.model || "")}</td><td class="r">${num(l.qty)}</td><td class="r">${Number(l.shipped) ? num(l.shipped) : ""}</td>
        <td class="r"><b>${Number(l.open_qty) ? num(l.open_qty) : ""}</b></td></tr>`).join("")
      : `<tr><td class="empty" colspan="${cols}">${O.r.lines.length ? "Nothing matches." : "No open orders yet."}</td></tr>`;
    const t = (k) => rows.reduce((s, l) => s + Number(l[k] || 0), 0);
    $("ordTable").querySelector("tfoot").innerHTML = rows.length ? `<tr><td colspan="${cols - 3}"><b>Total: ${plural(rows.length, "line")} on ${plural(new Set(rows.map((l) => l.arcbest_ref)).size, "load")}</b></td>
      <td class="r"><b>${num(t("qty"))}</b></td><td class="r"><b>${num(t("shipped"))}</b></td><td class="r"><b>${num(t("open_qty"))}</b></td></tr>` : "";
    const loads = new Set(rows.map((l) => l.arcbest_ref)).size;
    $("ordInfo").textContent = `${plural(rows.length, "order line")} on ${plural(loads, "load")}. Open orders come off Allocated as they are scanned out under their Arcbest Ref or Load ID.`;
  }

  /* ---------- staging by day ----------
     What to stage for each pickup day: every open unit on orders whose 801 ref has an outbound booking that day, added up by item,
     with the loads underneath in pickup order. Days and times are warehouse (Central) time, whatever the computer is set to.
     Short = more units needed that day than are left on hand after the booked days before it. */
  const CT = "America/Chicago";
  const dayOf = (v) => new Date(v).toLocaleDateString("en-CA", { timeZone: CT });
  const timeOf = (v) => new Date(v).toLocaleTimeString("en-US", { timeZone: CT, hour: "numeric", minute: "2-digit" });
  const dayName = (d, long) => new Date(d + "T12:00:00").toLocaleDateString("en-US", long ? { weekday: "long", month: "long", day: "numeric", year: "numeric" } : { weekday: "short", month: "numeric", day: "numeric" });
  const FIXED = { late: "Earlier pickup, still open", pend: "Pending, no pickup booked", hold: "On hold, no pickup booked" };
  function bucketOf(l, today) {
    if (l.appt_at) { const d = dayOf(l.appt_at); return d < today ? "late" : d; }
    return /hold/i.test(l.order_status || "") ? "hold" : "pend";
  }
  function splitColor(model) {
    const known = [...new Set([...(A.cfg.colors || []), ...((A.S.dash && A.S.dash.item_colors) || []).map((c) => c.color)])];
    const c = known.find((k) => k && model.toUpperCase().endsWith(" " + k.toUpperCase()));
    return c ? [model.slice(0, -c.length).trim(), model.slice(-c.length)] : [model, ""];
  }
  function stageData() {
    const today = dayOf(Date.now()), f = $("ordQ").value.trim().toUpperCase();
    const open = O.r.lines.filter((l) => Number(l.open_qty) > 0).map((l) => ({ ...l, b: bucketOf(l, today) }));
    const days = [...new Set(open.map((l) => l.b).filter((b) => !FIXED[b]))].sort();
    const keys = [...(open.some((l) => l.b === "late") ? ["late"] : []), ...days, ...["pend", "hold"].filter((k) => open.some((l) => l.b === k))];
    const day = keys.includes(O.day) ? O.day : days[0] || keys.find((k) => k !== "late") || keys[0] || null;
    const mine = open.filter((l) => l.b === day && (!f || [l.arcbest_ref, l.load_id, l.order_no, l.dealer, l.city, l.state, l.item_number, l.model].some((v) => String(v || "").toUpperCase().includes(f))));
    const before = (l) => !FIXED[l.b] && (FIXED[day] ? day !== "late" : l.b < day);      // booked days that ship first
    const order = new Map(O.r.items.map((i, n) => [i.item_number, n])), info = new Map(O.r.items.map((i) => [i.item_number, i]));
    const items = new Map();
    mine.forEach((l) => {
      const it = items.get(l.item_number) || { item: l.item_number, model: l.model || "", ship_to: l.ship_to, qty: 0, loads: new Map() };
      it.qty += Number(l.open_qty); it.loads.set(l.arcbest_ref, (it.loads.get(l.arcbest_ref) || 0) + Number(l.open_qty)); items.set(l.item_number, it);
    });
    const rows = [...items.values()].map((it) => {
      const onHand = Number((info.get(it.item) || {}).on_hand || 0);
      const need = open.filter((l) => l.b === day && l.item_number === it.item).reduce((s, l) => s + Number(l.open_qty), 0);
      const left = Math.max(0, onHand - open.filter((l) => l.item_number === it.item && before(l)).reduce((s, l) => s + Number(l.open_qty), 0));
      const [name, color] = splitColor(it.model);
      return { ...it, name, color, on_hand: onHand, short: Math.max(0, need - left) };
    }).sort((a, b) => (order.get(a.item) ?? 1e6) - (order.get(b.item) ?? 1e6) || a.item.localeCompare(b.item));
    const loads = new Map();
    mine.forEach((l) => { const x = loads.get(l.arcbest_ref) || { ref: l.arcbest_ref, at: l.appt_at, qty: 0, lines: [] }; x.qty += Number(l.open_qty); x.lines.push(l); loads.set(l.arcbest_ref, x); });
    const list = [...loads.values()].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")) || a.ref.localeCompare(b.ref));
    const chips = keys.map((k) => { const ls = open.filter((l) => l.b === k);
      return { k, label: FIXED[k] || (k === today ? "Today, " : "") + dayName(k), loads: new Set(ls.map((l) => l.arcbest_ref)).size, units: ls.reduce((s, l) => s + Number(l.open_qty), 0) }; });
    const title = !day ? "" : FIXED[day] || dayName(day, true);
    const missing = ((O.r.booked_unlisted || []).find((x) => x.day === day) || {}).loads || 0;
    return { day, today, chips, rows, loads: list, title, missing, filter: f, units: rows.reduce((s, r) => s + r.qty, 0) };
  }
  const whenOf = (x, d) => !x.at ? "" : d === "late" ? `${dayName(dayOf(x.at))} ${timeOf(x.at)}` : timeOf(x.at);
  function stageWarnings(s) {
    const up = O.r.uploads[0], hrs = up ? (Date.now() - new Date(up.uploaded_at)) / 36e5 : 0, w = [];
    if (hrs >= 24) w.push(`<strong>ArcBest's orders list is ${plural(Math.round(hrs / 24), "day")} old</strong> (uploaded ${esc(fmtStamp(up.uploaded_at))}). Orders they added since then are not counted here.`);
    if (s.missing) w.push(`<strong>${plural(s.missing, "more outbound pickup")} booked this day</strong> ${s.missing === 1 ? "is" : "are"} not on the orders list, so ${s.missing === 1 ? "its" : "their"} units are not counted. Check the dock appointment app.`);
    return w;
  }
  function renderStage() {
    const s = stageData();
    $("ordPrintBtn").disabled = !s.rows.length;
    $("ordInfo").textContent = "Units to stage for each pickup day, from ArcBest's open orders and the outbound dock appointments. Select an item to see where it is.";
    if (!s.day) { $("ordStage").innerHTML = '<p class="empty">No open orders to stage.</p>'; return; }
    $("ordStage").innerHTML = `
      <div class="stage-days">${s.chips.map((c) => `<button type="button" class="stage-day${c.k === s.day ? " on" : ""}${FIXED[c.k] ? " other" : ""}" data-day="${esc(c.k)}" aria-pressed="${c.k === s.day}">
        <b>${esc(c.label)}</b><span>${plural(c.units, "unit")} on ${plural(c.loads, "load")}</span></button>`).join("")}</div>
      ${stageWarnings(s).map((t) => `<div class="filter-bar warn"><span>${t}</span></div>`).join("")}
      <h2 class="stage-h">${esc(s.title)}: ${plural(s.units, "unit")}${s.filter ? " (filtered)" : ""}</h2>
      <div class="table-wrap"><table class="stage-t"><thead><tr><th class="r">Stage</th><th>Model</th><th>Color</th><th>Item #</th><th>Ships To</th><th class="r">On Hand</th><th class="r">Short</th><th>Delivery #s</th></tr></thead>
        <tbody>${s.rows.map((r) => `<tr class="${r.short ? "short" : ""}"><td class="r stage-n">${num(r.qty)}</td><td class="wrap"><span class="with-ua">${window.UnitArt.forItem(r.item)}${esc(r.name)}</span></td><td><b>${esc(r.color)}</b></td>
          <td><button type="button" class="btn link" data-find-item="${esc(r.item)}">${esc(r.item)}</button></td><td>${shipPill(r.ship_to)}</td><td class="r">${num(r.on_hand)}</td>
          <td class="r">${r.short ? `<span class="avail neg">${num(r.short)}</span>` : ""}</td><td class="wrap">${[...r.loads].map(([ref, q]) => `${esc(ref)} (${num(q)})`).join(", ")}</td></tr>`).join("") || '<tr><td class="empty" colspan="8">Nothing matches.</td></tr>'}</tbody></table></div>
      <h2 class="stage-h">Loads</h2>
      <div class="table-wrap"><table class="stage-t"><thead><tr><th>Pickup</th><th>Delivery #</th><th>Order #</th><th>Dealer</th><th>City, State</th><th>Units</th></tr></thead>
        <tbody>${s.loads.map((x) => x.lines.map((l, n) => `<tr>${n ? "" : `<td rowspan="${x.lines.length}"><b>${esc(whenOf(x, s.day)) || '<span class="sub">Not booked</span>'}</b></td><td rowspan="${x.lines.length}"><b>${esc(x.ref)}</b></td>`}
          <td>${esc(l.order_no)}</td><td>${esc(l.dealer)}</td><td>${esc([l.city, l.state].filter(Boolean).join(", "))}</td>
          <td class="wrap"><b>${num(l.open_qty)}</b> ${esc(l.model || l.item_number)}${l.ship_to === "California" ? " " + shipPill(l.ship_to) : ""}</td></tr>`).join("")).join("")}</tbody></table></div>`;
  }
  function printStage() {
    const s = stageData(); if (!s.rows.length) return;
    const up = O.r.uploads[0];
    window.Sheets.print(`<section class="ps-page ps-stage">${window.Sheets.header("Stage: " + s.title, `${plural(s.units, "unit")} on ${plural(s.loads.length, "load")}`)}
      ${stageWarnings(s).map((t) => `<p class="ps-warn">${t}</p>`).join("")}
      <table class="ps-table"><thead><tr><th class="r">Stage</th><th>Model</th><th>Color</th><th>Item #</th><th>Ships To</th><th class="r">Short</th><th>Done</th></tr></thead><tbody>${
        s.rows.map((r) => `<tr><td class="r ps-big">${num(r.qty)}</td><td>${esc(r.name)}</td><td><b>${esc(r.color)}</b></td><td>${esc(r.item)}</td><td>${esc(r.ship_to === "California" ? "CALIFORNIA ONLY" : r.ship_to)}</td><td class="r"><b>${r.short ? num(r.short) : ""}</b></td><td class="ps-check"><span></span></td></tr>`).join("")}</tbody></table>
      <h2 class="ps-h2">Loads</h2>
      <table class="ps-table"><thead><tr><th>Pickup</th><th>Delivery #</th><th>Dealer</th><th>Units</th><th>Done</th></tr></thead>${
        s.loads.map((x) => `<tbody class="ps-load">` + x.lines.map((l, n) => `<tr>${n ? "" : `<td rowspan="${x.lines.length}" class="ps-when"><b>${esc(whenOf(x, s.day)) || "Not booked"}</b></td><td rowspan="${x.lines.length}"><b>${esc(x.ref)}</b></td>`}
          <td>${esc(l.dealer)}</td><td><b>${num(l.open_qty)}</b> ${esc(l.model || l.item_number)}${l.ship_to === "California" ? " <b>(CALIFORNIA ONLY)</b>" : ""}</td><td class="ps-check"><span></span></td></tr>`).join("") + "</tbody>").join("")}</table>
      <p>Orders list uploaded ${esc(up ? fmtStamp(up.uploaded_at) : "-")}. Inventory as of ${esc(fmtStamp(O.r.as_of))}.</p></section>`, `Staging ${FIXED[s.day] || s.day}`);
  }
  function exportStage() {
    const s = stageData(); if (!s.day || !A.xlsxReady()) return;
    const wb = XLSX.utils.book_new();
    const add = (name, aoa) => { const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = aoa[0].map((_, i) => ({ wch: Math.min(48, Math.max(...aoa.map((r) => String(r[i] ?? "").length)) + 2) })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add("Stage", [["Stage", "Model", "Color", "Item #", "Ships To", "On Hand", "Short", "Delivery #s"]].concat(s.rows.map((r) =>
      [r.qty, r.name, r.color, r.item, r.ship_to, r.on_hand, r.short, [...r.loads].map(([ref, q]) => `${ref} (${q})`).join(", ")])));
    add("Loads", [["Pickup", "Delivery #", "Load ID", "Order #", "Dealer", "City", "State", "Item #", "Model", "Units"]].concat(s.loads.flatMap((x) => x.lines.map((l) =>
      [x.at ? `${dayName(dayOf(x.at))} ${timeOf(x.at)}` : "Not booked", x.ref, l.load_id, l.order_no, l.dealer, l.city, l.state, l.item_number, l.model || "", Number(l.open_qty)]))));
    XLSX.writeFile(wb, `${A.cfg.fileBase} Staging ${FIXED[s.day] || s.day}.xlsx`);
  }

  function showLine(l) {
    const hours = clean(l.comments).split(/\||\n/).map((s) => s.trim()).filter(Boolean)
      .map((s) => esc(/^[A-Za-z]+day,/.test(s) ? s.replace(/,/, ": ").replace(/,/g, " to ") : s)).join("<br>");
    openModal(`${l.dealer || "Order"} · ${l.arcbest_ref}`, `
      <dl class="detail">
        <dt>Status</dt><dd>${statusPill(l.status)}${l.ship_date ? ` ${esc(fmtDate(l.ship_date))}` : ""}</dd>
        ${l.order_status ? `<dt>ArcBest status</dt><dd>${esc(l.order_status)}</dd>` : ""}
        ${l.delivery_no && l.delivery_no !== l.arcbest_ref ? `<dt>Delivery #</dt><dd>${esc(l.delivery_no)}</dd>` : ""}
        <dt>${l.delivery_no && l.delivery_no !== l.arcbest_ref ? "Arcbest Ref" : "Delivery # (Arcbest Ref)"}</dt><dd>${esc(l.arcbest_ref)}</dd><dt>Load ID</dt><dd>${esc(l.load_id || "-")}</dd>
        <dt>Pickup appointment</dt><dd>${l.appt_at ? `${esc(apptTxt(l.appt_at))} <span class="sub">(${esc(String(l.appt_status || "").replace("_", " ").toLowerCase())})</span>` : "Not booked yet"}</dd>
        <dt>Order #</dt><dd>${esc(l.order_no || "-")}</dd>
        <dt>Item</dt><dd>${esc(l.item_number)} ${shipPill(l.ship_to)}<br><span class="sub">${esc(l.model || "")}</span>${l.unit_desc && l.unit_desc !== l.model ? `<br><span class="sub">ArcBest: ${esc(l.unit_desc)}</span>` : ""}</dd>
        <dt>Qty / shipped / open</dt><dd>${num(l.qty)} / ${num(l.shipped)} / <b>${num(l.open_qty)}</b></dd>
        <dt>Dealer</dt><dd>${esc(l.dealer)}<br>${esc(l.address)}<br>${esc([l.city, l.state].filter(Boolean).join(", "))} ${esc(l.zip)}${l.ship_zip && l.ship_zip !== l.zip ? `<br><span class="sub">Shipping zip ${esc(l.ship_zip)}</span>` : ""}</dd>
        <dt>Phone</dt><dd>${esc(l.phone || "-")}</dd><dt>Email</dt><dd>${esc(l.email || "-")}</dd>
        <dt>Receiving hours</dt><dd>${hours || "-"}</dd>
        <dt>On the list since</dt><dd>${esc(fmtStamp(l.first_seen))}</dd>
      </dl>`, [{ label: "Close" }]);
  }

  /* ---------- upload ---------- */
  const COLS = {   // normalized sheet header -> field
    arcbestref: "arcbest_ref", "801numbers": "arcbest_ref", "801number": "arcbest_ref", "801no": "arcbest_ref", "801ref": "arcbest_ref", "801": "arcbest_ref",
    loadid: "load_id", ldnumber: "load_id", ldnumbers: "load_id", ldno: "load_id", ld: "load_id", loadnumber: "load_id", orderno: "order_no", ordernumber: "order_no", customer: "dealer",
    address: "address", city: "city", state: "state", zipcode: "zip", zip: "zip", phone: "phone", email: "email",
    abfcomments: "comments", comments: "comments", productshortcode: "item_number", item: "item_number", qty: "qty", quantity: "qty",
    status: "order_status", orderstatus: "order_status", unitdesc: "unit_desc", unitdescription: "unit_desc", shippingzip: "ship_zip", shipzip: "ship_zip",
  };
  const colFor = (h) => COLS[norm(h)] || (/deliver/.test(norm(h)) ? "delivery_no" : null);   // "Delivery #", "Delivery Number", "ABF Delivery No" ...
  const norm = (h) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // ArcBest's two groups lay the sheet out differently ("Arcbest Ref" / "801 Numbers", "Load ID" / "LD Number"), so the header row is
  // found by what its columns mean. One group also puts the phone under Email and the email under Phone on many rows; put those back.
  const isPhone = (v) => /^[\d\s().+-]{10,}$/.test(v || "");
  function fixContact(o) {
    const e = o.email || "", p = o.phone || "";
    if (!e.includes("@") && (p.includes("@") || (isPhone(e) && !isPhone(p)))) { o.email = p; o.phone = e; }
  }

  function parse(buf) {
    const wb = XLSX.read(buf, { type: "array" });
    for (const name of wb.SheetNames) {
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
      const hi = aoa.slice(0, 15).findIndex((row) => row.some((c) => colFor(c) === "arcbest_ref") && row.some((c) => norm(c) === "productshortcode"));
      if (hi < 0) continue;
      const map = aoa[hi].map(colFor);
      const rows = [], bad = [];
      aoa.slice(hi + 1).forEach((row, n) => {
        const o = {};
        map.forEach((k, i) => { if (k && !o[k]) o[k] = clean(row[i]); });
        if (!o.arcbest_ref && !o.item_number) return;                 // spacer row
        const q = Number(o.qty);
        if (!o.arcbest_ref || !o.item_number || !(q > 0) || !Number.isFinite(q)) { bad.push(hi + n + 2); return; }
        o.arcbest_ref = o.arcbest_ref.replace(/\.0+$/, "").toUpperCase();
        o.item_number = o.item_number.toUpperCase(); o.load_id = (o.load_id || "").toUpperCase(); o.qty = String(q);
        if (o.delivery_no) o.delivery_no = o.delivery_no.replace(/\.0+$/, "").toUpperCase();
        if (o.unit_desc) o.unit_desc = o.unit_desc.replace(/\s+/g, " ");
        if (o.comments === "0") o.comments = "";
        fixContact(o);
        rows.push(o);
      });
      return { sheet: name, rows, bad };
    }
    return null;
  }

  function pickFile() {
    if (!A.xlsxReady()) return;
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".xlsx,.xls,.xlsm,.csv";
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      busy(true, "Reading the file");
      let p;
      try { p = parse(await f.arrayBuffer()); } catch { p = null; }
      busy(false);
      if (!p) return alert("This doesn't look like the ArcBest open-orders sheet. It needs an Arcbest Ref (or 801 Numbers) column and a Product Short Code column.");
      if (!p.rows.length) return alert("No order lines were found in that file.");
      // compare with the list as it is right now, not as it was when this tab was opened
      let fresh = false;
      busy(true, "Checking against the current list");
      try { O.r = await api("orders"); render(); fresh = true; } catch { /* preview says it could not be checked */ }
      busy(false);
      preview(f.name, p, fresh);
    };
    inp.click();
  }

  function preview(file, p, fresh) {
    const master = new Set(((A.S.dash && A.S.dash.item_master) || []).map((m) => m.item_number));
    const units = p.rows.reduce((s, r) => s + Number(r.qty), 0);
    const loads = new Set(p.rows.map((r) => r.arcbest_ref)).size;
    const key = (r) => [r.arcbest_ref, (r.order_no || "").toUpperCase(), r.item_number].join("|");
    const cur = new Set((O.r ? O.r.lines : []).map(key)), incoming = new Set(p.rows.map(key));
    const isNew = [...incoming].filter((k) => !cur.has(k)).length;
    const gone = (O.r ? O.r.lines : []).filter((l) => !incoming.has(key(l)));
    const goneOpen = gone.filter((l) => l.status !== "Shipped");
    const drops = Object.values(goneOpen.reduce((m, l) => {   // one line per 801 # that Replace would remove
      const d = m[l.arcbest_ref] || (m[l.arcbest_ref] = { ref: l.arcbest_ref, dealer: l.dealer, units: 0 });
      d.units += Number(l.open_qty || 0); return m;
    }, {})).sort((a, b) => a.ref.localeCompare(b.ref));
    const dropUnits = drops.reduce((s, d) => s + d.units, 0), one = drops.length === 1, safe = fresh && !drops.length;
    const alertBox = !fresh ? `<div class="ord-drop"><b>Could not check this file against the current list.</b> Use Add unless you are sure this file has every open order.</div>`
      : drops.length ? `<div class="ord-drop"><b>Replace would remove ${plural(drops.length, "open order")} (${plural(dropUnits, "unit")}) that ${one ? "has" : "have"} not shipped and ${one ? "is" : "are"} not in this file.</b>
          If this file is from only one ArcBest group, use Add.<div class="ord-drop-list">${drops.map((d) => `<div>${esc(d.ref)} · ${esc(d.dealer)} · ${plural(d.units, "unit")}</div>`).join("")}</div></div>`
      : `<p class="sub">Every open order on the current list is in this file, so Replace will not remove any.</p>`;
    const unknown = [...new Set(p.rows.filter((r) => master.size && !master.has(r.item_number)).map((r) => r.item_number))];
    const warn = [];
    if (unknown.length) warn.push(`<li><b>Not on CFMoto's item list:</b> ${esc(unknown.join(", "))}. They will be allocated but can't match any inventory until the item list or the item # is fixed.</li>`);
    if (p.bad.length) warn.push(`<li><b>Skipped ${plural(p.bad.length, "row")}</b> missing a ref, item or qty: sheet row${p.bad.length === 1 ? "" : "s"} ${esc(p.bad.slice(0, 20).join(", "))}${p.bad.length > 20 ? " ..." : ""}</li>`);
    openModal("Upload open orders", `
      <p><b>${esc(file)}</b> (sheet ${esc(p.sheet)}): ${plural(p.rows.length, "order line")}, ${plural(units, "unit")} on ${plural(loads, "load")}.
        ${O.r && O.r.lines.length ? `${num(isNew)} new since the last upload.` : ""}</p>
      ${warn.length ? `<ul class="ord-warn">${warn.join("")}</ul>` : ""}
      ${alertBox}
      <fieldset class="ord-mode">
        <label><input type="radio" name="ordMode" value="replace"${safe ? " checked" : ""}> <b>Replace</b> the list with this file (use this for the full rolling list)</label>
        <label><input type="radio" name="ordMode" value="add"${safe ? "" : " checked"}> <b>Add</b> to the current list (a file with only new orders)</label>
      </fieldset>
      <p class="sub">Orders come off Allocated automatically as they ship under their Arcbest Ref or Load ID.</p>`,
      [{ label: "Cancel" }, { label: "Upload", cls: "primary", onClick: async () => {
        const mode = (document.querySelector('input[name="ordMode"]:checked') || {}).value || "add";
        closeModal();
        if (mode === "replace" && !safe && !await A.confirmBox("Replace the whole list?", fresh
          ? `<p>This removes <b>${plural(drops.length, "open order")} (${plural(dropUnits, "unit")})</b> that ${one ? "is" : "are"} not in this file.</p>`
          : "<p>This file could not be checked against the current list. Any order that is not in it will be removed.</p>", "Replace anyway")) return preview(file, p, fresh);
        busy(true, "Uploading open orders");
        try {
          const r = await api("orders_upload", { file, mode, rows: p.rows });
          toast(`Uploaded ${plural(r.lines, "line")}: ${num(r.added)} new, ${num(r.changed)} changed${r.removed ? `, ${num(r.removed)} dropped` : ""}.`, 5000);
          O.r = await api("orders"); render();
        } catch (e) { fail(e); }
        finally { busy(false); }
      } }]);
  }

  function uploads() {
    const u = O.r.uploads;
    openModal("Recent uploads", `<div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>File</th><th>How</th>
      <th class="r">Lines</th><th class="r">Units</th><th class="r">New</th><th class="r">Changed</th><th class="r">Dropped</th></tr></thead><tbody>${
      u.map((x) => `<tr><td>${esc(fmtStamp(x.uploaded_at))}</td><td>${esc(x.uploaded_by)}</td><td>${esc(x.file_name)}</td><td>${x.mode === "add" ? "Added" : "Replaced"}</td>
        <td class="r">${num(x.lines)}</td><td class="r">${num(x.units)}</td><td class="r">${num(x.added)}</td><td class="r">${num(x.changed)}</td><td class="r">${num(x.removed)}</td></tr>`).join("")
    }</tbody></table></div>`, [{ label: "Close" }]);
  }

  /* ---------- Excel ---------- */
  function exportXlsx() {
    if (!O.r || !A.xlsxReady()) return;
    const wb = XLSX.utils.book_new();
    const aoa = (cols, rows) => {
      const ws = XLSX.utils.aoa_to_sheet([cols.map((c) => c[1])].concat(rows.map((r) => cols.map(([k, , t]) =>
        t === "n" ? Number(r[k] || 0) : t === "d" ? (r[k] ? new Date(r[k] + "T00:00:00") : "") : String(r[k] ?? "")))), { cellDates: true, dateNF: "mm/dd/yyyy" });
      ws["!cols"] = cols.map(([k, l]) => ({ wch: Math.min(48, Math.max(l.length + 2, ...rows.slice(0, 300).map((r) => String(r[k] ?? "").length + 2))) }));
      return ws;
    };
    XLSX.utils.book_append_sheet(wb, aoa([["item_number", "Item #"], ["model", "Model"], ["ship_to", "Ships To"], ["on_hand", "On Hand", "n"],
      ["allocated", "Allocated", "n"], ["pending", "Pending", "n"], ["on_hold", "On Hold", "n"], ["available", "Available", "n"], ["loads", "Open Loads", "n"], ["dels", "Allocated To (Delivery #)"]],
      O.r.items.map((i) => ({ ...i, dels: (i.deliveries || []).map((d) => `${delNo(d)} (${d.open}${d.appt_at ? ", pickup " + apptTxt(d.appt_at) : ""})`).join("; ") }))), "Available");
    XLSX.utils.book_append_sheet(wb, aoa([["status", "Status"], ["order_status", "ArcBest Status"], ["delivery_no", "Delivery #"], ["arcbest_ref", "Arcbest Ref"], ["load_id", "Load ID"], ["appt", "Pickup Appt"], ["order_no", "Order #"],
      ["dealer", "Dealer"], ["city", "City"], ["state", "State"], ["item_number", "Item #"], ["model", "Model"], ["ship_to", "Ships To"],
      ["qty", "Qty", "n"], ["shipped", "Shipped", "n"], ["open_qty", "Open", "n"], ["ship_date", "Ship Date", "d"]],
      O.r.lines.map((l) => ({ ...l, delivery_no: l.delivery_no || l.arcbest_ref, appt: apptTxt(l.appt_at) }))), "Orders");
    XLSX.writeFile(wb, `${A.cfg.fileBase} Open Orders ${A.stamp()}.xlsx`);
  }

  /* ---------- wiring ---------- */
  document.querySelectorAll("#ordSeg .seg-btn").forEach((b) => (b.onclick = () => { O.view = b.dataset.view; render(); }));
  $("ordShipped").addEventListener("change", () => { O.showShipped = $("ordShipped").checked; render(); });
  let t = null;
  $("ordQ").addEventListener("input", () => { clearTimeout(t); t = setTimeout(render, 150); });
  $("ordRefreshBtn").onclick = load;
  $("ordUploadBtn").onclick = pickFile;
  $("ordHistBtn").onclick = uploads;
  $("ordExportBtn").onclick = () => (O.view === "stage" ? exportStage() : exportXlsx());
  $("ordPrintBtn").onclick = printStage;
  $("ordStage").addEventListener("click", (e) => {
    const d = e.target.closest("[data-day]"); if (d) { O.day = d.dataset.day; return renderStage(); }
    const i = e.target.closest("[data-find-item]"); if (i) A.runSearch("item:" + A.quoteIfNeeded(i.dataset.findItem));
  });
  $("ordTable").addEventListener("click", (e) => {
    const c = e.target.closest(".del-chip"); if (!c) return;
    e.stopPropagation(); O.view = "orders"; $("ordQ").value = c.dataset.ref; render();
  }, true);
  const pick = (tr) => {
    if (!tr || !O.r) return;
    if (tr.dataset.i !== undefined) return showLine(O.r.lines[+tr.dataset.i]);
    const it = O.r.items.find((i) => i.item_number === tr.dataset.item);
    if (it && Number(it.allocated)) { O.view = "orders"; $("ordQ").value = it.item_number; render(); }
  };
  $("ordTable").addEventListener("click", (e) => pick(e.target.closest("tr[data-i],tr[data-item]")));
  $("ordTable").addEventListener("keydown", (e) => { if (e.key === "Enter") pick(e.target.closest("tr[data-i],tr[data-item]")); });

  window.Orders = { show: () => load() };
})();
