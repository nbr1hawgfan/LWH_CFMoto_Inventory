/* CFMOTO Inventory for phones. Screens only: the counting, the Ask answers, the drawings, the voice and the training form are
   the shared files in the folder above, and the data is the same live data, so both versions always agree. */
(function () {
  "use strict";
  const C = window.APP_CONFIG, X = window.Brain, U = window.UnitArt, KEY = "custapp_" + C.customer, $ = (i) => document.getElementById(i);
  const S = { token: null, name: "", role: "customer", features: {} }, STALE = 5 * 60000, LATE = 10, ROOT = new URL("../", location.href).href;
  let src = null, whs = [], at1 = {}, W = ""; try { W = localStorage.getItem("cfmotoM_wh") || ""; } catch { /* fine */ }
  let B = null, dash = null, uploaded = null, at = 0, loading = null, bolOn = false;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n = X.nf, pl = X.pl, up = X.up, where = (x) => [x.city, x.state].filter(Boolean).join(", "), press = (on) => `aria-pressed="${!!on}"`, sum = X.sum;
  const T = (g) => B.types.get(g), nm = (g) => (T(g) || {}).name || "Not on item list", sh = (g) => (T(g) || {}).short || "Not on item list", sw = (c) => `<i class="sw" style="--p:${U.swatch(c)}"></i>`, art = (g, c, l) => (T(g) ? U.html(T(g), c, l || `${sh(g)}, ${X.nice(c)}`) : "");
  const isLwh = () => S.role === "lwh" || S.role === "admin";
  let tt = 0; const toast = (m) => { $("toast").textContent = m; $("toast").hidden = false; clearTimeout(tt); tt = setTimeout(() => ($("toast").hidden = true), 4000); };
  const fail = (e) => { if (e && e.message !== "SESSION_EXPIRED") toast(e.message); };
  const store = { get() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } }, clear() { try { localStorage.removeItem(KEY); } catch { /* fine */ } } };

  /* ---------- server ---------- */
  const NOSIG = "Can't reach the server. Check your connection and try again.", lost = () => Object.assign(new Error(NOSIG), { lost: true });
  async function post(url, action, body) {
    let r, d; const used = S.token, ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
    try { r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, token: used, ...body }), signal: ac.signal }); } catch { clearTimeout(t); throw lost(); }
    try { d = await r.json(); } catch { if (r.ok) throw lost(); d = {}; } finally { clearTimeout(t); }
    if (r.status === 401 && d.error === "SESSION_EXPIRED") { if (used === S.token) signOut(true); throw new Error("SESSION_EXPIRED"); }
    if (!r.ok) throw new Error(d.error || "Something went wrong. Please try again."); return d;
  }
  const api = (a, b) => post(C.api, a, b), hub = (a, b) => post(C.hubApi, a, b), bol = (a, b) => post(C.bolApi, a, b), mob = (a, b) => post(C.hubApi.replace("cfmoto-hub", "cfmoto-mobile"), a, b);

  /* ---------- sign in and out ---------- */
  $("loginF").onsubmit = async (e) => {
    e.preventDefault(); const pin = $("pin").value.trim(); $("loginM").textContent = ""; if (!/^\d{6,8}$/.test(pin)) { $("loginM").textContent = "Your PIN is 6 digits."; return; }
    $("loginB").disabled = true; $("loginB").textContent = "Signing in";
    try { const r = await api("login", { customer: C.customer, pin }), keep = { token: r.token, name: r.name, role: r.role || "customer", features: r.features || {}, config: r.config || {}, keep: $("keep").checked, kept: 0 }; Object.assign(S, keep); store.set(keep); $("pin").value = ""; $("pin").blur(); await open(); }
    catch (x) { $("loginM").textContent = x.message === "SESSION_EXPIRED" ? "Sign in again to continue." : x.message; } finally { $("loginB").disabled = false; $("loginB").textContent = "Sign in"; }
  };
  $("keep").checked = matchMedia("(pointer:coarse)").matches;
  /* "Keep me signed in": the server moves this sign-in's end to 30 days out, once a day while the app is used */
  function stay() { if (!S.keep || Date.now() - (S.kept || 0) < 12 * 3600000) return; const token = S.token; mob("stay").then(() => { if (S.token !== token) return; S.kept = Date.now(); store.set({ ...S }); }).catch(() => {}); }
  /* the last good copy of the data, for opening with no signal. Gone at sign-out, and not shown once it is a week old */
  const copy = {
    run(mode, f) { return new Promise((res, rej) => { const o = indexedDB.open("cfmoto-m", 1); o.onupgradeneeded = () => o.result.createObjectStore("k"); o.onerror = () => rej(o.error); o.onsuccess = () => { const db = o.result, t = db.transaction("k", mode), q = f(t.objectStore("k")); t.oncomplete = () => { db.close(); res(q.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; }; }); },
    get: () => copy.run("readonly", (s) => s.get("data")).then((v) => (v && Date.now() - v.saved < 7 * 86400000 ? v : null)).catch(() => null),
    put: (v) => copy.run("readwrite", (s) => s.put(v, "data")).catch(() => {}), clear: () => copy.run("readwrite", (s) => s.clear()).catch(() => {}) };
  function signOut(expired) {
    if (S.token && !expired) api("logout").catch(() => {});
    S.token = null; S.keep = false; S.kept = 0; store.clear(); copy.clear(); net(""); bolOn = false; B = null; at = 0; clearAsk(); st = null; tab = ""; if (stack.length) shut(); if (window.Voice) window.Voice.off();
    $("app").hidden = true; $("login").hidden = false; $("loginM").textContent = expired ? "Your session ended. Sign in again to continue." : "";
  }
  $("logoutBtn").onclick = () => signOut(false);
  async function open() {
    $("login").hidden = true; $("app").hidden = false; $("busy").hidden = false;
    try {
      const token = S.token, c = await copy.get(); if (S.token !== token) return;
      if (c) { let ok = true; try { use(c); } catch { ok = false; B = null; dash = null; } if (ok) { bolOn = !!c.bolOn; show("units"); net("try"); $("busy").hidden = true; await refresh(); return; } }
      await load(); show("units");
    }
    catch (e) { if (S.token) { $("scr").querySelectorAll("[data-s]").forEach((s) => (s.hidden = true)); sheet("Can't load inventory", `<p class="said">${esc(e.message)}</p><button type="button" class="go" data-go="retry">Try again</button>`); } }
    finally { $("busy").hidden = true; }
  }

  /* ---------- data: one copy, refreshed when it is 5 minutes old and the app is on screen ---------- */
  function load() {
    if (loading) return loading; const token = S.token;
    loading = (async () => {
      const [raw, d, o] = await Promise.all([hub("data"), api("dashboard"), S.features.open_orders === false ? null : api("orders")]);
      if (S.token !== token) throw new Error("SESSION_EXPIRED");
      const v = { raw, o, dash: { as_of: d.as_of, item_master: d.item_master || [], locations: d.locations || [] }, saved: Date.now(), bolOn }; use(v); at = Date.now(); net(""); clock(); stay();
      const keep = () => { if (S.token === token) return copy.put({ ...v, bolOn }).then(() => { if (S.token !== token) copy.clear(); }); }; keep();
      bol("status").then((r) => { if (S.token === token && bolOn !== !!r.on) { bolOn = !!r.on; keep(); } }).catch(() => {});
    })().finally(() => (loading = null)); return loading;
  }
  function use(v) { dash = v.dash; src = v; B = build(); at1 = {}; uploaded = B.uploaded; whs = v.raw.whs || []; if (whs.length < 2 || !whs.some((w) => w.code === W)) W = ""; crunch(); clock(); picker(); }
  /* ---------- warehouses ----------
     Every unit, saved in / out event and dock booking knows its building. Open orders don't: an order can ship from either, so orders always count both. */
  const MAIN = "WHSE30", evWh = (id) => (src.raw.ev_wh || {})[id] || MAIN, wName = (c) => (whs.find((w) => w.code === c) || {}).short || c, multi = () => whs.length > 1, inW = (x) => !W || x.wh === W;
  function build(w) {
    const r = src.raw, b = X.build(w ? { ...r, inv: r.inv.filter((x) => x[11] === w), tx: r.tx.filter((x) => evWh(x[2]) === w), bookings: (r.bookings || []).filter((x) => (x.wh || MAIN) === w) } : r, src.o, dash.item_master, C.typeNames, C.dealerCities); b.who = isLwh();
    b.outs.forEach((x) => (x.wh = evWh(x.id))); b.ins.forEach((x) => (x.wh = evWh(x.id))); b.books.forEach((x) => (x.wh = x.wh || MAIN)); return b;
  }
  const only = (w) => at1[w] || (at1[w] = build(w));
  function picker() { const on = multi() && ["units", "loads"].includes(tab); $("whs").hidden = !on; if (on) $("whs").innerHTML = [{ code: "", short: "Both" }, ...whs].map((w) => `<button type="button" data-wh="${esc(w.code)}" ${press(w.code === W)}>${esc(whs.length > 2 && !w.code ? "All" : w.short)}</button>`).join(""); }
  function setW(w) { W = w; try { localStorage.setItem("cfmotoM_wh", w); } catch { /* fine */ } crunch(); picker(); draw_(); }
  /* "how many U10 at Zero Street": answers from that building alone */
  const PLACE = { WHSE30: "(?:8501(?:\\s+(?:state\\s+)?(?:hwy|highway)\\s*45)?|(?:state\\s+)?(?:hwy|highway)\\.?\\s*(?:45|forty[- ]five))", LWHZE: "(?:4811(?:\\s*(?:s\\.?|south))?(?:\\s*zero)?(?:\\s*st(?:reet)?\\b\\.?)?|zero\\s+st(?:reet)?\\b\\.?|(?<=\\b(?:at|in|from|to)\\s)(?:the\\s+)?zero\\b(?!\\s*(?:inv|unit|stock|on)))" };
  function place(q) { if (multi()) for (const w of whs) { const re = PLACE[w.code] && new RegExp(`\\s*(?:\\b(?:at|in|from|to|on)\\s+(?:the\\s+)?)?${PLACE[w.code]}(?:\\s+(?:building|warehouse|location))?`, "i"); if (re && re.test(q)) return { w: w.code, q: q.replace(re, " ").replace(/\s+/g, " ").replace(/\s+([?.!,])/g, "$1").trim() }; } return null; }
  function net(k) {
    $("net").hidden = !k; $("netB").hidden = k === "try"; if (!k) return; const t = new Date(dash && dash.as_of); let w = "";
    if (!isNaN(t)) w = `${X.iso(t) === X.iso(new Date()) ? "" : X.fds(X.iso(t)) + ", "}${t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    $("net").firstChild.textContent = `${k === "try" ? "Updating." : k === "off" ? "No signal." : "Can't update right now."} Numbers are from ${w || "your last visit"}.`;
  }
  async function refresh(tell) { if (!S.token || !B && !tell) return; try { await load(); if (tab) draw_(); if (tell) toast("Up to date"); } catch (e) { if (!S.token) return; clock(); if (B) net(e.lost ? "off" : "err"); if (tell) fail(e); } }
  function clock() {
    const t = dash && dash.as_of ? new Date(dash.as_of) : null; if (!t || isNaN(t)) return; const min = Math.floor((Date.now() - t) / 60000), late = isLwh() && min >= LATE && Date.now() - at < 60000;
    $("sync").innerHTML = late ? "Sync is late" : `<span>Synced </span>${esc(min < 720 ? t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : X.fds(X.iso(t)))}`; $("sync").classList.toggle("late", late);
  }
  const due = () => { clock(); if (S.token && B && document.visibilityState === "visible" && Date.now() - at > STALE) refresh(); };
  setInterval(due, 30000); document.addEventListener("visibilitychange", due); $("sync").onclick = $("netB").onclick = () => refresh(true); window.addEventListener("online", () => { if (!$("net").hidden) refresh(); });

  /* ---------- counts ----------
     items: one entry per item number, because California units and 49-state units can't cover each other's orders (Ask counts them the same way) */
  let models = [], items = [], deals = [], mk = null, here = []; const col = {};
  function crunch() {
    here = B.inv.filter(inW); const outW = B.outs.filter(inW), ih = X.group(B.inv, (x) => up(x.item)), io = X.group(B.open, (l) => up(l.item_number)), ids = new Set([...B.master.keys(), ...ih.keys(), ...io.keys()]);
    items = [...ids].map((i) => { const k = B.item(i), h = ih.get(i) || [], o = io.get(i) || []; return { i, g: k.g, ca: k.ca, c: k.c || (h[0] || o[0] || {}).color || "", onHand: h.length, onOrder: sum(o, (l) => l.n) }; });
    const seen = [...B.inv, ...B.outs, ...items.map((x) => ({ g: x.g, color: x.c }))], colors = X.group(seen, (x) => x.g), hand = X.group(here, (x) => x.g + "|" + x.color), every = X.group(B.inv, (x) => x.g + "|" + x.color), gone = X.group(outW, (x) => x.g + "|" + x.color);
    models = [...B.types.values()].filter((t) => colors.has(t.group)).map((t) => {
      const cs = [...new Set(colors.get(t.group).map((x) => x.color))].filter(Boolean).map((c) => { const its = items.filter((x) => x.g === t.group && x.c === c), k = t.group + "|" + c;
        return { c, onHand: (hand.get(k) || []).length, all: (every.get(k) || []).length, shipped: (gone.get(k) || []).length, onOrder: sum(its, (x) => x.onOrder), free: sum(its, (x) => Math.max(0, x.onHand - x.onOrder)), lack: sum(its, (x) => Math.max(0, x.onOrder - x.onHand)) }; }).sort((a, b) => b.onHand - a.onHand || b.onOrder - a.onOrder);
      return { ...t, colors: cs, onHand: here.filter((x) => x.g === t.group).length, spec: [...B.master.values()].find((m) => m.model_group === t.group) }; }).filter((m) => m.colors.length);
    if (!models.some((m) => m.key === mk)) mk = (models.slice().sort((a, b) => b.onHand - a.onHand)[0] || {}).key; models.forEach((m) => { if (!m.colors.some((c) => c.c === col[m.key])) col[m.key] = m.colors[0].c; });
    const D = new Map(), put = (x, k) => { const key = X.plainName(x.dealer) + "|" + up(x.city); let d = D.get(key); if (!d) D.set(key, (d = { key, name: x.dealer || "Dealer not recorded", city: x.city, state: up(x.state), outs: [], open: [] })); d[k].push(x); };
    B.outs.forEach((o) => put(o, "outs")); B.open.forEach((o) => put(o, "open"));
    deals = [...D.values()].map((d) => ({ ...d, n: d.outs.length, w: sum(d.open, (o) => o.n) })).sort((a, b) => b.n - a.n || b.w - a.w);
  }
  const mi = () => Math.max(0, models.findIndex((m) => m.key === mk)), iName = (x) => (T(x.g) ? `${sh(x.g)} in ${X.nice(x.c)}` : `Item ${x.i}`) + (x.ca ? ", California" : "");

  /* ---------- shared rows and answers ---------- */
  const row = (a, b, v, d, x = "") => `<${d ? `button type="button" ${d}` : "div"} class="row">${x}<span><strong>${esc(a)}</strong>${b ? `<small>${esc(b)}</small>` : ""}</span>${v !== "" && v != null ? `<b>${v}</b>` : ""}</${d ? "button" : "div"}>`;
  const dq = (q) => `data-q="${esc(q)}"`, kept = []; let kn = 0;
  function long(list, f, size = 60) { const m = list.length - size; if (m <= 0) return list.map(f).join(""); kept[kn % 40] = { rest: list.slice(size), f, k: kn }; return list.slice(0, size).map(f).join("") + `<button type="button" class="go ln" style="margin-top:12px" data-rest="${kn++}">Show ${n(Math.min(m, 60))} more of ${n(m)}</button>`; }
  const txt = (v) => (v && typeof v === "object" ? v.ask || v.bay : typeof v === "number" ? n(v) : v ?? ""), link = (v) => (v && typeof v === "object" ? (v.ask ? dq(v.ask) : `data-bay="${esc(v.bay)}"`) : "");
  function lines(t) {      // a wide table becomes one tappable row per line
    if (!t) return ""; const best = ["Still needed", "Units", "Days here", "On order", "Shipped"].map((h) => t.head.indexOf(h)).find((i) => i > 0) ?? (t.num || [])[0] ?? -1, two = t.head[1] === "Color";
    return long(t.rows, (r) => { const q = r.map(link).find(Boolean), sub = r.map((v, i) => (!i || (two && i === 1) || i === best || txt(v) === "" ? "" : /^(Model|Color|)$/.test(t.head[i]) ? txt(v) : `${t.head[i]} ${txt(v)}`)).filter(Boolean).join(", ");
      return row(two ? `${txt(r[0])}, ${txt(r[1])}` : txt(r[0]), sub, best > 0 && txt(r[best]) !== "" ? `${esc(txt(r[best]))}<small>${esc(t.head[best].toLowerCase())}</small>` : "", q); }, 6);
  }
  const TO = { orders: ["Open orders", "orders"], calendar: ["Open loads", "loads"], items: ["Open units", "units"], tools: ["Plan a load", "builder"], baymap: ["See every bay", "bays"] };
  function answer(a, q) {
    if (a.chat) return `<article class="ans"><p class="q">${esc(q)}</p><b class="big w">${esc(a.say)}</b></article>`;
    if (a.none) return `<article class="ans">${q ? `<p class="q">${esc(q)}</p>` : ""}<b class="big w">I didn't catch that one.</b><p>Try a model, color, dealer, state, date, serial or load number.</p></article>`;
    const marks = (a.marks || []).slice(0, 8), top = Math.max(1, ...marks.map((k) => k.n)), g = a.go || {}, to = TO[g.tab], acts = [
      a.photos && S.features.dock_photos ? `<button type="button" class="go ln" data-photos="${esc(a.photos)}">Dock photos</button>` : "", a.bol && bolOn ? `<button type="button" class="go ln" data-bol="${esc(a.bol)}">Signed BOL</button>` : "",
      g.find ? `<button type="button" class="go ln" data-find="${esc(g.find)}">See these units</button>` : "", to ? `<button type="button" class="go ln" data-go="${to[1]}">${to[0]}</button>` : "", shareB(() => shareAnswer(a, q), "Share")].join("");
    return `<article class="ans">${q ? `<p class="q">${esc(q)}</p>` : ""}${a.art ? `<div class="art">${U.svg(a.art.art, a.art.c, {})}</div>` : ""}<b class="big${String(a.big).length > 5 ? " w" : ""}">${esc(a.big)}</b><p class="say">${esc(a.say)}</p>${a.more ? `<p>${esc(a.more)}</p>` : ""}${a.sn && multi() ? homeOf(a.sn) : ""}
      ${marks.length > 1 ? `<div class="mk">${marks.map((k) => `<div style="--w:${Math.max(4, k.n / top * 100).toFixed(0)}%"><span>${esc(k.name)}, ${esc(X.nice(k.c))}</span><b>${n(k.n)}</b><div class="bar"><i style="--p:${U.swatch(k.c)};--n:1"></i></div></div>`).join("")}</div>` : ""}
      ${a.story ? `<ol class="story">${a.story.map((s) => `<li><h3>${esc(s.h)}</h3>${s.facts.filter((f) => txt(f[1])).map(([k, v]) => `<p><span>${esc(k)}</span>${link(v) ? `<button type="button" class="lk" ${link(v)}>${esc(txt(v))}</button>` : `<b>${esc(k === "Control #" ? v : txt(v))}</b>`}</p>`).join("")}</li>`).join("")}</ol>` : ""}
      ${acts ? `<div class="acts">${acts}</div>` : ""}<div>${lines(a.table)}</div>${a.read && q ? `<p class="fine">I read that as: ${a.read.map(esc).join(", ")}${a.stamp && uploaded ? `. Orders uploaded ${esc(stamp(uploaded))}` : ""}</p>` : ""}
      ${q && a.next && a.next.length ? `<div class="chips">${a.next.map((x) => `<button type="button" data-ask="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}</article>`;
  }
  const homeOf = (s) => { const u = B.inv.find((x) => x.sn === s); return u ? `<p><strong>At ${esc((whs.find((w) => w.code === u.wh) || {}).name || u.wh)}</strong></p>` : ""; };
  const stamp = (v) => new Date(v).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const lookup = (q) => sheet(q.replace(/^(801|CFM)/, "Load $1"), answer(X.ask(q, B, null, false), ""));

  /* ---------- share ----------
     Plain words for a text or email, with the signed BOL and dock photos if wanted. Written for people outside the building, so bays,
     control numbers and our company name stay out. The person sees and can edit the message before it goes anywhere. */
  const shares = []; let sn = 0;
  const shareB = (f, label, cls = "go ln") => { shares[sn % 60] = { f, k: sn }; return `<button type="button" class="${cls}" data-share="${sn++}">${label}</button>`; };
  const mixT = (a, f = () => 1) => [...X.group(a, (x) => `${sh(x.g)} in ${X.nice(x.color)}`)].map(([k, z]) => `${n(sum(z, f))} ${k}`).join("\n"), snT = (a) => { const s = a.map((x) => x.sn).filter(Boolean).sort(); return s.length ? `Serial ${s.length === 1 ? "number" : "numbers"}:\n${s.join("\n")}` : ""; }, para = (...p) => p.filter(Boolean).join("\n\n"), row_ = (...p) => p.filter(Boolean).join("\n"), car = (s) => (s ? "Carrier: " + X.tc(s) : "");
  function shareAnswer(a, q) {
    if (a.sn) { const x = B.outs.find((o) => o.sn === a.sn), h = B.inv.find((i) => i.sn === a.sn), u = x || h; if (u) return { t: `CFMOTO unit ${a.sn}`, x: para(row_(`CFMOTO unit ${a.sn}`, `${nm(u.g)} in ${X.nice(u.color)}`), h ? `On hand. Arrived ${X.fdw(h.rec)}.` : row_(`Shipped ${X.fdw(x.d)}${x.dealer ? ` to ${[x.dealer, where(x)].filter(Boolean).join(", ")}` : ""}.`, `Load ${X.refBase(x.ref)}`, x.order ? `Customer order ${x.order}` : "", car(x.car))), bol: a.bol, photos: a.photos }; }
    const ref = !a.sn && a.photos ? up(X.refBase(a.photos)) : "", o = ref ? B.outs.filter((x) => up(X.refBase(x.ref)) === ref) : [], i = ref && !o.length ? B.ins.filter((x) => up(X.refBase(x.ref)) === ref) : [];
    if (o.length) return { t: `CFMOTO load ${ref}`, x: para(row_(`CFMOTO load ${ref}`, `Shipped ${X.fdw(o[0].d)}${o[0].dealer ? ` to ${[o[0].dealer, where(o[0])].filter(Boolean).join(", ")}` : ""}.`, o[0].order ? `Customer order ${o[0].order}` : "", car(o[0].car)), row_(`${pl(o.length, "unit")}:`, mixT(o)), snT(o)), bol: a.bol, photos: a.photos };
    if (i.length) return { t: `CFMOTO load ${ref}`, x: para(row_(`CFMOTO inbound load ${ref}`, `Arrived ${X.fdw(i[0].d)}.`), row_(`${pl(i.length, "unit")}:`, mixT(i)), snT(i)), bol: a.bol, photos: a.photos };
    const t = a.table, max = 40, body = t ? t.rows.slice(0, max).map((r) => r.map((v, k) => (/^(Bay|Control #)$/.test(t.head[k]) || (v && v.bay) || txt(v) === "" ? "" : k && !/^(Model|Color|)$/.test(t.head[k]) ? `${t.head[k]}: ${txt(v)}` : txt(v))).filter((v) => v !== "").join(", ")).join("\n") + (t.rows.length > max ? `\nand ${n(t.rows.length - max)} more` : "") : "";
    return { t: "CFMOTO inventory", x: para(q ? `CFMOTO inventory: ${q}` : "CFMOTO inventory", row_(/^[\d,.]+$/.test(String(a.big)) ? `${a.big} ${a.say}` : a.say, a.more), body, `As of ${stamp(dash.as_of)}.`), bol: a.bol, photos: a.photos };
  }
  function shareSheet(o) {
    const canB = o.bol && bolOn, canP = o.photos && S.features.dock_photos;
    sheet("Share", `<div class="shr"><label for="shT">Your message. Change anything you like.</label><textarea id="shT"></textarea>${canB ? '<label class="ck"><input type="checkbox" data-a="bol"><span>Signed BOL<small data-s1="bol">The driver-signed paperwork</small></span></label>' : ""}${canP ? '<label class="ck"><input type="checkbox" data-a="photos"><span>Dock photos<small data-s1="photos">Seal and loading photos, up to 10</small></span></label>' : ""}<div class="acts"><button type="button" class="go" data-send>${navigator.share ? "Share" : "Email"}</button><button type="button" class="go ln" data-copy>Copy text</button></div></div>`, (el) => {
      const ta = el.querySelector("textarea"), send = el.querySelector("[data-send]"), files = {}; let live = true, wait = 0; ta.value = o.x;
      // files are fetched when the box is checked, because iPhones only open the share screen straight from a tap
      const get = { bol: async () => { const out = []; for (const l of await bolsOf(o.bol)) for (const b of l.bols) { const { url } = await bol("open", { id: b.id }); out.push(await pull(url, `BOL ${l.ref}${out.length ? " " + (out.length + 1) : ""}`)); } return out; },
        photos: async () => { const r = await api("photos", { query: o.photos, log: true }), p = (r.loads || []).flatMap((l) => (l.photos || []).filter((x) => x.url)); return Promise.all(p.slice(0, 10).map((x, k) => pull(x.url, `${KIND[x.kind] || "Photo"} ${k + 1}`))); } };
      el.querySelectorAll("[data-a]").forEach((c) => { const k = c.dataset.a, note = el.querySelector(`[data-s1="${k}"]`); c.onchange = async () => {
        delete files[k]; if (!c.checked) { note.textContent = ""; return; } if (!navigator.share || !navigator.canShare) { c.checked = false; note.textContent = "This device can't attach files here. Open it, then save or send it."; return; }
        note.textContent = "Getting it ready"; c.disabled = true; send.disabled = ++wait > 0;
        try { const f = await get[k](); if (!live) return; if (!f.length) { c.checked = false; note.textContent = k === "bol" ? "Not scanned yet" : "No photos on file"; } else if (!navigator.canShare({ files: f })) { c.checked = false; note.textContent = "This phone can't attach these."; } else { files[k] = f; note.textContent = `${pl(f.length, "file")} ready, ${(sum(f, (x) => x.size) / 1048576).toFixed(1)} MB`; } }
        catch (e) { if (live) { c.checked = false; note.textContent = e.lost || e instanceof TypeError ? "No signal. Try again when you have a connection." : e.message; } } finally { c.disabled = false; send.disabled = --wait > 0; } }; });
      const copyT = async () => { try { await navigator.clipboard.writeText(ta.value); toast("Copied"); } catch { ta.focus(); ta.select(); toast("Press and hold the text to copy it"); } };
      el.querySelector("[data-copy]").onclick = copyT;
      send.onclick = async () => { const all = Object.values(files).flat(); if (!navigator.share) { location.href = `mailto:?subject=${encodeURIComponent(o.t)}&body=${encodeURIComponent(ta.value)}`; return; }
        try { await navigator.share({ title: o.t, text: ta.value, ...(all.length ? { files: all } : {}) }); } catch (e) { if (e.name !== "AbortError") toast("The share screen didn't open. Try again, or use Copy text."); } };
      return () => { live = false; };
    });
  }
  async function pull(url, name) { const r = await fetch(url); if (!r.ok) throw new Error("That file didn't load. Try again."); const b = await r.blob(), t = b.type || "application/octet-stream", x = { "application/pdf": "pdf", "image/png": "png", "image/webp": "webp" }[t] || (/^image/.test(t) ? "jpg" : (/\.(\w{2,4})(\?|$)/.exec(url) || [])[1] || "pdf"); return new File([b], `${name}.${x}`, { type: t }); }

  /* ---------- units ---------- */
  function units() {
    if (!models.length) { $("floorH").textContent = "No units on hand"; return; }
    const i = mi(), m = models[i], c = m.colors.find((x) => x.c === col[m.key]);
    $("pick").innerHTML = models.map((x) => `<button type="button" data-m="${esc(x.key)}" ${press(x === m)}>${esc(x.short)}<small>${n(x.onHand)}</small></button>`).join("");
    const on = $("pick").children[i]; if (on.offsetLeft < $("pick").scrollLeft || on.offsetLeft + on.offsetWidth > $("pick").scrollLeft + $("pick").clientWidth) $("pick").scrollLeft = on.offsetLeft - 20;
    if ($("car").children.length !== models.length) $("car").innerHTML = models.map(() => "<div></div>").join(""); models.forEach((x, k) => { const want = `${x.key}|${col[x.key]}`, el = $("car").children[k]; if (el.dataset.k !== want) { el.dataset.k = want; el.innerHTML = art(x.group, col[x.key]); } });
    $("uName").textContent = `${m.short} in ${X.nice(c.c)}`;
    $("cols").innerHTML = m.colors.map((x) => `<button type="button" data-c="${esc(x.c)}" ${press(x === c)} aria-label="${esc(X.nice(x.c))}, ${n(x.onHand)} on hand"><i style="--p:${U.swatch(x.c)}"></i></button>`).join("");
    $("nums").innerHTML = `<div><div class="big">${n(c.onHand)}</div><p>on hand</p></div><dl><div><dt>On open orders</dt><dd>${n(c.onOrder)}</dd></div><div><dt>Free to sell${W ? ", both" : ""}</dt><dd>${n(c.free)}</dd></div>${c.lack ? `<div><dt>Still needed</dt><dd><span class="tag">${n(c.lack)}</span></dd></div>` : `<div><dt>Shipped</dt><dd>${n(c.shipped)}</dd></div>`}</dl>${W && c.all > c.onHand ? `<p class="else">${n(c.all - c.onHand)} more at ${esc(whs.filter((w) => w.code !== W).map((w) => w.short).join(" and "))}</p>` : ""}<button type="button" class="go" data-list ${c.onHand ? "" : "disabled"}>${c.onHand ? `See ${c.onHand === 1 ? "this unit" : `these ${n(c.onHand)} units`}` : "None on hand"}</button>`;
    const odd = here.filter((x) => !T(x.g)).length; $("floorH").textContent = `${pl(here.length, "unit")} ${W ? "at " + wName(W) : "on the floor"}`;
    $("floor").innerHTML = models.map((x) => `<button type="button" class="floor" data-m="${esc(x.key)}"><span>${esc(x.name)}<b>${n(x.onHand)}</b></span><div class="bar">${x.colors.filter((y) => y.onHand).map((y) => `<i style="--p:${U.swatch(y.c)};--n:${y.onHand}"></i>`).join("")}</div></button>`).join("") + (odd ? `<button type="button" class="floor" data-odd><span>Not on CFMOTO's item list<b>${n(odd)}</b></span></button>` : "") + '<p class="fine">Drawings are illustrations, not CFMOTO photos.</p>';
  }
  const slide = (smooth) => $("car").scrollTo({ left: mi() * $("car").clientWidth, behavior: smooth && !matchMedia("(prefers-reduced-motion:reduce)").matches ? "smooth" : "instant" }); let hold = 0;
  const setM = (k) => { const was = mi(); mk = k; hold = Date.now() + 900; units(); slide(Math.abs(mi() - was) === 1); $("scr").scrollTo({ top: 0 }); };
  $("car").onscroll = () => { if (Date.now() < hold) return; const w = $("car").clientWidth, m = w && models[Math.round($("car").scrollLeft / w)]; if (m && m.key !== mk) { mk = m.key; units(); } };
  $("car").onkeydown = (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key], m = s && models[mi() + s]; if (m) { e.preventDefault(); setM(m.key); } };
  new ResizeObserver(() => { hold = Date.now() + 250; if (models.length) slide(); }).observe($("car"));
  /* a list of units with a filter box; used for a color, a bay, or an answer */
  function unitSheet(title, all, mixed) {
    all = all.slice().sort((a, b) => (a.rec < b.rec ? -1 : 1)); const ca = all.filter((x) => x.ca).length;
    const one = (x) => row(x.sn || "No serial", `${mixed ? `${sh(x.g)}, ${X.nice(x.color)}. ` : ""}${multi() ? wName(x.wh) + ", bay" : "Bay"} ${x.bay}, arrived ${X.fds(x.rec)}${x.ca ? ", California only" : ""}`, "", dq(x.sn || String(x.id)), mixed ? sw(x.color) : "");
    const list = () => ({ t: "CFMOTO units", x: para(`CFMOTO inventory: ${pl(all.length, "unit")} on hand`, mixT(all), snT(all), `As of ${stamp(dash.as_of)}.`) });
    sheet(title, `<p style="padding:12px 0 8px">${pl(all.length, "unit")}, oldest first.${ca && ca < all.length ? ` ${n(ca)} can ship to California only.` : ""}</p>${all.length > 8 ? '<input type="search" class="flt" autocomplete="off" placeholder="Part of a serial or a bay" aria-label="Filter these units">' : ""}<div class="fl"></div>${all.length ? `<div class="acts">${shareB(list, "Share this list")}</div>` : ""}`, (el) => {
      const f = el.querySelector(".flt"), go = () => { const v = f ? up(f.value) : ""; el.querySelector(".fl").innerHTML = long(all.filter((x) => !v || up(x.sn).includes(v) || up(x.bay).includes(v) || (multi() && up(wName(x.wh)).includes(v))), one) || '<p class="none">Nothing matches.</p>'; }; if (f) f.oninput = go; go(); });
  }

  /* ---------- ask ---------- */
  let prev = null, prevW = "", said = "";
  const EX = ["How many Z10-4 are on hand?", "What are we short?", "How many shipped last week?", "What is arriving next week?", "Who got the most units?", "What is the oldest unit here?", "How many U10 XL fit on a truck?"];
  $("askEx").innerHTML = "<h2>Try one of these</h2>" + EX.map((q) => `<button type="button" class="ex" data-ask="${esc(q)}" data-new>${esc(q)}</button>`).join("");
  function ask(q, follow) {
    q = String(q || "").trim(); if (!q || !B) return null; const c = window.Voice && window.Voice.chat(q); if (window.Voice) q = window.Voice.strip(q) || q;
    const p = !c && place(q), w = p ? p.w : follow && prevW ? prevW : ""; let a = c ? { chat: true, big: "", say: c.say } : X.ask(p ? p.q || "how many units on hand" : q, w ? only(w) : B, prev, !!follow);
    if (w && !a.none) { if (/^(orders|short|available)$/.test(a.intent)) { a = X.ask(p ? p.q : q, B, prev, !!follow); a.more = ["Orders can ship from either building, so this counts both.", a.more].filter(Boolean).join(" "); } else a.more = [`${wName(w)} only.`, a.more].filter(Boolean).join(" "); } if (a.f) { prev = a; prevW = w; } if (stack.length) shut(); show("ask"); $("askQ").value = ""; $("askQ").blur();
    $("askOut").insertAdjacentHTML("afterbegin", answer(a, q)); $("askClr").hidden = false; while ($("askOut").children.length > 8) $("askOut").lastElementChild.remove(); $("scr").scrollTop = 0;
    if (!c && said !== q) { said = q; hub("note", { kind: a.none ? "miss" : "ask", what: q }).catch(() => {}); } return a;
  }
  /* a clean start: answers, follow-up memory and the microphone */
  const clearAsk = () => { $("askOut").innerHTML = ""; $("askClr").hidden = true; $("askQ").value = ""; prev = null; prevW = ""; said = ""; if (window.Voice) window.Voice.off(); };
  $("askClr").onclick = (e) => { if (e.target.closest("button")) clearAsk(); };
  $("askF").onsubmit = (e) => { e.preventDefault(); ask($("askQ").value); };

  /* ---------- orders ---------- */
  let oV = "short"; const seg = (el, o, v) => { $(el).innerHTML = o.map(([k, l]) => `<button type="button" data-v="${k}" ${press(k === v)}>${l}</button>`).join(""); }, pick = (l) => (l.appt_at ? "pickup " + X.fds(X.iso(new Date(l.appt_at))) : "no pickup booked");
  const oRow = (l) => row(l.dealer, `${where(l)}, ${pick(l)}${/hold/i.test(l.order_status) ? ", on hold" : ""}`, n(l.n), dq(l.arcbest_ref || l.order_no), sw(l.color)), soon = (a, b) => ((a.appt_at || "9") < (b.appt_at || "9") ? -1 : 1);
  function orders() {
    const lack = items.filter((c) => c.onOrder > c.onHand), t = sum(lack, (c) => c.onOrder - c.onHand), tot = sum(B.open, (l) => l.n);
    $("oLead").innerHTML = `<b>${n(tot)}</b><h2>${tot === 1 ? "unit" : "units"} on open orders${!tot ? "" : t ? `, ${n(t)} more than we have` : ", all covered by stock"}</h2>`; $("oFine").textContent = uploaded ? `From the orders list uploaded ${stamp(uploaded)}.` : "";
    seg("oSeg", [["short", "Short"], ["all", "All models"], ["dealer", "Dealers"]], oV);
    if (oV === "dealer") { $("oList").innerHTML = long(deals.filter((d) => d.w).sort((a, b) => b.w - a.w), (d) => row(d.name, where(d), n(d.w), `data-d="${esc(d.key)}"`)) || '<p class="none">No open orders.</p>'; return; }
    const list = (oV === "short" ? lack : items.filter((c) => c.onOrder)).sort((a, b) => (b.onOrder - b.onHand) - (a.onOrder - a.onHand)), max = Math.max(1, ...list.map((c) => Math.max(c.onOrder, c.onHand)));
    $("oList").innerHTML = list.map((c) => { const f = c.onHand - c.onOrder; return `<button type="button" class="row" data-o="${esc(c.i)}">${sw(c.c)}<span><strong>${esc(iName(c))}</strong><span class="meter"><i style="--h:${(c.onHand / max * 100).toFixed(1)}%"></i>${f < 0 ? `<i class="s" style="--h:${(c.onHand / max * 100).toFixed(1)}%;--s:${(-f / max * 100).toFixed(1)}%"></i>` : ""}</span><small>${n(c.onHand)} here, ${n(c.onOrder)} ordered</small></span><b class="${f < 0 ? "bad" : ""}">${n(Math.abs(f))}<small>${f < 0 ? "short" : "free"}</small></b></button>`; }).join("") || `<p class="none">${tot ? "Every open order is covered by units on hand." : "No open orders."}</p>`;
  }

  /* ---------- loads, a week at a time ---------- */
  const sun = (d) => X.add(d, -X.D(d).getDay()), L = { v: "out", wk: {}, d: null }, chev = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  function loads() {
    seg("lSeg", [["out", "Shipped"], ["in", "Received"], ["up", "Coming up"]], L.v);
    const list = (L.v === "out" ? B.outs : L.v === "in" ? B.ins : B.books).filter(inW), at_ = (x) => (multi() && !W ? `, ${wName(x.wh)}` : ""), k = L.v === "up" ? "day" : "d", by = X.group(list, (x) => x[k]), all = [...by.keys()].sort(); if (!L.wk[L.v]) L.wk[L.v] = sun((L.v === "up" ? all[0] : all[all.length - 1]) || B.today);
    const w = L.wk[L.v], ds = Array.from({ length: 7 }, (_, i) => X.add(w, i)), ct = ds.map((d) => (by.get(d) || []).length), max = Math.max(1, ...ct);
    $("wk").innerHTML = `<button type="button" data-w="-7" aria-label="Earlier week" ${!all.length || w <= all[0] ? "disabled" : ""}>${chev("M15 5l-7 7 7 7")}</button><span>${X.fds(w)} to ${X.fds(ds[6])}</span><button type="button" data-w="7" aria-label="Later week" ${!all.length || ds[6] >= (L.v === "up" ? all[all.length - 1] : B.today) ? "disabled" : ""}>${chev("M9 5l7 7-7 7")}</button>`;
    $("days").innerHTML = ds.map((d, i) => `<button type="button" data-day="${d}" ${press(d === L.d)} aria-label="${X.fdw(d)}: ${ct[i]}"><span>${ct[i] || ""}<i style="--h:${ct[i] ? Math.max(4, ct[i] / max * 74) : 0}px"></i></span>${X.fd(d, { weekday: "short" })}<br>${+d.slice(8)}</button>`).join("");
    $("lList").innerHTML = ds.filter((d) => by.has(d) && (!L.d || L.d === d)).sort((a, b) => (L.v === "up" ? (a < b ? -1 : 1) : a < b ? 1 : -1)).map((d) => { const r = by.get(d);
      return `<h3 class="dh">${X.fdw(d)}, ${pl(r.length, L.v === "up" ? "load" : "unit")}</h3>` + (L.v === "up" ? r.slice().sort((a, b) => (a.time < b.time ? -1 : 1)).map((b) => row(b.out ? b.dealer || "Pickup " + b.ref : "Inbound load " + b.ref, `${X.clock(b.time)}, ${b.out ? "pickup" + (b.where ? ", " + b.where : "") : "arriving"}${at_(b)}`, b.n ? n(b.n) : "", dq(X.refBase(b.ref)))).join("")
        : [...X.group(r, (x) => X.refBase(x.ref))].map(([ref, a]) => row(L.v === "out" ? a[0].dealer || "Dealer not recorded" : ref || "Load not recorded", L.v === "out" ? [where(a[0]), "load " + ref].filter(Boolean).join(", ") + at_(a[0]) : [...X.group(a, (x) => x.g)].map(([g, z]) => `${n(z.length)} ${sh(g)}`).join(", ") + at_(a[0]), n(a.length), ref ? dq(ref) : "")).join("")); }).join("") || '<p class="none">Nothing on these dates.</p>';
  }

  /* ---------- dealers ---------- */
  let st = null, us = null; const lv = (v) => (v >= 30 ? 4 : v >= 15 ? 3 : v >= 8 ? 2 : 1);
  function dealers() {
    if (!us) fetch("geo/us-map.json").then((r) => { if (!r.ok) throw 0; return r.json(); }).then((d) => { us = d; $("usa").innerHTML = Object.entries(d.states).map(([s, v]) => `<path d="${esc(v.d)}" data-st="${esc(s)}"/>`).join(""); if (B) shade(); }).catch(() => {}); else shade();
    const q = $("dQ").value.trim().toLowerCase(), hit = deals.filter((d) => (!st || d.state === st) && (!q || `${d.name} ${d.city} ${d.state} ${X.STATES[d.state] || ""}`.toLowerCase().includes(q))), got = deals.filter((d) => d.n);
    $("usaSay").innerHTML = st ? `${esc(X.STATES[st] || st)}: ${pl(sum(hit, (d) => d.n), "unit")} shipped. <button type="button" class="lk" style="color:var(--mint);min-height:32px" data-us>Show every state</button>` : `${pl(B.outs.length, "unit")} to ${pl(got.length, "dealer")} in ${pl(new Set(got.map((d) => d.state).filter(Boolean)).size, "state")}. Tap a state; brighter got more.`;
    $("dList").innerHTML = long(hit, (d) => row(d.name, [where(d), d.w ? `${n(d.w)} on order` : ""].filter(Boolean).join(", "), d.n ? n(d.n) : "", `data-d="${esc(d.key)}"`)) || '<p class="none">No dealers match.</p>';
  }
  function shade() { const by = X.group(deals, (d) => d.state); $("usa").querySelectorAll("path").forEach((p) => { const a = by.get(p.dataset.st), v = a ? sum(a, (d) => d.n) : 0, c = [a ? (v ? "s" + lv(v) : "w") : "", p.dataset.st === st ? "on" : ""].filter(Boolean).join(" "); if (c) p.setAttribute("class", c); else p.removeAttribute("class"); }); }
  function dealer(key) {
    const d = deals.find((x) => x.key === key); if (!d) return; const mix = (a, f) => [...X.group(a, (x) => x.g + "|" + x.color)].map(([k, z]) => { const [g, c] = k.split("|"); return { g, c, n: sum(z, f) }; }).sort((a, b) => b.n - a.n).map((r) => `<div class="got"><div>${art(r.g, r.c)}</div><span>${esc(sh(r.g))} in ${esc(X.nice(r.c))}</span><b>${n(r.n)}</b></div>`).join(""), lo = [...X.group(d.outs, (o) => X.refBase(o.ref))], bk = B.books.find((b) => b.out && X.plainName(b.dealer) === X.plainName(d.name));
    const say = () => ({ t: `CFMOTO units for ${d.name}`, x: para(row_(d.name, [d.city, X.STATES[d.state] || d.state].filter(Boolean).join(", ")), d.n ? row_(`Shipped since ${X.fds(B.first)}: ${pl(d.n, "CFMOTO unit")} on ${pl(lo.length, "load")}`, mixT(d.outs)) : "", d.w ? row_(`Still on order: ${pl(d.w, "unit")}`, mixT(d.open, (x) => x.n)) : "", bk ? `Next pickup: ${X.fdw(bk.day)} at ${X.clock(bk.time)}${bk.n ? `, ${pl(bk.n, "unit")}` : ""}` : "", `As of ${stamp(dash.as_of)}.`) });
    sheet(d.name, `<p style="padding-top:12px">${esc([d.city, X.STATES[d.state] || d.state].filter(Boolean).join(", "))}</p><div class="trio"><div><b>${n(d.n)}</b>received</div><div><b>${n(lo.length)}</b>${lo.length === 1 ? "load" : "loads"}</div><div><b>${n(d.w)}</b>on order</div></div>${bk ? `<p><strong>Next pickup:</strong> ${X.fdw(bk.day)} at ${X.clock(bk.time)}${bk.n ? `, ${pl(bk.n, "unit")}` : ""}.</p>` : ""}<div class="acts">${shareB(say, "Share")}</div>
      ${d.n ? `<h3 class="dh">Received</h3>${mix(d.outs, () => 1)}` : ""}${d.w ? `<h3 class="dh">Still on order</h3>${mix(d.open, (x) => x.n)}${d.open.slice().sort(soon).map((l) => row(`Load ${l.arcbest_ref}`, pick(l), n(l.n), dq(l.arcbest_ref))).join("")}` : ""}${lo.length ? `<h3 class="dh">Loads shipped</h3>${long(lo, ([r, a]) => row(X.fdw(a[0].d), "Load " + r, n(a.length), dq(r)))}` : ""}`);
  }

  /* ---------- bays ---------- */
  const bay = (b) => { const [w, k] = b.includes("|") ? b.split("|") : ["", b]; unitSheet(`Bay ${k}${w && multi() ? ", " + wName(w) : ""}`, B.inv.filter((x) => up(x.bay) === up(k) && (!w || x.wh === w)), true); };   // both buildings can have an A01
  function bays() {
    const list = [...X.group(B.inv, (x) => x.wh + "|" + x.bay)].map(([k, a]) => ({ wh: k.split("|")[0], b: a[0].bay, a })).sort((x, y) => x.wh.localeCompare(y.wh) || String(x.b).localeCompare(String(y.b), "en", { numeric: true })), many = new Set(list.map((x) => x.wh)).size > 1, name = wName;
    sheet("Bays", `<p style="padding:12px 0 8px">${pl(B.inv.length, "unit")} in ${pl(list.length, "bay")}.</p><input type="search" autocomplete="off" placeholder="Bay, model or color" aria-label="Filter bays"><div class="fl"></div>`, (el) => {
      const f = el.querySelector("input"), go = () => { const v = f.value.trim().toLowerCase(); el.querySelector(".fl").innerHTML = long(list.filter((x) => !v || `${x.b} ${many ? name(x.wh) : ""} ${x.a.map((u) => sh(u.g) + " " + u.color).join(" ")}`.toLowerCase().includes(v)), (x) => `<button type="button" class="row" data-bay="${esc(x.wh + "|" + x.b)}"><span><strong>${esc(x.b || "No bay")}</strong><small>${esc([...X.group(x.a, (u) => sh(u.g) + " " + X.nice(u.color))].map(([k, z]) => `${n(z.length)} ${k}`).join(", "))}${many ? ". " + esc(name(x.wh)) : ""}</small><div class="bar" style="height:12px">${[...X.group(x.a, (u) => u.color)].map(([c, z]) => `<i style="--p:${U.swatch(c)};--n:${z.length}"></i>`).join("")}</div></span><b>${n(x.a.length)}</b></button>`) || '<p class="none">No bays match.</p>'; }; f.oninput = go; go(); });
  }

  /* ---------- scan a tag ----------
     Tags carry an item number, a serial and a color barcode, so only a serial (or a load number) opens something; the others say where to aim. */
  function scan() {
    if (!(navigator.mediaDevices && window.LWHScanner)) return toast("This device can't use the camera here. Type the serial on the Ask screen.");
    const serials = new Set([...B.inv, ...B.outs, ...B.ins].map((x) => up(x.sn)).filter(Boolean)), bayN = new Map(B.inv.map((x) => [up(x.bay), x.bay])); let done = false;
    const Z = window.ZXingWASM; if (Z && !Z.fixed) window.ZXingWASM = { fixed: true, readBarcodes: Z.readBarcodes, prepareZXingModule: () => Z.prepareZXingModule({ overrides: { locateFile: (p, x) => (p.endsWith(".wasm") ? ROOT + "assets/js/zxing/" + p : x + p) }, fireImmediately: true }) };   // the reader file sits in the folder above
    sheet("Scan a unit", '<div class="cam"></div><p class="said" role="status">Hold the serial number barcode inside the box.</p><div class="alt"></div>', (el) => {
      const say = el.querySelector(".said"), alt = el.querySelector(".alt"); done = false;
      const open = (t, go) => { if (done) return; done = true; window.LWHScanner.stop(); if (navigator.vibrate) navigator.vibrate(40); stack.pop(); go(t); };
      const got = (codes) => { codes = codes.map((c) => up(c)).filter(Boolean); const s = codes.find((c) => serials.has(c)); if (s) return open(s, lookup); const b = codes.find((c) => bayN.has(c)); if (b) return open(bayN.get(b), bay); const l = codes.find((c) => /^(801\d{6}|CFM)/.test(c)); if (l) return open(l, lookup);
        const c = codes[0]; if (!c) return; if (B.master.has(c)) say.textContent = `That's the item number, ${c}. Move to the serial barcode.`; else if (models.some((m) => m.colors.some((k) => up(k.c) === c))) say.textContent = "That's the color. Move to the serial barcode."; else { say.textContent = `${c} isn't a unit we have on record.`; alt.innerHTML = `<button type="button" class="go ln" ${dq(c)}>Look it up anyway</button>`; } };
      window.LWHScanner.start(el.querySelector(".cam"), got, { multi: true }).then(() => { if (!el.isConnected || !stack.length || stack[stack.length - 1].h.indexOf('class="cam"') < 0) window.LWHScanner.stop(); }).catch((e) => { el.querySelector(".cam").innerHTML = ""; say.textContent = e && e.name === "NotAllowedError" ? "The camera is turned off for this site. Allow it in your browser settings, or type the serial on the Ask screen." : "The camera isn't available. Type the serial on the Ask screen."; });
      return () => window.LWHScanner.stop();
    });
  }

  /* ---------- load builder ----------
     Same rule as the full version: crates go end to end, longest first, on 630 usable inches. Any model on CFMOTO's item list with a crate size shows up here by itself. */
  const Q = {};
  function builder() {
    const ok = models.filter((m) => m.spec && +m.spec.length_in > 0), no = models.filter((m) => !ok.includes(m)), len = (m) => +m.spec.length_in, lb = (m) => +m.spec.weight_lb || 0, max = X.TRAILER;
    sheet("Load builder", `<p style="padding:12px 0 0">Set how many of each model. A 53 foot trailer has ${n(Math.floor(max / 12))} usable feet.</p><div class="out"></div>${ok.map((m) => `<div class="lb">${art(m.group, col[m.key])}<span><strong>${esc(m.name)}</strong><small>${n(Math.floor(max / len(m)))} fit on a trailer. ${(len(m) / 12).toFixed(1)} ft long, ${lb(m) ? `${n(Math.round(lb(m)))} lb` : "weight not on file"}</small></span><div class="step"><button type="button" data-k="${esc(m.key)}" data-n="-1" aria-label="One less ${esc(m.name)}">&minus;</button><input inputmode="numeric" data-k="${esc(m.key)}" value="${Q[m.key] || 0}" aria-label="${esc(m.name)} quantity"><button type="button" data-k="${esc(m.key)}" data-n="1" aria-label="One more ${esc(m.name)}">+</button></div></div>`).join("")}${no.length ? `<p class="fine">No crate size on the item list yet: ${esc(no.map((m) => m.name).join(", "))}.</p>` : ""}<button type="button" class="go ln" style="margin-top:14px" data-zero>Clear the load</button>`, (el) => {
      const set = (k, v) => { Q[k] = Math.max(0, Math.min(200, v || 0)); const i = el.querySelector(`input[data-k="${CSS.escape(k)}"]`); if (document.activeElement !== i) i.value = Q[k]; paint(); };
      function paint() {
        const list = ok.flatMap((m) => Array.from({ length: Q[m.key] || 0 }, () => m)).sort((a, b) => len(b) - len(a)), tr = [];
        list.forEach((m) => { let x = tr.find((y) => y.used + len(m) <= max); if (!x) tr.push((x = { used: 0, m: [] })); x.used += len(m); x.m.push(m); });
        el.querySelector(".out").innerHTML = !list.length ? "" : `<div class="trio"><div><b>${n(tr.length)}</b>${tr.length === 1 ? "trailer" : "trailers"}</div><div><b>${n(list.length)}</b>${list.length === 1 ? "unit" : "units"}</div><div><b>${n(Math.round(sum(list, lb)))}</b>pounds</div></div>` + tr.slice(0, 12).map((x, i) => { const left = max - x.used, fit = ok.filter((m) => len(m) <= left);
          return `<div class="tr"><strong>Trailer ${i + 1}: ${pl(x.m.length, "unit")}, ${n(Math.round(sum(x.m, lb)))} lb</strong><div class="deck">${x.m.map((m) => `<span style="width:${(len(m) / max * 100).toFixed(2)}%">${art(m.group, col[m.key])}</span>`).join("")}</div>${fit.length ? `Room for one more: ${esc(fit.map((m) => m.short).join(", "))}` : `Full. ${(left / 12).toFixed(1)} ft left over`}</div>`; }).join("") + (tr.length > 12 ? '<p class="fine">Showing the first 12 trailers.</p>' : "");
      }
      el.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; if ("zero" in b.dataset) { ok.forEach((m) => { Q[m.key] = 0; el.querySelector(`input[data-k="${CSS.escape(m.key)}"]`).value = 0; }); return paint(); } if (b.dataset.n) set(b.dataset.k, (Q[b.dataset.k] || 0) + +b.dataset.n); };
      el.oninput = (e) => { if (e.target.dataset.k) set(e.target.dataset.k, parseInt(e.target.value, 10)); }; paint(); return () => { el.onclick = el.oninput = null; };
    });
  }

  /* ---------- training: the shared video and sign-off form ---------- */
  function training() {
    sheet("Training", '<div class="vt"><p class="said">Loading</p></div><div class="who"></div>', (el) => {
      let stop = null, live = true; const box = el.querySelector(".vt"), who = el.querySelector(".who"), team = /team|arcbest/i.test(S.name);
      hub("training").then((r) => { if (!live) return; let signed = r.signoffs || [];
        const list = () => { if (isLwh()) who.innerHTML = `<h3 class="dh">${signed.length ? pl(signed.length, "signed form") : "No one has signed yet"}</h3>${long(signed, (x) => row(x.person, [x.company, x.role].filter(Boolean).join(", "), `<small>${esc(X.fds(x.signed_date))}</small>`, ""))}${r.training && r.training.url ? "" : '<p class="fine">Add the video link on the Training page of the full version. It shows here right away.</p>'}`; };
        stop = window.VTT.mount(box, { training: r.training || {}, name: team ? "" : S.name, company: S.role === "customer" ? "" : undefined, next: "Next person", sign: async (x) => { const y = await hub("training_sign", x); signed = [{ ...x, ...y }, ...signed]; list(); return y; } }); list();
      }).catch((e) => { box.innerHTML = `<p class="said">${esc(e.message)}</p>`; });
      return () => { live = false; if (stop) stop(); };
    });
  }

  /* ---------- dock photos and signed BOLs ---------- */
  const KIND = { seal: "Seal", truck: "Truck name", trailer: "Trailer number", open: "Trailer open", load: "Product or load", full: "Trailer loaded", doors: "Doors and plate", paperwork: "Paperwork", unit: "Unit", damage: "Damage", other: "Other" };
  async function photos(q) {
    $("busy").hidden = false;
    try { const r = await api("photos", { query: q, log: true }), ls = (r.loads || []).map((l) => ({ ...l, p: (l.photos || []).filter((p) => p.url) })).filter((l) => l.p.length);
      sheet("Dock photos", ls.map((l) => `<h3 class="dh">${esc(l.ref_no || "")}${l.trailer_no ? `, trailer ${esc(l.trailer_no)}` : ""}</h3><p>${esc([l.carrier, l.date ? X.fdw(String(l.date).slice(0, 10)) : "", pl(l.p.length, "photo")].filter(Boolean).join(", "))}</p><div class="ph">${l.p.map((p) => `<button type="button" data-img="${esc(p.url)}" data-cap="${esc(KIND[p.kind] || "Photo")}"><img loading="lazy" src="${esc(p.url)}" alt="">${esc(KIND[p.kind] || "Photo")}</button>`).join("")}</div>`).join("") || `<p class="none">No dock photos were found for ${esc(q)}.</p>`);
    } catch (e) { fail(e); } finally { $("busy").hidden = true; }
  }
  const bolRow = (l) => `<div class="row"><span><strong>${esc(l.party || l.ref)}</strong><small>${esc(`${l.direction}, ${X.fds(l.date)}, ${l.ref}${l.order_no ? `, order ${l.order_no}` : ""}`)}</small></span>${(l.bols || []).map((b, i, a) => `<button type="button" class="btn" data-file="${esc(b.id)}">View${a.length > 1 ? " " + (i + 1) : ""}</button>`).join("") || "<small>Not scanned yet</small>"}</div>`;
  const bolsOf = async (ref) => ((await bol("list", { query: ref })).loads || []).filter((l) => l.bols && l.bols.length && up(X.refBase(l.ref)) === up(X.refBase(ref)));
  async function bolFor(ref) { $("busy").hidden = false; try { const ls = await bolsOf(ref); sheet("Signed BOL", ls.map(bolRow).join("") || '<p class="none">No signed BOL is on file yet. Paperwork is scanned the same day the load is finished.</p>'); } catch (e) { fail(e); } finally { $("busy").hidden = true; } }
  function bolSearch() {
    sheet("Signed BOLs", '<form class="bf" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:14px 0 6px"><input type="search" autocomplete="off" enterkeyhint="search" placeholder="Load, order or dealer" aria-label="Search signed BOLs"><button class="btn primary">Search</button></form><div class="fl"></div>', (el) => {
      const f = el.querySelector("form"), out = el.querySelector(".fl"), go = async () => { const q = f.querySelector("input").value.trim(); if (q && q.length < 3) return; out.innerHTML = '<p class="said">Loading</p>'; try { const r = await bol("list", { query: q, from: X.add(B.today, -6), to: B.today, direction: "ALL", missing: false }); out.innerHTML = `<p class="fine">${q ? `Matching "${esc(q)}"` : "Last 7 days"}</p>` + (long(r.loads || [], bolRow) || '<p class="none">No signed BOLs found.</p>'); } catch (e) { out.innerHTML = `<p class="said">${esc(e.message)}</p>`; } };
      f.onsubmit = (e) => { e.preventDefault(); go(); }; go(); });
  }
  async function file(id) {      // the window opens during the tap, or phones block it
    const w = window.open("", "_blank"); try { const { url } = await bol("open", { id }); if (w) w.location.replace(url); else location.href = url; } catch (e) { if (w) w.close(); fail(e); }
  }

  /* ---------- the sheet that slides up. The phone's own Back closes it a step at a time ---------- */
  const stack = []; let from = null, off = null;
  const leave = () => { if (off) off(); off = null; };
  function draw(keep) { const s = stack[stack.length - 1]; $("veil").hidden = !s; $("scr").inert = $("nav").inert = document.querySelector(".top").inert = !!s; if (!s) { $("shB").innerHTML = ""; if (from && from.isConnected) from.focus({ preventScroll: true }); return; } $("shH").textContent = s.t; $("shB").innerHTML = s.h; if (s.f) off = s.f($("shB")) || null; $("shB").scrollTop = keep ? s.y || 0 : 0; $("shBack").hidden = stack.length < 2; $("shH").focus({ preventScroll: true }); }
  function sheet(t, h, f) { leave(); if (!stack.length) from = document.activeElement; else stack[stack.length - 1].y = $("shB").scrollTop; stack.push({ t, h, f }); draw(); const d = (history.state && history.state.d) || 0; if (d < stack.length) history.pushState({ d: stack.length }, ""); }
  history.replaceState({ d: 0 }, "");
  addEventListener("popstate", (e) => { const d = (e.state && e.state.d) || 0; if (d < stack.length) { leave(); stack.length = d; draw(true); } });
  function shut() { if (!stack.length) return; const d = (history.state && history.state.d) || 0; leave(); stack.length = 0; draw(); if (d) history.go(-d); }
  $("shX").onclick = shut; $("shBack").onclick = () => history.back(); $("veil").onclick = (e) => { if (e.target === $("veil")) shut(); }; addEventListener("keydown", (e) => { if (e.key === "Escape" && stack.length) shut(); });
  $("more").onclick = () => sheet("More", [["scan", "Scan a unit", "See its history from the tag"], ["builder", "Load builder", "What fits on a trailer"], ["training", "Load securement training", "Watch the video and sign"], ["bays", "Bays", "What's in each one"], bolOn ? ["bols", "Signed BOLs", "Find paperwork by load or dealer"] : null].filter(Boolean).map(([k, a, b]) => row(a, b, "", `data-go="${k}"`)).join("")
    + `<a class="row" href="./"><span><strong>Full version</strong><small>Cycle counts, tags, uploads and exports</small></span></a><p class="fine">Signed in as ${esc(S.name)}.</p><button type="button" class="go ln" style="margin-top:10px" data-go="out">Sign out</button>`);

  /* ---------- tabs and taps ---------- */
  const TABS = [["units", "Units", "M3 15V9l4-1 3-3h6l3 5 2 1v4M7 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9.500 15.500h5"], ["orders", "Orders", "M6 3h12v18H6zM9.500 8h5M9.500 12h5M9.500 16h3"], ["ask", "Ask", "M4 5h16v11h-8l-4 4v-4H4z"], ["loads", "Loads", "M2 6h12v10H2zM14 10h4l4 3v3h-8zM6 19.500a1.800 1.800 0 1 0 0-3.500 1.800 1.800 0 0 0 0 3.500zM18 19.500a1.800 1.800 0 1 0 0-3.500 1.800 1.800 0 0 0 0 3.500z"], ["dealers", "Dealers", "M12 21s7-6.500 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z"]];
  let tab = ""; const draw_ = () => ({ units, orders, loads, dealers }[tab] || (() => {}))();
  function show(t) { if (t === tab) return void $("scr").scrollTo({ top: 0 }); tab = t; document.querySelectorAll("[data-s]").forEach((s) => (s.hidden = s.dataset.s !== t)); $("nav").innerHTML = TABS.map(([k, l, d]) => `<button type="button" data-t="${k}"${k === t ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${l}</button>`).join(""); $("scr").scrollTop = 0; picker(); draw_(); if (t === "units" && models.length) slide(); }
  const GO = { scan, builder, training, bays, bols: bolSearch, out: () => $("logoutBtn").click(), retry: () => { shut(); open(); } };
  $("app").addEventListener("click", (e) => {
    const p = e.target.closest("path[data-st]"); if (p) { if (!deals.some((d) => d.state === p.dataset.st)) return; st = st === p.dataset.st ? null : p.dataset.st; $("dQ").value = ""; return dealers(); }
    const b = e.target.closest("button"), d = b && b.dataset; if (!b || !B && d.go !== "retry" && d.go !== "out") return;
    if (d.t) return show(d.t); if (d.m) return setM(d.m); if (d.c) { col[mk] = d.c; units(); const f = $("cols").querySelector("[aria-pressed=true]"); return f && f.focus({ preventScroll: true }); }
    if ("list" in d) { const m = models[mi()], c = col[m.key]; return unitSheet(`${m.short} in ${X.nice(c)}`, here.filter((x) => x.g === m.group && x.color === c)); } if ("odd" in d) return unitSheet("Not on the item list", here.filter((x) => !T(x.g)), true);
    if ("wh" in d) return setW(d.wh);
    if (d.ask) return ask(d.ask, !("new" in d)); if (d.q) return lookup(d.q); if (d.bay) return bay(d.bay); if (d.d) return dealer(d.d);
    if (d.rest) { const k = kept[d.rest % 40]; if (k && k.k === +d.rest) b.outerHTML = long(k.rest, k.f); return; }
    if (d.o) { const c = items.find((x) => x.i === d.o); if (!c) return; return sheet(iName(c), `<div class="trio"><div><b>${n(c.onHand)}</b>on hand</div><div><b>${n(c.onOrder)}</b>ordered</div><div><b>${n(Math.abs(c.onHand - c.onOrder))}</b>${c.onHand < c.onOrder ? "short" : "free"}</div></div>` + long(B.open.filter((l) => up(l.item_number) === c.i).sort(soon), oRow)); }
    if (d.find) { const s = new Set(d.find.split("\n").map(up)); return unitSheet("Units on hand", B.inv.filter((x) => s.has(up(x.item))), true); }
    if (d.go) { if (["orders", "loads", "units"].includes(d.go)) { if (stack.length) shut(); return show(d.go); } return GO[d.go] && GO[d.go](); }
    if (d.share) { const s = shares[d.share % 60]; if (s && s.k === +d.share) shareSheet(s.f()); return; }
    if (d.photos) return photos(d.photos); if (d.bol) return bolFor(d.bol); if (d.file) return file(d.file); if (d.img) return sheet(d.cap, `<img class="full" src="${esc(d.img)}" alt="${esc(d.cap)} photo">`);
    if (d.v) { if (b.parentNode.id === "oSeg") { oV = d.v; return orders(); } L.v = d.v; L.d = null; return loads(); }
    if (d.w) { L.wk[L.v] = X.add(L.wk[L.v], +d.w); L.d = null; return loads(); } if (d.day) { L.d = L.d === d.day ? null : d.day; return loads(); }
    if ("us" in d) { st = null; dealers(); }
  });
  $("dQ").oninput = () => { st = null; dealers(); };

  /* what voice.js and training-core.js expect to find */
  window.App = { $, S, esc, toast, cfg: C, openModal: (t, h, btns) => sheet(t, `<div class="said" style="font-weight:400">${h}</div><div class="acts">${btns.map((x, i) => `<button type="button" class="go${x.cls ? "" : " ln"}" data-i="${i}">${esc(x.label)}</button>`).join("")}</div>`, (el) => { el.querySelectorAll("[data-i]").forEach((b) => (b.onclick = () => { shut(); const f = btns[+b.dataset.i].onClick; if (f) f(); })); }), closeModal: shut };
  window.Hub = { ask: async (q) => ask(q) };

  const s0 = store.get(); if (s0 && s0.token) { Object.assign(S, s0); window.addEventListener("load", open, { once: true }); } else { $("login").hidden = false; copy.clear(); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register(ROOT + "m/sw.js", { scope: ROOT + "m/" }).catch(() => {});
})();
