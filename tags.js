/* 4x6 tags (Code 128). One unit per 4 x 6 in label.
   What goes on the tag comes from the customer's v3 config (Supabase cust_app_customers.v3.tag):
     top       optional field with its own barcode above the large one (CFMoto: item_number, set in config.js tag)
     bottom    optional field with its own barcode under the large one (CFMoto: unique2 = color)
     manual    true = tags can also be typed in (unit not received yet, or its label can't be scanned)
     big       field for the large barcode (Nissan: customer_id = Return Auth)
     fallback  field used when "big" is blank (Nissan: lwh_id = Control #), and the tag says so
     small     second, smaller barcode (Nissan: lwh_id)
     fields    the text lines under the barcodes
     brand     "customer" = the customer's name only: no Logistics Warehouse / ArcBest name and no LWH
               warehouse code (CFMoto: the tag travels with the unit to the dealer)
   Labels come from the customer's column names, so CFMoto / ArcBest only need their own config. */
(function () {
  "use strict";
  const A = window.App;
  const { $, esc, num, plural, fmtDate, api, busy, toast, fail, confirmBox } = A;
  const T = { rows: [], last: "" };
  const PREVIEW_MAX = 12;
  const ASK_OVER = 150;

  const cfg = () => Object.assign({ big: "customer_id", fallback: "lwh_id", small: "lwh_id",
    fields: ["item_number", "item_description", "unique2", "date_received", "bay"] },
    (A.S.dash && A.S.dash.customer && A.S.dash.customer.tag) || (A.S.config && A.S.config.tag) || {}, A.cfg.tag || {});   // dashboard copy is fresh
  const label = (k) => A.labelOf(k, { lwh_id: "LWH ID", customer_id: "Customer ID", item_number: "Item", bay: "Bay",
    date_received: "Received", lot_number: "Lot", unique2: "Color", item_description: "Description" }[k] || k);
  const val = (row, k) => {
    const v = row[k];
    if (v === null || v === undefined) return "";
    return k === "date_received" ? fmtDate(v) : String(v);
  };

  function tagHtml(row) {
    const c = cfg();
    let bigKey = c.big, bigVal = val(row, c.big), note = "";
    if (!bigVal && !row.manual) { bigKey = c.fallback; bigVal = val(row, c.fallback); note = `No ${label(c.big)} on file: large barcode is the ${label(c.fallback)}`; }
    const smallVal = c.small && c.small !== bigKey ? val(row, c.small) : "";
    const topVal = c.top && c.top !== bigKey ? val(row, c.top) : "";
    const botVal = c.bottom ? val(row, c.bottom).toUpperCase() : "";
    const bay = (c.fields || []).includes("bay");
    const lines = (c.fields || []).filter((k) => k !== "bay" && !(topVal && k === c.top) && !(botVal && k === c.bottom)).map((k) => [label(k), val(row, k)]).filter(([, v]) => v);
    const custOnly = c.brand === "customer";
    const custName = esc((A.cfg.fileBase || A.S.dash.customer.name || "").toUpperCase());
    return `<div class="t46${topVal ? " has-top" : ""}${c.bottom ? " has-bottom" : ""}">
      <div class="t46-head${custOnly ? " solo" : ""}">
        ${custOnly ? "" : `<div class="t46-co">Logistics Warehouse, Inc.<small>${esc(A.cfg.account ? A.cfg.account + " account" : "Fort Smith, AR")}</small></div>`}
        <div class="t46-cust">${custName}</div>
      </div>
      ${topVal ? `<div class="t46-biglab">${esc(A.cfg.tag.top_label || label(c.top))}</div>
      <svg class="t46-top" data-bc="${esc(topVal)}" data-size="big"></svg>
      <div class="t46-bigtxt">${esc(topVal)}</div>` : ""}
      <div class="t46-biglab">${esc(label(bigKey))}</div>
      <svg class="t46-big" data-bc="${esc(bigVal)}" data-size="big"></svg>
      <div class="t46-bigtxt">${esc(bigVal)}</div>
      ${note ? `<div class="t46-note">${esc(note)}</div>` : ""}
      ${botVal ? `<div class="t46-biglab t46-botlab">${esc(label(c.bottom))}<b>${esc(botVal)}</b></div>
      <svg class="t46-bot" data-bc="${esc(botVal)}" data-size="big"></svg>` : ""}
      ${smallVal || bay ? `<div class="t46-row">
        ${smallVal ? `<div class="t46-small"><svg data-bc="${esc(smallVal)}" data-size="small"></svg>
          <div><span>${esc(label(c.small))}</span> ${esc(smallVal)}</div></div>` : '<div class="t46-small"></div>'}
        ${bay ? `<div class="t46-bay">Bay<b>${esc(val(row, "bay"))}</b></div>` : ""}
      </div>` : ""}
      <dl class="t46-grid">${lines.map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
      <div class="t46-foot"><span>${custOnly ? "" : esc(row.location || "")}</span><span>Printed ${esc(new Date().toLocaleDateString("en-US"))}</span></div>
    </div>`;
  }

  function draw(root) {
    if (!window.JsBarcode) return false;
    root.querySelectorAll("svg[data-bc]").forEach((svg) => {
      const v = svg.getAttribute("data-bc"), big = svg.dataset.size === "big";
      if (!v) { svg.remove(); return; }
      try {
        window.JsBarcode(svg, v, { format: "CODE128", displayValue: false, margin: 0,
          width: big ? (v.length > 16 ? 2 : 3) : (v.length > 10 ? 1.4 : 2), height: big ? 120 : 44 });
        svg.setAttribute("preserveAspectRatio", "none");
      } catch { svg.outerHTML = '<span class="bc-err">Can\'t make a barcode for this value</span>'; }
    });
    return true;
  }

  /* print: a 4x6 page size only while the tags print, so the other sheets still print on letter paper */
  function print(rows, what) {
    if (!rows.length) return;
    if (!window.JsBarcode) { alert("The barcode tool didn't load. Check your connection, refresh the page and try again."); return; }
    let host = $("tagPrint");
    if (!host) { host = document.createElement("div"); host.id = "tagPrint"; document.body.appendChild(host); }
    host.innerHTML = rows.map(tagHtml).join("");
    draw(host);
    const page = document.createElement("style");
    page.textContent = "@page{size:4in 6in;margin:0}";
    document.head.appendChild(page);
    document.body.classList.add("printing-tags");
    const old = document.title;
    document.title = `${A.cfg.fileBase} Tags ${A.stamp()}`;
    const done = () => {
      document.body.classList.remove("printing-tags"); page.remove(); host.innerHTML = ""; document.title = old;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    api("tag_log", { count: rows.length, what: what || "" }).catch(() => {});
    setTimeout(() => window.print(), 80);
  }

  async function printChecked(rows, what) {
    if (rows.length > ASK_OVER && !(await confirmBox("Print a lot of tags?",
      `<p>This prints <strong>${num(rows.length)}</strong> tags, one label each. Continue?</p>`, `Print ${num(rows.length)} tags`))) return;
    print(rows, what);
  }

  /* ---------- Tags tab ---------- */
  function render(r, info) {
    const nf = (r && r.not_found) || [];
    $("tagNotFound").hidden = !nf.length;
    if (nf.length) $("tagNotFound").innerHTML = `<span><strong>${nf.length === 1 ? "1 entry" : num(nf.length) + " entries"} not found</strong> in current inventory: ${esc(nf.slice(0, 40).join(", "))}${nf.length > 40 ? " ..." : ""}</span>`;
    $("tagPrintBtn").disabled = !T.rows.length;
    $("tagPrintBtn").textContent = T.rows.length ? `Print ${plural(T.rows.length, "tag")}` : "Print tags";
    $("tagInfo").textContent = r ? (T.rows.length ? `${plural(T.rows.length, A.unit())} found.` + (T.rows.length > PREVIEW_MAX ? ` Showing the first ${PREVIEW_MAX}.` : "") : "Nothing found.") : "";
    if (info) $("tagInfo").textContent = info;
    const host = $("tagPreview");
    host.innerHTML = T.rows.slice(0, PREVIEW_MAX).map(tagHtml).join("") +
      (T.rows.length > PREVIEW_MAX ? `<p class="tag-more">+ ${num(T.rows.length - PREVIEW_MAX)} more</p>` : "");
    draw(host);
  }

  async function find() {
    const q = $("tagQ").value.trim();
    if (!q) { $("tagQ").focus(); return; }
    busy(true, "Finding units");
    try {
      const r = await api("export", { query: q, location: "ALL", purpose: "tags" });
      T.rows = r.rows || []; T.last = q;
      render(r);
    } catch (e) { fail(e); }
    finally { busy(false); }
  }

  async function fromSearch(query, location) {
    busy(true, "Getting the units");
    let r;
    try { r = await api("export", { query, location, purpose: "tags" }); }
    catch (e) { busy(false); fail(e); return; }
    busy(false);
    printChecked(r.rows || [], query ? `search "${query.slice(0, 60)}"` : "all on hand");
  }

  function sample() {
    const row = (A.S.lastSearch && A.S.lastSearch.rows[0]) || T.rows[0];
    if (row) return print([row], "test tag");
    print([{ lwh_id: "4369393", customer_id: "5931-T26228662", item_number: "3102MX427CRE", item_description: "3102M-X427CRE",
      category: "Transmissions", chassis: "", unique2: "NEBULA BLACK", lot_additional: "", lot_number: "20261125",
      date_received: "2026-11-25", bay: "TEST", location: "TEST TAG" }], "test tag");
  }

  /* ---------- type in a tag ----------
     For a unit that is not in inventory yet, or whose factory label can't be scanned: item, color and serials come off the label
     or the packing slip. Nothing is saved to inventory; this only prints labels. */
  // Standard 17-character serials (VINs) carry a check digit in position 9, so most typing mistakes can be caught.
  function serialProblem(v) {
    if (v.length !== 17) return `has ${v.length} characters, not 17`;
    if (/[IOQ]/.test(v)) return "has the letter I, O or Q, which these serials never use (check for 1 or 0)";
    if (!/^[A-Z0-9]{17}$/.test(v)) return "has a character that is not a letter or number";
    const w = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2], L = "ABCDEFGHJKLMNPRSTUVWXYZ", N = "12345678123457923456789";
    const r = [...v].reduce((s, ch, i) => s + (/\d/.test(ch) ? +ch : +N[L.indexOf(ch)]) * w[i], 0) % 11;
    return v[8] === (r === 10 ? "X" : String(r)) ? "" : "does not pass the serial number check, so a character is probably wrong";
  }
  const masterRows = () => (A.S.dash && A.S.dash.item_master) || [];
  const findItem = (v) => masterRows().find((m) => String(m.item_number).toUpperCase() === v);
  function colorOf(m) {
    const t = String((m && m.model) || "").toUpperCase();
    return ((A.cfg.colors || []).find((c) => t.endsWith(" " + c.toUpperCase())) || "").toUpperCase();
  }
  function manual(prev) {
    const p = prev || {}, up = (id) => $(id).value.trim().toUpperCase();
    const colors = [...new Set([...(A.cfg.colors || []).map((c) => c.toUpperCase()), ...((A.S.dash && A.S.dash.item_colors) || []).map((c) => c.color).filter((c) => c !== "Not recorded")])];
    const read = () => {
      const item = up("tmItem"), color = up("tmColor"), ref = up("tmRef");
      const all = $("tmSerials").value.toUpperCase().split(/[\n\r\t,;]+/).map((s) => s.trim()).filter(Boolean);
      const serials = [...new Set(all)];
      $("tmErr").textContent = !item ? "Enter the item number." : !serials.length ? "Enter at least one serial number."
        : [item, color, ref, ...serials].some((v) => /[^\x20-\x7E]/.test(v)) ? "One of these has a character a barcode can't hold. Retype it."
        : serials.length > 500 ? "That is more than 500 serial numbers. Do them in smaller groups." : "";
      if ($("tmErr").textContent) return null;
      const m = findItem(item), onHand = ((A.S.dash && A.S.dash.items) || []).find((i) => String(i.item_number).toUpperCase() === item);
      const desc = onHand ? onHand.description : m ? (colorOf(m) ? m.model.slice(0, -colorOf(m).length).trim() : m.model) : "";
      const warn = [];
      if (masterRows().length && !m) warn.push(`Item <b>${esc(item)}</b> is not on CFMoto's item list.`);
      if (m && colorOf(m) && color && color !== colorOf(m)) warn.push(`Item <b>${esc(item)}</b> is ${esc(colorOf(m))} on CFMoto's item list, not ${esc(color)}.`);
      if (!color) warn.push("No color entered, so the tag will not have a color barcode.");
      serials.forEach((s) => { const why = serialProblem(s); if (why) warn.push(`Serial <b>${esc(s)}</b> ${why}.`); });
      if (all.length > serials.length) warn.push(`${plural(all.length - serials.length, "repeated serial number")} left out.`);
      return { form: { item, color, ref, serials: $("tmSerials").value }, warn,
        rows: serials.map((s) => ({ manual: true, item_number: item, customer_id: s, unique2: color, item_description: desc, bill_to_ref: ref })) };
    };
    const go = async (now) => {
      const r = read(); if (!r) return;
      A.closeModal();
      if (r.warn.length && !(await confirmBox("Check before printing", `<ul class="ord-warn">${r.warn.slice(0, 15).map((w) => `<li>${w}</li>`).join("")}${r.warn.length > 15 ? `<li>and ${num(r.warn.length - 15)} more</li>` : ""}</ul>`, "It is right, continue"))) return manual(r.form);
      if (now) return printChecked(r.rows, "typed in");
      T.rows = T.rows.concat(r.rows); T.last = "typed in";
      render({ not_found: [] }, `${plural(T.rows.length, "tag")} ready to print.`);
    };
    A.openModal("Type in a tag", `
      <p class="sub">For a unit that is not in inventory yet, or whose label can't be scanned. This only prints labels; it does not receive the unit.</p>
      <div class="field"><label for="tmItem">Item number</label><input type="text" id="tmItem" list="tmItems" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(p.item || "")}">
        <datalist id="tmItems">${masterRows().map((m) => `<option value="${esc(m.item_number)}">${esc(m.model || "")}</option>`).join("")}</datalist><p class="hint" id="tmModel"></p></div>
      <div class="field"><label for="tmColor">Color</label><input type="text" id="tmColor" list="tmColors" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(p.color || "")}" placeholder="Fills in from the item number">
        <datalist id="tmColors">${colors.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist></div>
      <div class="field"><label for="tmSerials">Serial numbers, one per line</label><textarea id="tmSerials" rows="4" autocomplete="off" autocapitalize="characters" spellcheck="false">${esc(p.serials || "")}</textarea>
        <p class="hint">One tag prints for each serial number.</p></div>
      <div class="field"><label for="tmRef">Bill-To Ref (optional)</label><input type="text" id="tmRef" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(p.ref || "")}"></div>
      <p class="form-err" id="tmErr" role="alert"></p>`,
      [{ label: "Cancel" }, { label: "Add to list", onClick: () => go(false) }, { label: "Print now", cls: "primary", onClick: () => go(true) }]);
    let auto = "";
    const fill = () => {
      const m = findItem(up("tmItem")), c = m ? colorOf(m) : "";
      $("tmModel").textContent = m ? `${m.model}${m.ship_to === "California" ? " (California only)" : ""}` : "";
      if (c && (!$("tmColor").value || $("tmColor").value === auto)) { $("tmColor").value = c; auto = c; }
    };
    $("tmItem").addEventListener("input", fill); if (p.item) fill();
    const next = (from, to) => $(from).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fill(); $(to()).focus(); } });   // a scanner sends Enter
    next("tmItem", () => ($("tmColor").value ? "tmSerials" : "tmColor")); next("tmColor", () => "tmSerials");
  }

  function show() {
    $("tagManualBtn").hidden = !cfg().manual;
    $("tagBigName").textContent = label(cfg().big);
    $("tagTopNote").textContent = cfg().top ? `, plus ${(cfg().top_label || label(cfg().top)).toLowerCase()}${cfg().bottom ? " and " + label(cfg().bottom).toLowerCase() : ""} barcodes` : "";
    if (!$("tagQ").value) setTimeout(() => $("tagQ").focus(), 30);
  }

  $("tagFindBtn").onclick = find;
  $("tagClearBtn").onclick = () => { $("tagQ").value = ""; T.rows = []; render(null); $("tagQ").focus(); };
  $("tagPrintBtn").onclick = () => printChecked(T.rows, T.last ? `"${T.last.slice(0, 60)}"` : "");
  $("tagSampleBtn").onclick = sample;
  $("tagManualBtn").onclick = () => manual();
  $("tagQ").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); find(); } });

  window.Tags = { show, print: printChecked, fromSearch };
})();
