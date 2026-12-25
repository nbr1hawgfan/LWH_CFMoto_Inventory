/* Signed BOLs: the driver-signed paperwork for each load, inbound and outbound, copied from the dock's scan folder.
   Has its own backend (config.js bolApi). The server decides who sees the tab and who gets the LWH tools. */
(function () {
  "use strict";
  const A = window.App;
  const { $, esc, num, plural, fmtDate, fmtStamp, isoLocal, busy, fail, toast, openModal, closeModal } = A;
  const B = { on: false, staff: false, review: null, rows: [], missing: false, loaded: false };
  const JOB_LATE_MIN = 60;

  async function call(action, payload) {
    let res;
    try {
      res = await fetch(A.cfg.bolApi, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, token: A.S.token, ...payload }) });
    } catch { throw new Error("Can't reach the server. Check your connection and try again."); }
    const d = await res.json().catch(() => ({}));
    if (res.status === 401 && d.error === "SESSION_EXPIRED") { A.signOut(true); throw new Error("SESSION_EXPIRED"); }
    if (!res.ok) throw new Error(d.error || "Something went wrong. Please try again.");
    return d;
  }

  async function init() {
    Object.assign(B, { on: false, staff: false, review: null, rows: [], missing: false, loaded: false });
    if (!A.cfg.bolApi) return;
    try { Object.assign(B, await call("status")); } catch { /* the rest of the app works without it */ }
    $("bolsTab").hidden = !B.on;
  }
  async function refs(from, to) {
    try { return new Set((await call("refs", { from, to })).refs); } catch { return new Set(); }
  }

  /* ---------- open one file ---------- */
  async function open(id) {
    const w = window.open("", "_blank");            // opened now, while it still counts as a tap, or phones block it
    if (w) try { w.document.write("<p style='font:18px Arial;padding:24px'>Opening the BOL...</p>"); } catch { /* ignore */ }
    try {
      const { url } = await call("open", { id });
      if (w) w.location.replace(url);
      else openModal("Signed BOL", `<p>Your browser blocked the new window.</p><p><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">Open the BOL</a></p>`, [{ label: "Close" }]);
    } catch (e) { if (w) w.close(); fail(e); }
  }
  async function download(id) {
    try { const { url } = await call("open", { id, download: true }); location.href = url; } catch (e) { fail(e); }
  }

  /* ---------- table ---------- */
  const btns = (l) => (l.bols || []).map((b, i) => `<button class="btn small primary" data-open="${esc(b.id)}">View BOL${l.bols.length > 1 ? " " + (i + 1) : ""}</button>
      <button class="btn small" data-dl="${esc(b.id)}" aria-label="Download BOL ${esc(l.ref)}">Download</button>`).join(" ")
    || `<span class="bol-none">${l.date >= isoLocal(new Date()) ? "Not scanned yet" : "No BOL"}</span>`;
  const head = () => `<tr><th>BOL</th><th>Date</th><th>Direction</th><th>Bill-To Ref</th><th>Customer Order #</th><th>Shipper / Dealer</th><th>Carrier</th><th class="r">Units</th>${B.staff ? "<th></th>" : ""}</tr>`;
  const row = (l) => `<tr><td class="bol-btns">${btns(l)}</td><td data-l="Date">${fmtDate(l.date)}</td>
      <td data-l="Direction"><span class="dir ${esc(l.direction)}">${esc(l.direction)}</span></td><td data-l="Bill-To Ref"><strong>${esc(l.ref)}</strong></td>
      <td data-l="Customer Order #">${esc(l.order_no || "")}</td><td data-l="${l.direction === "Inbound" ? "Shipper" : "Dealer"}">${esc(l.party || "")}</td>
      <td data-l="Carrier">${esc(l.carrier || "")}</td><td class="r" data-l="Units">${num(l.units)}</td>${B.staff
        ? `<td><button class="btn link" data-add="${esc(l.ref)}" data-has="${l.bols ? 1 : ""}">${l.bols ? "Add / replace" : "Upload BOL"}</button></td>` : ""}</tr>`;
  function wire(el) {
    el.onclick = (e) => {
      const o = e.target.closest("[data-open]"); if (o) return open(o.dataset.open);
      const d = e.target.closest("[data-dl]"); if (d) return download(d.dataset.dl);
      const a = e.target.closest("[data-add]"); if (a) return add(a.dataset.add, !!a.dataset.has);
    };
  }

  async function load(opts) {
    const q = opts.query || "";
    B.last = opts; B.missing = !!opts.missing;
    busy(true, "Finding signed BOLs");
    try {
      const r = await call("list", { query: q, from: $("bolFrom").value, to: $("bolTo").value, direction: $("bolDir").value, missing: B.missing });
      B.rows = r.loads; B.loaded = true;
      $("bolTable").querySelector("thead").innerHTML = head();
      const none = q ? `No signed BOL was found for "${esc(q)}". Check the number, or try part of it.` : B.missing ? "Every load in these dates has a signed BOL." : "No signed BOLs in these dates.";
      $("bolTable").querySelector("tbody").innerHTML = r.loads.map(row).join("") || `<tr><td class="empty" colspan="${B.staff ? 9 : 8}">${none}</td></tr>`;
      const range = q ? `matching "${q}"` : `${fmtDate($("bolFrom").value)} to ${fmtDate($("bolTo").value)}`;
      $("bolInfo").textContent = !r.total ? "" : (B.missing ? `${plural(r.total, "load")} with no signed BOL, ${range}`
        : B.staff ? `${num(r.with_bol)} of ${plural(r.total, "load")} have a signed BOL, ${range}` : `${plural(r.total, "load")} with a signed BOL, ${range}`)
        + (r.total > r.loads.length ? `. Showing the newest ${num(r.loads.length)}; narrow the dates to see the rest.` : ".");
    } catch (e) { fail(e); }
    finally { busy(false); }
  }

  /* ---------- LWH: what needs attention ---------- */
  function paintStaff() {
    const v = B.review, box = $("bolStaff");
    if (!B.staff || !v) { box.hidden = true; return; }
    const bits = [], min = v.last_run ? Math.floor((Date.now() - new Date(v.last_run)) / 60000) : null;
    if (v.last_run === null) bits.push("<span><strong>The scan copy has not run yet.</strong></span>");
    else if (min >= JOB_LATE_MIN) bits.push(`<span><strong>The scan copy is late.</strong> Last run ${esc(fmtStamp(v.last_run))}.</span>`);
    if (Number(v.storage_gb) >= Number(v.max_gb)) bits.push(`<span><strong>BOL copies are paused</strong> to keep room for dock photos (${esc(v.storage_gb)} GB used).</span>`);
    if (v.missing) bits.push(`<span>${plural(v.missing, "load")} with no signed BOL <button class="btn small" data-miss>Show</button></span>`);
    if (v.unmatched.length) bits.push(`<span>${plural(v.unmatched.length, "scan")} not matched to a load <button class="btn small" data-un>Review</button></span>`);
    box.hidden = !bits.length; box.innerHTML = bits.join("");
  }
  async function refreshReview() { try { Object.assign(B, await call("status")); } catch { /* keep the old one */ } paintStaff(); }

  function review() {
    openModal("Scans not matched to a load", `<p>These file names don't match a load, so they were not copied. Type the right number, or ignore files that aren't CFMoto loads. Matched files show up after the next copy (about 5 minutes).</p>
      ${B.review.unmatched.map((u, i) => `<div class="bol-un" data-i="${i}"><div><strong>${esc(u.name)}</strong><div class="sub">${esc(u.folder || "")} &middot; scanned ${esc(fmtStamp(u.scanned_at))}</div></div>
        <input type="text" placeholder="801... or CFM-..." aria-label="Load number for ${esc(u.name)}"><button class="btn small primary" data-save>Match</button><button class="btn small" data-ignore>Ignore</button></div>`).join("")}`, [{ label: "Close" }], refreshReview);
    $("modalBody").onclick = async (e) => {
      const save = e.target.closest("[data-save]"), ign = e.target.closest("[data-ignore]"); if (!save && !ign) return;
      const el = e.target.closest(".bol-un"), u = B.review.unmatched[+el.dataset.i], ref = el.querySelector("input").value.trim();
      if (save && !ref) { el.querySelector("input").focus(); return; }
      try { const r = await call("assign", { key: u.key, ref: save ? ref : "" }); el.remove(); toast(r.ref ? `Matched to ${r.ref}` : "Ignored"); } catch (x) { fail(x); }
    };
  }

  function add(ref, has) {
    openModal(`${has ? "Add or replace" : "Upload"} the BOL for ${ref}`, `<div class="bol-add">
      <label for="bolFile">Signed BOL (PDF, or a clear photo)</label><input type="file" id="bolFile" accept="application/pdf,image/jpeg,image/png">
      ${has ? `<label class="inline"><input type="checkbox" id="bolRepl" checked> Replace the BOL that is there now</label>` : ""}</div>`,
      [{ label: "Go back" }, { label: "Upload", cls: "primary", onClick: async () => {
        const f = $("bolFile").files[0]; if (!f) return alert("Pick the file first.");
        if (f.size > 25 * 1024 * 1024) return alert("That file is over 25 MB. Scan it at a lower setting.");
        const replace = has && $("bolRepl").checked;
        busy(true, "Uploading the BOL");
        try {
          const up = await call("upload", { ref, name: f.name, type: f.type });
          const r = await fetch(up.url, { method: "PUT", headers: { "Content-Type": f.type }, body: f }).catch(() => null);
          if (!r || !r.ok) throw new Error("The file did not upload. Check your connection and try again.");
          await call("uploaded", { ref, name: f.name, path: up.path, replace });
          closeModal(); toast(`BOL saved for ${ref}`);
          if (B.last) await load(B.last);
          refreshReview();
        } catch (e) { fail(e); } finally { busy(false); }
      } }]);
    $("modalBody").onclick = null;
  }

  /* ---------- from other tabs ---------- */
  async function popup(title, query, only) {
    busy(true, "Finding signed BOLs");
    let r;
    try { r = await call("list", { query }); } catch (e) { fail(e); return; } finally { busy(false); }
    const rows = r.loads.filter((l) => l.bols && (!only || l.ref.toUpperCase() === only.toUpperCase()));
    if (only && rows.length === 1 && rows[0].bols.length === 1) return openModal(title, card(rows[0]), [{ label: "Close" }]), wire($("modalBody"));
    openModal(title, rows.length ? rows.map(card).join("") : "<p>No signed BOL is on file yet. Paperwork is scanned the same day the load is finished.</p>", [{ label: "Close" }]);
    wire($("modalBody"));
  }
  const card = (l) => `<div class="bol-un"><div><strong>${esc(l.ref)}</strong> <span class="dir ${esc(l.direction)}">${esc(l.direction)}</span>
      <div class="sub">${fmtDate(l.date)}${l.party ? " &middot; " + esc(l.party) : ""}</div></div>${btns(l)}</div>`;

  function show() {
    paintStaff();
    if (!B.loaded) load({});
    refreshReview();
  }
  const find = () => { const q = $("bolQ").value.trim(); if (!q) return load({}); if (q.length < 3) return $("bolQ").focus(); load({ query: q }); };
  { const t = new Date(), f = new Date(); f.setDate(f.getDate() - 6); $("bolFrom").value = isoLocal(f); $("bolTo").value = isoLocal(t); }
  $("bolFindBtn").onclick = find;
  $("bolQ").addEventListener("keydown", (e) => { if (e.key === "Enter") find(); });
  $("bolClearBtn").onclick = () => { $("bolQ").value = ""; load({}); };
  $("bolRangeBtn").onclick = () => { $("bolQ").value = ""; load({}); };
  $("bolDir").onchange = () => load({ ...(B.last || {}) });
  $("bolStaff").onclick = (e) => {
    if (e.target.closest("[data-un]")) return review();
    if (e.target.closest("[data-miss]")) { $("bolQ").value = ""; $("bolFrom").value = "2026-11-30"; $("bolTo").value = isoLocal(new Date()); load({ missing: true }); }
  };
  wire($("bolTable"));

  window.Bols = { on: () => B.on, init, refs, show, forRef: (ref) => popup(`Signed BOL · ${ref}`, ref, ref), forQuery: (q) => popup(`Signed BOLs · ${q}`, q) };
})();
