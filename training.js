/* Training tab: watch and sign, and for LWH and admins the video link, the no-PIN link for the dock, and who has signed. */
(function () {
  "use strict";
  const A = window.App, { $, S, esc, num, plural, fmtStamp, fmtDate, busy, toast, fail, openModal, closeModal, confirmBox, isLwh } = A;
  const T = { t: null, rows: [], key: "", stop: null };
  const link = () => new URL("training.html", location.href.split("#")[0]).href + "#k=" + T.key;
  const guess = (u) => { const v = window.VTT.parse(u); return v ? window.VTT.KIND[v.kind] : u ? "That isn't a link we can use. It should start with https://" : ""; };
  async function load() {
    busy(true, "Loading training");
    try { const r = await window.Hub.call("training"); T.t = r.training || {}; T.rows = r.signoffs || []; T.key = r.link_key || ""; paint(); } catch (e) { fail(e); } finally { busy(false); }
  }
  function start() { if (T.stop) T.stop(); const team = /team|arcbest/i.test(S.name);
    T.stop = window.VTT.mount($("trWatch"), { training: T.t, name: team ? "" : S.name, company: S.role === "customer" ? "" : undefined, next: "Next person", sign: async (x) => { const r = await window.Hub.call("training_sign", x); T.rows.unshift({ ...x, ...r }); staff(); return r; } }); }
  function staff() {
    $("trStaff").hidden = !isLwh(); if (!isLwh()) return;
    $("trTitle").value = T.t.title || "Tying Down CFMOTO Vehicles for Transport"; $("trUrl").value = T.t.url || ""; $("trMin").value = T.t.minutes || ""; hint();
    $("trLink").value = T.key ? link() : ""; if (T.key && window.qrcode) { const q = window.qrcode(0, "M"); q.addData(link()); q.make(); $("trQr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
    const f = $("trFind").value.trim().toLowerCase(), r = T.rows.filter((x) => !f || [x.person, x.company, x.role].join(" ").toLowerCase().includes(f)); T.show = r;
    $("trInfo").textContent = T.rows.length ? `${plural(T.rows.length, "signed form")}${f ? `, ${num(r.length)} showing` : ""}.` : "";
    $("trTable").querySelector("tbody").innerHTML = r.map((x) => `<tr><td><strong>${esc(x.person)}</strong></td><td>${esc(x.company)}</td><td>${esc(x.role)}</td><td>${esc(fmtDate(x.signed_date))}</td><td>${x.watched_pct ? "Full video" : "Timed"}</td><td><div class="user-actions"><button class="btn small" data-pdf="${x.id}">Signed form</button>${S.role === "admin" ? `<button class="btn small" data-del="${x.id}">Remove</button>` : ""}</div></td></tr>`).join("") || `<tr><td class="empty" colspan="6">${T.rows.length ? "No one matches that." : "No one has signed yet."}</td></tr>`;
    $("trAll").disabled = $("trXl").disabled = !r.length;
  }
  const hint = () => { $("trHint").textContent = guess($("trUrl").value.trim()); const v = window.VTT.parse($("trUrl").value); $("trMinWrap").hidden = !v || !/embed|open/.test(v.kind); };
  function paint() { start(); staff(); }
  $("trUrl").oninput = hint; $("trFind").oninput = staff;
  $("trSave").onclick = async () => {
    const t = { title: $("trTitle").value.trim(), url: $("trUrl").value.trim(), minutes: Number($("trMin").value) || null }, v = window.VTT.parse(t.url);
    if (t.url && !v) return toast("Check the link. It should start with https://"); if (v && /embed|open/.test(v.kind) && !t.minutes) { $("trMin").focus(); return toast("Enter how many minutes the video runs"); }
    try { busy(true, "Saving"); const r = await window.Hub.call("training_save", { training: t }); T.t = r.training; T.key = r.link_key; paint(); toast("Video saved for everyone"); } catch (e) { fail(e); } finally { busy(false); }
  };
  $("trCopy").onclick = () => navigator.clipboard.writeText(link()).then(() => toast("Link copied")).catch(() => $("trLink").select());
  $("trPoster").onclick = () => window.Sheets.print(`<div class="ps-page tr-poster"><h1>Load securement training</h1><p>Required before handling, loading, securing or transporting CFMOTO vehicles.</p>${$("trQr").innerHTML}<h2>Scan with your phone's camera</h2><p>Watch the video, then sign with your finger. No PIN needed.</p><p class="sm">Logistics Warehouse, Inc.</p></div>`, "Training poster");
  $("trNew").onclick = async () => { if (!(await confirmBox("Make a new dock link?", "<p>The current link and any printed QR codes stop working. Signed forms stay.</p>", "Make a new link"))) return; try { T.key = (await window.Hub.call("training_key")).link_key; staff(); toast("New link ready"); } catch (e) { fail(e); } };
  $("trAll").onclick = () => { toast("Building the PDF"); window.VTT.pdf(T.show, `CFMOTO training sign-offs ${A.stamp()}`).catch(fail); };
  $("trXl").onclick = () => { if (!A.xlsxReady()) return; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Name", "Company", "Role", "Date signed", "Saved", "Form"], ...T.show.map((x) => [x.person, x.company, x.role, x.signed_date, fmtStamp(x.created_at), window.VTT.FORM.no])]), "Sign-offs"); XLSX.writeFile(wb, `CFMOTO Training Sign-offs ${A.stamp()}.xlsx`); };
  $("trTable").onclick = async (e) => {
    const p = e.target.closest("[data-pdf]"), d = e.target.closest("[data-del]"), x = T.rows.find((r) => String(r.id) === (p || d || { dataset: {} }).dataset[p ? "pdf" : "del"]); if (!x) return;
    if (p) return window.VTT.pdf([x], `CFMOTO training ${x.person}`).catch(fail);
    if (await confirmBox("Remove this sign-off?", `<p>${esc(x.person)} will need to watch the video and sign again.</p>`, "Remove", "danger")) try { await window.Hub.call("training_remove", { id: x.id }); T.rows = T.rows.filter((r) => r !== x); staff(); } catch (er) { fail(er); }
  };
  window.Training = { show: load, leave: () => { if (T.stop) T.stop(); T.stop = null; $("trWatch").innerHTML = ""; } };
})();
