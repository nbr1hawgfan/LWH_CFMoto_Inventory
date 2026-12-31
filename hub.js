/* Ask, Models, Calendar and Bay map. Numbers come from brain.js; sign-in, tables and dialogs from app.js.
   Data: the cfmoto-hub function (units on hand, saved in / out history, dock bookings, Zero Street layout) + open orders. */
(function () {
  "use strict";
  const A = window.App, X = window.Brain, U = window.UnitArt;
  const { S, $, esc, num, plural, api, busy, toast, fail, openModal, closeModal, showTab, runSearch, isLwh, cfg } = A;
  const H = { B: null, raw: null, orders: null, at: 0, wait: null, prev: null, seq: 0, noted: "" };

  async function call(action, payload) {
    let res;
    try { res = await fetch(cfg.hubApi, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, token: S.token, ...payload }) }); }
    catch { throw new Error("Can't reach the server. Check your connection and try again."); }
    const d = await res.json().catch(() => ({}));
    if (res.status === 401 && d.error === "SESSION_EXPIRED") { A.signOut(true); throw new Error("SESSION_EXPIRED"); }
    if (!res.ok) throw new Error(d.error || "Something went wrong. Please try again.");
    return d;
  }
  const note = (kind, what) => { if (H.noted === kind + what) return; H.noted = kind + what; call("note", { kind, what }).catch(() => {}); };
  /* one copy of the data, refreshed when it is more than 5 minutes old */
  async function data() {
    if (H.B && Date.now() - H.at < 5 * 60000) return H.B;
    if (H.wait) return H.wait;
    H.wait = (async () => {
      const [raw, orders] = await Promise.all([call("data"), S.features.open_orders ? api("orders") : null]);
      H.raw = raw; H.orders = orders; H.B = X.build(raw, orders, (S.dash && S.dash.item_master) || [], cfg.typeNames, cfg.dealerCities); H.B.who = isLwh(); H.at = Date.now(); return H.B;
    })();
    try { return await H.wait; } finally { H.wait = null; }
  }
  const marks = (rows) => rows.map((r) => `<span class="ug" style="--p:${U.swatch(r.c)}" title="${esc(r.name)}, ${esc(X.nice(r.c))}: ${num(r.n)}">${"<i></i>".repeat(Math.min(r.n, 60))}<em>${num(r.n)}</em></span>`).join("");

  /* ---------- greeting ---------- */
  function hello(B) {
    const h = new Date().getHours(), team = /team|arcbest|cfmoto/i.test(S.name), first = team ? S.name.replace(/\bTEAM\b/, "team") : S.name.split(/\s+/)[0];
    $("greet").textContent = `Good ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}${first ? ", " + first : ""}.`;
    if (!B) return;
    const mon = X.add(B.today, -((X.D(B.today).getDay() + 6) % 7)), wk = B.outs.filter((x) => x.d >= mon).length, nx = B.books[0], day = nx ? B.books.filter((b) => b.day === nx.day) : [];
    const i = day.filter((b) => !b.out).length, o = day.filter((b) => b.out), when = nx ? (nx.day === B.today ? "today" : nx.day === X.add(B.today, 1) ? "tomorrow" : X.fd(nx.day, { weekday: "long" })) : "";
    $("brief").textContent = `${num(B.inv.length)} units are on the floor. ${num(wk)} shipped this week, ${num(B.outs.length)} since ${X.fd(B.first)}.` + (nx ? ` ${when === "today" || when === "tomorrow" ? when[0].toUpperCase() + when.slice(1) : when}: ${[i ? `${plural(i, "load")} arriving` : "", o.length ? plural(o.length, "pickup") : ""].filter(Boolean).join(" and ")}.` : "");
  }

  /* ---------- ask ---------- */
  const EX = [["Units", ["How many Z10-4 (4 door) are on hand?", "Give me the history of serial @SN", "What is the oldest unit here?"]],
    ["Orders", ["How many open orders do we show for the Z10-4 (4 door)?", "What are we short?", "Which orders are on hold?"]],
    ["Shipping", ["How many shipped last week?", "What did we ship to @DEALER?", "Which states got the most units?"]],
    ["Planning", ["What is arriving next week?", "How fast does the U10 XL ship?", "How many Z10-4 fit on a truck?"]]];
  function examples(B) {
    const sn = B.outs[0] ? B.outs[0].sn : "", d = [...X.group(B.outs, (x) => x.dealer)].sort((a, b) => b[1].length - a[1].length)[1];
    $("askEx").innerHTML = EX.map(([h, q]) => `<div><h3>${h}</h3>${q.map((x) => x.replace("@SN", sn).replace("@DEALER", d ? d[0] : "")).map((x) => `<button type="button" data-ask="${esc(x)}">${esc(x)}</button>`).join("")}</div>`).join("");
  }
  const cellv = (v) => (v && typeof v === "object" ? (v.ask ? `<button type="button" class="btn link" data-ask="${esc(v.ask)}">${esc(v.ask)}</button>` : v.bay ? `<button type="button" class="btn link" data-bay="${esc(v.bay)}">${esc(v.bay)}</button>` : "") : esc(typeof v === "number" ? num(v) : v ?? ""));
  const plain = (v) => (v && typeof v === "object" ? v.ask || v.bay : v);
  function table(t, all) {
    if (!t) return ""; const n = all ? t.rows.length : t.rows.length <= 10 ? t.rows.length : 8, r = (i) => ((t.num || []).includes(i) ? ' class="r"' : "");
    return `<div class="table-wrap"><table><thead><tr>${t.head.map((h, i) => `<th${r(i)}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.slice(0, n).map((x) => `<tr>${x.map((v, i) => `<td${r(i)}>${cellv(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${n < t.rows.length ? `<button type="button" class="btn small" data-all>Show all ${num(t.rows.length)}</button>` : ""}`;
  }
  const story = (s) => `<ol class="story">${s.map((x) => `<li class="${x.now ? "now" : x.out ? "out" : ""}"><h4>${esc(x.h)}</h4>${x.facts.length ? `<dl>${x.facts.filter((f) => plain(f[1])).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${cellv(v)}</dd></div>`).join("")}</dl>` : ""}</li>`).join("")}</ol>`;
  /* the question line: folds an older answer down to one line, and removes a single answer */
  const top = (a) => `<div class="ask-top"><button type="button" class="asked" data-fold aria-expanded="true"><span>${esc(a.q)}</span><em>${a.none ? "Not understood" : esc(`${a.big} ${a.say}`)}</em></button><button type="button" class="btn link ask-x" data-x aria-label="Remove this answer">Remove</button></div>`;
  const fold = (el, on) => { el.classList.toggle("folded", on); el.querySelector("[data-fold]").setAttribute("aria-expanded", String(!on)); };
  function tidy() { const n = $("askOut").children.length; $("askTools").hidden = !n; $("askCount").textContent = n > 1 ? `Newest answer first. ${plural(n - 1, "earlier question")} below.` : ""; }
  function clearAsk() { if (window.Voice) window.Voice.off(); $("askOut").innerHTML = ""; log.clear(); H.prev = null; H.noted = ""; tidy(); $("askQ").value = ""; $("askQ").focus({ preventScroll: true }); window.scrollTo(0, 0); }
  function card(a, id) {
    if (a.chat) return `<article class="ans" data-id="${id}">${top(a)}<div class="say"><b class="big sm">${esc(a.say)}</b></div></article>`;
    if (a.none) return `<article class="ans" data-id="${id}">${top(a)}<div class="say"><b class="big sm">I didn't catch that one.</b><p>Try naming a model, color, dealer, state, date, serial number or load number. You can also search the inventory list for it.</p></div>
        <div class="ans-act"><button type="button" class="btn small" data-inv="${esc(a.q)}">Search inventory for this</button></div></article>`;
    const bol = a.bol && window.Bols && window.Bols.on(), ph = a.photos && window.DockPhotos && window.DockPhotos.on();
    return `<article class="ans" data-id="${id}">${top(a)}
      <div class="ans-top${a.art ? " has-art" : ""}"><div class="say"><b class="big${String(a.big).length > 6 ? " sm" : ""}">${esc(a.big)}</b><p><strong>${esc(a.say)}</strong></p>${a.more ? `<p>${esc(a.more)}</p>` : ""}${a.stamp && H.B.uploaded ? `<p class="fine">Orders are from the list uploaded ${esc(A.fmtStamp(H.B.uploaded))}.</p>` : ""}</div>${a.art ? `<div class="ans-art">${U.svg(a.art.art, a.art.c)}</div>` : ""}</div>
      ${a.marks && a.marks.length ? `<div class="mk">${a.marks.slice(0, 12).map((r) => `<div><span class="with-ua">${U.mini(r.g, r.c)}<span>${esc(r.name)}, ${esc(X.nice(r.c))}</span></span>${marks([r])}</div>`).join("")}</div>` : ""}
      ${a.story ? story(a.story) : ""}<div class="ans-t">${table(a.table)}</div>
      <div class="ans-act"><button type="button" class="btn small" data-copy>Copy this answer</button>${a.table && a.table.rows.length > 1 ? '<button type="button" class="btn small" data-xl>Export to Excel</button>' : ""}${bol ? `<button type="button" class="btn small" data-bol="${esc(a.bol)}">Signed BOL</button>` : ""}${ph ? `<button type="button" class="btn small" data-ph="${esc(a.photos)}">Dock photos</button>` : ""}${a.go ? `<button type="button" class="btn small" ${a.go.carriers ? "data-cmap" : a.go.map ? "data-map" : a.go.tab ? `data-go="${a.go.tab}"` : `data-inv="${esc(a.go.find)}"`}>${esc(a.go.label)}</button>` : ""}</div>
      <p class="fine read">I read that as: ${a.read.map(esc).join(" · ")}</p>
      ${a.next && a.next.length ? `<div class="follow">${a.next.map((n) => `<button type="button" class="chip" data-follow="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}</article>`;
  }
  const log = new Map();
  async function ask(q, follow) {
    q = String(q || "").trim(); if (!q) { showTab("ask"); return null; }
    const c = window.Voice && window.Voice.chat(q); if (window.Voice) q = window.Voice.strip(q) || q;      // "Hey Logistics, ..." works typed too
    if (S.tab !== "ask") showTab("ask");
    $("askQ").value = "";
    if (!H.B) busy(true, "Looking that up");
    try {
      const B = await data(), a = c ? { chat: true, big: "", say: c.say } : X.ask(q, B, follow || H.prev, !!follow); a.q = q;
      const id = ++H.seq; log.set(id, a); if (a.f) H.prev = a;
      [...$("askOut").children].forEach((x) => fold(x, true));       // only the newest answer stays open
      $("askOut").insertAdjacentHTML("afterbegin", card(a, id)); $("askExWrap").classList.add("small");
      while ($("askOut").children.length > 25) $("askOut").lastElementChild.remove();
      tidy();
      $("askOut").firstElementChild.scrollIntoView({ block: "nearest" }); window.scrollTo(0, 0);
      if (!c) note(a.none ? "miss" : "ask", q);
      return a;
    } catch (e) { fail(e); return null; } finally { busy(false); }
  }
  function xl(name, tabs) {
    if (!A.xlsxReady()) return; const wb = XLSX.utils.book_new();
    tabs.forEach(([t, rows]) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = rows[0].map((_, i) => ({ wch: Math.min(46, Math.max(...rows.map((r) => String(r[i] ?? "").length)) + 2) })); XLSX.utils.book_append_sheet(wb, ws, A.safeTab(t)); });
    XLSX.writeFile(wb, `${cfg.fileBase} ${name} ${A.stamp()}.xlsx`);
  }
  $("askOut").addEventListener("click", (e) => {
    const el = e.target.closest("button"), art = e.target.closest(".ans"); if (!el || !art) return; const a = log.get(+art.dataset.id), d = el.dataset;
    if ("fold" in d) return fold(art, !art.classList.contains("folded"));
    if ("x" in d) { log.delete(+art.dataset.id); art.remove(); if (H.prev === a) H.prev = null; if (!$("askOut").children.length) return clearAsk(); const f = $("askOut").firstElementChild; fold(f, false); return tidy(); }
    if ("cmap" in d) return window.CarrierMap.open(a.go.carriers);
    if ("map" in d) return window.DealerMap.open(a.go.map);
    if (d.ask) return ask(d.ask); if (d.follow) return ask(d.follow, a); if (d.inv != null) return runSearch(d.inv); if (d.go) return showTab(d.go);
    if (d.bay) { M.pick = d.bay; return showTab("baymap"); } if (d.bol) return window.Bols.forRef(d.bol); if (d.ph) return window.DockPhotos.show(d.ph, "Dock photos · " + d.ph);
    if ("all" in d) { el.parentNode.innerHTML = table(a.table, true); return; }
    if ("xl" in d) return xl("Answer", [["Answer", [a.table.head, ...a.table.rows.map((r) => r.map(plain))]]]);
    if ("copy" in d) { const t = `${a.q}\n${a.big} ${a.say} ${a.more || ""}`.trim() + (a.table && a.table.rows.length <= 12 ? "\n" + a.table.rows.map((r) => r.map(plain).filter((x) => x !== "").join(", ")).join("\n") : "") + `\nCFMOTO Inventory, ${new Date().toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("Copied. Paste it into your email.")).catch(() => openModal("Copy this answer", `<textarea rows="8" style="width:100%">${esc(t)}</textarea>`, [{ label: "Close" }])); }
  });
  document.addEventListener("click", (e) => { const b = e.target.closest("#askEx [data-ask],#homeEx [data-ask]"); if (b) ask(b.dataset.ask); });
  $("askClear").onclick = clearAsk;
  $("askForm").onsubmit = (e) => { e.preventDefault(); ask($("askQ").value); };
  /* ---------- models: how fast each one ships ---------- */
  const V = { from: null, to: null, days: "all", color: {}, v: null };
  function range(B) {
    if (V.days === "custom") return [V.from || B.first, V.to || B.today];
    return V.days === "all" ? [B.first, B.today] : [X.add(B.today, 1 - Number(V.days)), B.today];
  }
  function models(B) {
    const [f, t] = range(B), v = V.v = X.velocity(B, f, t); $("vFrom").value = v.from; $("vTo").value = v.to;
    document.querySelectorAll("#vChips [data-r]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.r === String(V.days))));
    $("vSum").innerHTML = `<strong>${num(v.total)}</strong> shipped and <strong>${num(v.received)}</strong> received, ${esc(X.fds(v.from))} to ${esc(X.fds(v.to))}, over ${plural(v.shipDays, "shipping day")}.` + (v.other ? ` ${num(v.other)} shipped under an item number that isn't on CFMOTO's list, so ${v.other === 1 ? "it isn't" : "they aren't"} in a model below.` : "");
    const wk = v.days.length > 45, buckets = [...X.group(v.days, (d) => (wk ? X.add(d, -((X.D(d).getDay() + 6) % 7)) : d))];
    const count = (m, ds) => { const s = new Set(ds); return m.outs.filter((o) => s.has(o.d)).length; };
    const max = Math.max(1, ...v.models.map((m) => Math.max(...buckets.map(([, ds]) => count(m, ds)))));
    $("vCards").innerHTML = v.models.slice().sort((a, b) => b.shipped - a.shipped).map((m) => {
      const c = V.color[m.key] || (m.colors.slice().sort((a, b) => b.shipped - a.shipped)[0] || {}).c || "";
      const cover = m.cover == null ? "No shipments in these dates" : m.cover < 1 ? "Less than a day of stock at this pace" : `${plural(Math.round(m.cover), "shipping day")} of stock at this pace`;
      return `<article class="vm" data-k="${esc(m.key)}"><div class="vm-art">${U.html(m, c, `${m.name}, ${X.nice(c)}`)}<div class="sw" role="group" aria-label="Paint colors">${m.colors.map((k) => `<button type="button" data-c="${esc(k.c)}" aria-pressed="${k.c === c}" style="--p:${U.swatch(k.c)}"><i></i>${esc(X.nice(k.c))}</button>`).join("")}</div></div>
        <div class="vm-b"><h3>${esc(m.name)}</h3><p class="vm-pace"><b>${m.rate.toFixed(1)}</b> shipped per shipping day<span>${esc(cover)}</span></p>
        <div class="vbars" role="img" aria-label="${esc(m.name)}: ${num(m.shipped)} shipped by ${wk ? "week" : "day"}">${buckets.map(([d, ds]) => { const n = count(m, ds); return `<div title="${wk ? "Week of " : ""}${esc(X.fds(d))}: ${plural(n, "unit")} shipped"><i style="height:${n ? Math.max(3, n / max * 100).toFixed(1) : 0}%"></i></div>`; }).join("")}</div><div class="vbars-x"><span>${esc(X.fds(v.from))}</span><span>${esc(X.fds(v.to))}</span></div></div>
        <table class="vt"><thead><tr><th>Color</th><th class="r">Shipped</th><th class="r">Received</th><th class="r">On hand</th><th class="r">On order</th></tr></thead><tbody>${m.colors.map((k) => `<tr class="${k.c === c ? "on" : ""}"><td><i style="--p:${U.swatch(k.c)}"></i>${esc(X.nice(k.c))}</td><td class="r">${num(k.shipped)}</td><td class="r">${num(k.received)}</td><td class="r">${num(k.onHand)}</td><td class="r${k.onOrder > k.onHand ? " short" : ""}">${num(k.onOrder)}</td></tr>`).join("")}</tbody><tfoot><tr><td>Total</td><td class="r">${num(m.shipped)}</td><td class="r">${num(m.received)}</td><td class="r">${num(m.onHand)}</td><td class="r">${num(m.onOrder)}</td></tr></tfoot></table></article>`;
    }).join("");
    $("vFine").textContent = `Shipping days are days when at least one load left. On hand and on order are as of now, whatever dates you pick. Red means more on order than on hand.${v.clipped ? ` Records start ${X.fd(B.first)}.` : ""} Drawings are illustrations, not CFMOTO photos.`;
  }
  const drawModels = async () => { try { models(await data()); } catch (e) { $("vSum").textContent = "Shipping numbers aren't available right now."; fail(e); } };
  $("vChips").onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) { V.days = b.dataset.r; drawModels(); } };
  $("vFrom").onchange = $("vTo").onchange = () => { V.days = "custom"; V.from = $("vFrom").value; V.to = $("vTo").value; if (V.from > V.to) [V.from, V.to] = [V.to, V.from]; drawModels(); };
  $("vCards").onclick = (e) => { const b = e.target.closest("[data-c]"); if (!b) return; V.color[b.closest(".vm").dataset.k] = b.dataset.c; const k = b.closest(".vm").dataset.k, c = b.dataset.c; models(H.B); const n = document.querySelector(`.vm[data-k="${k}"] [data-c="${c}"]`); if (n) n.focus({ preventScroll: true }); };
  $("vXl").onclick = () => { const v = V.v; if (!v) return; const h = ["Model", "Color", "Shipped", "Received", "Per shipping day", "On hand", "On order"], r = [h];
    v.models.forEach((m) => { m.colors.forEach((c) => r.push([m.name, X.nice(c.c), c.shipped, c.received, +c.rate.toFixed(2), c.onHand, c.onOrder])); r.push([m.name, "All colors", m.shipped, m.received, +m.rate.toFixed(2), m.onHand, m.onOrder]); });
    const d = [["Date", ...v.models.map((m) => m.name)], ...v.days.map((x) => [x, ...v.models.map((m) => m.outs.filter((o) => o.d === x).length)])]; xl(`Shipment Velocity ${v.from} to ${v.to}`, [["By model", r], ["By day", d]]); };
  $("mSeg").onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; $("mSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b)); $("mVel").hidden = b.dataset.v !== "vel"; $("mList").hidden = b.dataset.v !== "list"; };

  /* ---------- calendar ---------- */
  const K = { y: 0, m: 0, sel: null };
  function calendar(B) {
    if (!K.sel) { K.sel = B.outs[0] ? B.outs[0].d : B.today; const d = X.D(B.today); K.y = d.getFullYear(); K.m = d.getMonth(); }
    const inD = X.group(B.ins, (x) => x.d), outD = X.group(B.outs, (x) => x.d), bk = X.group(B.books, (b) => b.day), days = new Date(K.y, K.m + 1, 0).getDate(), lead = new Date(K.y, K.m, 1).getDay(), key = (d) => X.iso(new Date(K.y, K.m, d, 12));
    let ti = 0, to = 0, h = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => `<div class="cd">${x}</div>`).join("") + '<div class="cx"></div>'.repeat(lead);
    const max = Math.max(1, ...[...inD.values(), ...outD.values()].map((a) => a.length));
    for (let d = 1; d <= days; d++) {
      const k = key(d), i = (inD.get(k) || []).length, o = (outD.get(k) || []).length, b = bk.get(k) || [], bi = b.filter((x) => !x.out).length, bo = b.length - bi; ti += i; to += o;
      const lab = [i ? `${plural(i, "unit")} in` : "", o ? `${plural(o, "unit")} out` : "", bi ? `${plural(bi, "load")} booked in` : "", bo ? `${plural(bo, "pickup")} booked` : ""].filter(Boolean).join(", ");
      h += lab ? `<button type="button" class="cc2${k === B.today ? " today" : ""}" data-d="${k}" aria-pressed="${k === K.sel}" aria-label="${esc(X.fdw(k))}: ${lab}"><span class="dn">${d}</span>${i ? `<span class="vi" style="--w:${(i / max * 100).toFixed(0)}%"><b>${num(i)}</b> <em>in</em></span>` : ""}${o ? `<span class="vo" style="--w:${(o / max * 100).toFixed(0)}%"><b>${num(o)}</b> <em>out</em></span>` : ""}${bi ? `<span class="bk"><b>${num(bi)}</b> <em>${bi === 1 ? "load" : "loads"} in</em></span>` : ""}${bo ? `<span class="bk o"><b>${num(bo)}</b> <em>${bo === 1 ? "pickup" : "pickups"}</em></span>` : ""}</button>` : `<div class="cc2 off${k === B.today ? " today" : ""}"><span class="dn">${d}</span></div>`;
    }
    $("calGrid").innerHTML = h; $("calMonth").textContent = new Date(K.y, K.m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    $("calSum").innerHTML = `<strong>${num(ti)}</strong> units in, <strong>${num(to)}</strong> units out this month.`;
    const last = B.books.length ? B.books[B.books.length - 1].day : B.today, cur = `${K.y}-${String(K.m + 1).padStart(2, "0")}`;
    $("calPrev").disabled = cur <= B.first.slice(0, 7); $("calNext").disabled = cur >= (last > B.today ? last : B.today).slice(0, 7);
    calDay(B);
  }
  function calDay(B) {
    const k = K.sel, i = B.ins.filter((x) => x.d === k), o = B.outs.filter((x) => x.d === k), b = B.books.filter((x) => x.day === k);
    const loads = (a, out) => [...X.group(a, (x) => X.refBase(x.ref))].sort((p, q) => q[1].length - p[1].length).map(([r, u]) => { const m = [...X.group(u, (x) => x.g + "|" + x.color)].map(([z, c]) => { const [g, col] = z.split("|"); return { g, name: (B.types.get(g) || {}).name || "Not on item list", c: col, n: c.length }; });
      return `<button type="button" class="ld" data-ask="${esc(r)}"><span><strong>${esc(out ? u[0].dealer || "Dealer not recorded" : r)}</strong><small>${esc(out ? [[u[0].city, u[0].state].filter(Boolean).join(", "), "load " + r].filter(Boolean).join(" · ") : m.map((x) => x.name + ", " + X.nice(x.c)).join(" · "))}</small></span><span class="ucs">${U.mix(m.map((x) => ({ ...x, name: `${x.name}, ${X.nice(x.c)}` })))}</span></button>`; }).join("");
    const sec = (t, h) => (h ? `<div><h3>${t}</h3>${h}</div>` : "");
    $("calDay").innerHTML = `<h2>${esc(X.fdw(k))}</h2><div class="cal-two">${sec(`${plural(o.length, "unit")} shipped`, loads(o, true))}${sec(`${plural(i.length, "unit")} received`, loads(i, false))}
      ${sec("Booked at the dock", b.map((x) => `<button type="button" class="ld" data-ask="${esc(X.refBase(x.ref))}"><span><strong>${esc(X.clock(x.time))}, ${x.out ? "pickup" : "arriving"}</strong><small>${esc(x.dealer ? `${x.dealer}, ${x.where}` : x.ref)}</small></span>${x.n ? `<em>${plural(x.n, "unit")}</em>` : ""}</button>`).join(""))}</div>`;
  }
  $("calGrid").onclick = (e) => { const b = e.target.closest("[data-d]"); if (!b) return; K.sel = b.dataset.d; calendar(H.B); const n = document.querySelector(`#calGrid [data-d="${K.sel}"]`); if (n) n.focus({ preventScroll: true }); if (innerWidth <= 1000) $("calDay").scrollIntoView({ block: "start" }); };
  const step = (n) => { const d = new Date(K.y, K.m + n, 1); K.y = d.getFullYear(); K.m = d.getMonth(); calendar(H.B); }; $("calPrev").onclick = () => step(-1); $("calNext").onclick = () => step(1);
  $("calDay").onclick = (e) => { const b = e.target.closest("[data-ask]"); if (b) ask(b.dataset.ask); };

  /* ---------- bay map ---------- */
  const M = { site: null, q: "", pick: null, demo: false };
  const DRAFT = { draft: true, name: "Zero Street", wh: "", doors: 8, rows: ["A", "B", "C", "D", "E", "F"].map((n) => ({ name: n, bays: 12, cap: 4 })) };
  const layout = () => (H.raw && H.raw.layout) || DRAFT;
  const bayName = (r, i) => r.name + String(i).padStart(2, "0");
  function bayMap(B) {
    const L = layout(), whs = [...new Set(B.inv.map((x) => x.wh))], locs = ((S.dash && S.dash.locations) || []), sites = whs.filter((w) => !L.wh || w !== L.wh).map((w) => ({ id: w, name: ((locs.find((l) => l.code === w) || {}).label || w).replace(/\s*\(.*\)$/, "").replace(/^8501 State Hwy 45$/i, "Hwy 45") })).concat({ id: "zero", name: L.name, zero: true });
    if (!M.site || !sites.some((s) => s.id === M.site)) M.site = sites[0].id;
    if (M.pick && !M.demo) { const u = B.inv.find((x) => x.bay === M.pick); if (u) M.site = u.wh === L.wh ? "zero" : u.wh; }
    $("bmSites").innerHTML = sites.map((s) => `<button type="button" class="seg-btn${s.id === M.site ? " active" : ""}" data-s="${esc(s.id)}">${esc(s.name)}</button>`).join("");
    const zero = M.site === "zero"; let units = B.inv.filter((x) => (zero ? L.wh && x.wh === L.wh : x.wh === M.site)); const live = units.length > 0;
    $("bmDemo").hidden = !zero || live; $("bmEdit").hidden = !zero || !isLwh(); if (!zero || live) M.demo = false; $("bmDemo").textContent = M.demo ? "Show it empty" : "Fill it with today's units as an example";
    if (M.demo) { const s = B.inv.slice().sort((a, b) => (a.g + a.color < b.g + b.color ? -1 : 1)); units = []; let i = 0; L.rows.forEach((r) => { for (let n = 1; n <= r.bays; n++) { const g = s[i] && s[i].g + s[i].color; for (let c = 0; c < r.cap && s[i] && s[i].g + s[i].color === g; c++) units.push({ ...s[i++], bay: bayName(r, n) }); } }); }
    const q = M.q.trim().toLowerCase(), hit = (x) => !q || q.split(/\s+/).every((w) => [(B.types.get(x.g) || {}).name, x.color, x.sn, x.item, x.bay, x.ca ? "california" : ""].join(" ").toLowerCase().includes(w));
    const by = X.group(units, (x) => x.bay), n = units.filter(hit).length;
    const cell = (b, cap) => { const u = (by.get(b) || []).slice().sort((x, y) => (x.color < y.color ? -1 : 1)), h = u.filter(hit).length; return `<button type="button" class="bay${u.length ? "" : " empty"}${q && !h ? " dim" : ""}" data-b="${esc(b)}" aria-pressed="${b === M.pick}" aria-label="Bay ${esc(b)}, ${plural(u.length, "unit")}"><span>${esc(b)}</span><span class="tk2">${u.map((x) => `<i class="${hit(x) ? "" : "no"}" style="--p:${U.swatch(x.color)}"></i>`).join("")}${cap ? "<i class='free'></i>".repeat(Math.max(0, cap - u.length)) : ""}</span></button>`; };
    let html;
    if (zero) { const known = new Set(L.rows.flatMap((r) => Array.from({ length: r.bays }, (_, i) => bayName(r, i + 1)))), extra = [...by.keys()].filter((b) => !known.has(b));
      html = L.rows.map((r) => `<div class="aisle"><b>${esc(r.name)}</b><div style="--n:${r.bays}">${Array.from({ length: r.bays }, (_, i) => cell(bayName(r, i + 1), r.cap)).join("")}</div></div>`).join("") + (extra.length ? `<h3>Not on the layout yet</h3><div class="open-bays">${extra.map((b) => cell(b)).join("")}</div>` : "") + `<div class="doors" aria-hidden="true">${Array.from({ length: L.doors }, (_, i) => `<span>Door ${i + 1}</span>`).join("")}</div>`;
    } else html = `<div class="open-bays">${[...by.keys()].sort().map((b) => cell(b)).join("")}</div>`;
    $("bmMap").innerHTML = html;
    const cap = zero ? L.rows.reduce((a, r) => a + r.bays * r.cap, 0) : 0;
    $("bmSay").innerHTML = (M.demo ? `<strong class="ex">Example only.</strong> These are today's ${num(units.length)} units from Hwy 45, placed to show how ${esc(L.name)} will look. ` : zero && !live ? `${L.draft ? "This is a draft layout, not a measured floor plan. " : ""}Units appear here as they are put away in the warehouse system. ` : "") +
      (q ? `<strong>${plural(n, "unit")}</strong> match "${esc(M.q)}".` : `<strong>${plural(units.length, "unit")}</strong> in ${plural(by.size, "bay")}${cap ? `, with room for ${num(cap)}` : ""}. Select a bay to see what's in it.`);
    const pu = M.pick ? by.get(M.pick) || [] : null;
    $("bmBay").innerHTML = pu ? `<h2>Bay ${esc(M.pick)}</h2><p class="info">${plural(pu.length, "unit")}${M.demo ? ", example" : ""}</p><div class="bm-mix">${[...X.group(pu, (x) => x.g + "|" + x.color)].sort((a, b) => b[1].length - a[1].length).map(([k, a]) => { const [g, c] = k.split("|"); return `<div>${U.mini(g, c)}<span><strong>${num(a.length)}</strong> ${esc((B.types.get(g) || {}).name || "Not on item list")}<small>${esc(X.nice(c))}</small></span></div>`; }).join("")}</div>${pu.length ? table({ head: ["Serial number", "Model", "Color", "Arrived"], num: [], rows: pu.map((x) => [{ ask: x.sn }, (B.types.get(x.g) || {}).name || x.item, X.nice(x.color), X.fds(x.rec)]) }, true) : ""}` : "";
    const cols = [...new Set(units.map((x) => x.color))]; $("bmKey").innerHTML = cols.map((c) => `<span><i style="background:${U.swatch(c)}"></i>${esc(X.nice(c))}</span>`).join("") + (zero ? '<span><i class="free"></i>Open spot</span>' : "");
  }
  $("bmSites").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) { M.site = b.dataset.s; M.pick = null; bayMap(H.B); } };
  $("bmMap").onclick = (e) => { const b = e.target.closest("[data-b]"); if (!b) return; M.pick = M.pick === b.dataset.b ? null : b.dataset.b; const demo = M.demo, site = M.site; bayMap(H.B); M.demo = demo; M.site = site; if (M.pick && innerWidth <= 1000) $("bmBay").scrollIntoView({ block: "center" }); };
  $("bmQ").oninput = () => { M.q = $("bmQ").value; bayMap(H.B); };
  $("bmBay").onclick = (e) => { const b = e.target.closest("[data-ask]"); if (b) ask(b.dataset.ask); };
  $("bmDemo").onclick = () => { M.demo = !M.demo; M.pick = null; bayMap(H.B); };
  $("bmEdit").onclick = () => {
    const L = layout(), row = (r) => `<div class="lay-row"><label>Aisle or area<input data-f="name" maxlength="8" value="${esc(r.name)}"></label><label>Bays<input data-f="bays" type="number" min="1" max="99" value="${r.bays}"></label><label>Units per bay<input data-f="cap" type="number" min="1" max="99" value="${r.cap}"></label><button type="button" class="btn small" data-rm>Remove</button></div>`;
    openModal("Zero Street bay layout", `<p>List each aisle in order. Aisle A with 12 bays makes bays A01 to A12. Use the same bay names the warehouse system will use, so units land in the right spot.</p><div id="layRows">${L.rows.map(row).join("")}</div><button type="button" class="btn small" id="layAdd">Add an aisle</button>
      <div class="lay-row two"><label>Dock doors<input id="layDoors" type="number" min="0" max="60" value="${L.doors}"></label><label>Warehouse code in BirdsEye<input id="layWh" maxlength="12" value="${esc(L.wh)}" placeholder="WHSE.."></label></div><p class="form-err" id="layErr"></p>`,
      [{ label: "Cancel" }, { label: "Save layout", cls: "primary", onClick: async () => {
        const rows = [...document.querySelectorAll("#layRows .lay-row")].map((r) => { const g = (k) => r.querySelector(`[data-f=${k}]`).value.trim(); return { name: g("name").toUpperCase(), bays: +g("bays"), cap: +g("cap") }; });
        if (!rows.length || rows.some((r) => !/^[A-Z0-9-]{1,8}$/.test(r.name) || !(r.bays > 0 && r.bays < 100) || !(r.cap > 0 && r.cap < 100))) { $("layErr").textContent = "Give each aisle a short name, 1 to 99 bays, and 1 to 99 units per bay."; return; }
        if (new Set(rows.map((r) => r.name)).size < rows.length) { $("layErr").textContent = "Two aisles have the same name."; return; }
        const lay = { name: "Zero Street", wh: $("layWh").value.trim().toUpperCase(), doors: Math.max(0, Math.min(60, +$("layDoors").value || 0)), rows };
        try { await call("layout_save", { layout: lay }); H.raw.layout = lay; closeModal(); bayMap(H.B); toast("Layout saved for everyone"); } catch (e) { fail(e); } } }]);
    $("layAdd").onclick = () => $("layRows").insertAdjacentHTML("beforeend", row({ name: "", bays: 12, cap: 4 }));
    $("layRows").onclick = (e) => { const b = e.target.closest("[data-rm]"); if (b) b.parentNode.remove(); };
  };

  /* ---------- load builder (Warehouse Tools): mixed loads of CFMOTO crates on a 53 ft van ---------- */
  const LB = {};
  function loadBuilder(B) {
    const T = [...B.types.values()].map((t) => ({ ...t, m: [...B.master.values()].find((i) => i.model_group === t.group) })).filter((t) => t.m);
    if (!$("lbRows").children.length) $("lbRows").innerHTML = T.map((t) => `<div class="lb-row"><span class="lb-art">${U.html(t, B.item(t.m.item_number).c)}</span><span><strong>${esc(t.name)}</strong><small>${(+t.m.length_in).toFixed(1)} x ${(+t.m.width_in).toFixed(1)} x ${(+t.m.height_in).toFixed(1)} in, ${num(Math.round(t.m.weight_lb))} lb, ${num(Math.round(t.m.length_in * t.m.width_in * t.m.height_in / 1728))} cu ft</small></span><span class="qty"><button type="button" data-lb="${t.key}" data-n="-1" aria-label="One less ${esc(t.name)}">-</button><input data-lbq="${t.key}" inputmode="numeric" value="0" aria-label="${esc(t.name)} quantity"><button type="button" data-lb="${t.key}" data-n="1" aria-label="One more ${esc(t.name)}">+</button></span></div>`).join("");
    const list = T.flatMap((t) => Array.from({ length: Math.min(200, LB[t.key] || 0) }, () => t)).sort((a, b) => b.m.length_in - a.m.length_in), tr = [];
    list.forEach((t) => { const L = +t.m.length_in; let x = tr.find((y) => y.used + L <= X.TRAILER); if (!x) { x = { used: 0, list: [] }; tr.push(x); } x.used += L; x.list.push(t); });
    const lb = X.sum(list, (t) => t.m.weight_lb), cu = X.sum(list, (t) => t.m.length_in * t.m.width_in * t.m.height_in / 1728);
    $("lbOut").innerHTML = list.length ? `<div class="lb-tot"><div><b>${num(tr.length)}</b>${tr.length === 1 ? "trailer" : "trailers"}</div><div><b>${num(list.length)}</b>units</div><div><b>${num(Math.round(lb))}</b>pounds</div><div><b>${num(Math.round(cu))}</b>cubic feet</div></div>` + tr.slice(0, 12).map((x, i) => `<div class="lb-tr"><p>Trailer ${i + 1}: ${plural(x.list.length, "unit")}, ${num(Math.round(x.used / 12))} of ${num(Math.floor(X.TRAILER / 12))} feet used, ${num(Math.round(X.sum(x.list, (t) => t.m.weight_lb)))} lb</p><div class="deck">${x.list.map((t) => `<span style="width:${(t.m.length_in / X.TRAILER * 100).toFixed(2)}%">${U.html(t, B.item(t.m.item_number).c)}</span>`).join("")}</div></div>`).join("") + (tr.length > 12 ? `<p class="hint">Showing the first 12 trailers.</p>` : "") : '<p class="hint">Add units to see the trailers fill up.</p>';
  }
  $("lbRows").addEventListener("click", (e) => { const b = e.target.closest("[data-lb]"); if (!b) return; const k = b.dataset.lb; LB[k] = Math.max(0, Math.min(200, (LB[k] || 0) + Number(b.dataset.n))); $("lbRows").querySelector(`[data-lbq="${k}"]`).value = LB[k]; loadBuilder(H.B); });
  $("lbRows").addEventListener("input", (e) => { const k = e.target.dataset.lbq; if (k) { LB[k] = Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0)); loadBuilder(H.B); } });
  window.LWHToolClear = window.LWHToolClear || {}; window.LWHToolClear.loadbuilder = () => { Object.keys(LB).forEach((k) => (LB[k] = 0)); $("lbRows").innerHTML = ""; loadBuilder(H.B); };

  /* ---------- wiring ---------- */
  const DRAW = { locations: (B) => window.LocationMap.show(B), carriers: (B) => window.CarrierMap.show(B), dealers: (B) => window.DealerMap.show(B), ask: examples, items: models, calendar, baymap: bayMap, tools: loadBuilder };
  async function show(name) {
    if (name === "ask" && innerWidth > 1000) setTimeout(() => $("askQ").focus({ preventScroll: true }), 30);
    if (!DRAW[name]) return; const slow = !H.B; if (slow) busy(true, "Loading");
    try { const B = await data(); if (S.tab === name) DRAW[name](B); } catch (e) { fail(e); } finally { if (slow) busy(false); }
  }
  async function home() { hello(H.B); try { const B = await data(); hello(B); if (window.MotoLook) window.MotoLook.units(B); } catch { $("brief").textContent = ""; } }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-tab-go]"); if (b) showTab(b.dataset.tabGo); });
  window.Hub = { xl, ask, show, home, call, data, reset: () => { Object.assign(H, { B: null, raw: null, at: 0, prev: null }); $("askOut").innerHTML = ""; log.clear(); tidy(); } };
})();
