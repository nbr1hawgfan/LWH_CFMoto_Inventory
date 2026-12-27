/* The numbers behind Ask, Models, Calendar and the bay map. No screen code here, and no AI: a question is matched to
   words this file knows (models, colors, dates, dealers, states, serials, order numbers) and answered from the data.
   Every answer also says how the question was read, so a misread is easy to spot. */
(function (root) {
  "use strict";
  const up = (s) => String(s ?? "").trim().toUpperCase();
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const D = (s) => new Date(s + "T12:00:00");
  const add = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
  const nf = (n) => Number(n || 0).toLocaleString("en-US");
  const pl = (n, w, ws) => `${nf(n)} ${Number(n) === 1 ? w : ws || w + "s"}`;
  const fd = (s, o) => (s ? D(s).toLocaleDateString("en-US", o || { month: "long", day: "numeric" }) : "");
  const fdw = (s) => fd(s, { weekday: "long", month: "long", day: "numeric" });
  const fds = (s) => fd(s, { month: "short", day: "numeric" });
  const refBase = (r) => up(r).replace(/[^0-9A-Z-]/g, "").replace(/^(801\d{6})-\d+$/, "$1");
  const tc = (s) => String(s || "").toLowerCase().replace(/(^|[\s(&/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Llc|Cws|Eps|Hbs|Usa|Atv|Patv)\b/g, (x) => x.toUpperCase());
  const sum = (a, f) => a.reduce((n, x) => n + Number(f(x) || 0), 0);
  const group = (a, f) => { const m = new Map(); a.forEach((x) => { const k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); }); return m; };

  /* What each model group is called in a question, and how it is drawn */
  const TYPES = [
    { key: "U10XL", group: "U10 XL Highland", art: "utility4", short: "U10 XL", re: /\bu-?10\s*(highland\s*)?xl\b|\bxl\b/ },
    { key: "U10", group: "U10 Highland (2 door)", art: "utility2", short: "U10", re: null },
    { key: "Z104", group: "Z10 (4 door)", art: "sport4", short: "Z10-4", re: /\bz-?10\s*-\s*4\b|\bz104\b/ },
    { key: "Z10", group: "Z10 (2 Door)", art: "sport2", short: "Z10", re: null }];
  const COLORS = [["NEBULA BLACK", /\bnebula\b|\bblack\b/], ["FOREST GREEN", /\bforest\b|\bgreen\b/], ["TWILIGHT BLUE", /\btwilight\b/], ["ZEPHYR BLUE", /\bzephyr\b/],
    ["TT KANATI", /\bkanati\b|\bcamo\b|\bcamouflage\b/]];
  const nice = (c) => String(c || "No color").toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase()).replace(/^Tt /, "TT ");
  const STATES = { AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming" };

  /* ---------- build ---------- */
  /* a dealer's name with the typing differences taken out, and how many letters apart two names are */
  const plainName = (s) => up(s).replace(/&/g, " AND ").replace(/['\u2019.]/g, "").replace(/\b(LLC|INC|CO|THE)\b/g, " ").replace(/MOTOSPORT/g, "MOTORSPORT").replace(/POWER SPORT/g, "POWERSPORT").replace(/[^A-Z0-9]+/g, " ").trim();
  const apart = (a, b) => { if (Math.abs(a.length - b.length) > 1) return 9; const p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let q = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, q + (a[i - 1] !== b[j - 1])); q = t; } } return p[b.length]; };
  /* ---------- carriers: one name per trucking company, however it was typed ---------- */
  // Names here that are brokers, not the truck that came: the load counts, but not as a carrier
  const BROKERS = [[/^MOLO\b/, "MoLo"], [/^ARRIVE\b|^ARVY\b/, "Arrive Logistics"]];
  const broker = (s) => (BROKERS.find(([re]) => re.test(up(s))) || [])[1] || "";
  const SAME = { TRANS: "TRANSPORT", TRANSPORTATION: "TRANSPORT", CARRIERS: "CARRIER", XPRESS: "EXPRESS", TRUCK: "TRUCKING", TRUCKS: "TRUCKING", MILES: "MILE" };
  const PLAIN = new Set(["TRANSPORT", "CARRIER", "EXPRESS", "TRUCKING", "FREIGHT", "LOGISTICS", "CARGO", "EXPEDITE", "SOLUTIONS", "NETWORK", "EXCLUSIVE"]);
  const words = (s) => up(s).replace(/\(.*$/, "").replace(/['\u2019.]/g, "").replace(/\s*&\s*/g, " AND ").replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter((w) => w && !/^(LLC|INC|CO|CORP|LTD|GROUP|SYS|SYSTEMS?)$/.test(w)).map((w) => SAME[w] || w);
  function carrierNames(list) {      // every spelling -> { key, name }
    const n = new Map(); list.forEach((c) => { const t = up(c); if (t) n.set(t, (n.get(t) || 0) + 1); });
    const full = new Map(), stem = new Map(), to = new Map(); [...n.keys()].forEach((c) => { const w = words(c), k = w.join(""), t = w.slice(); while (t.length > 1 && PLAIN.has(t[t.length - 1])) t.pop(); full.set(c, k); stem.set(c, t.join("")); });
    const bare = new Set([...full].filter(([c, k]) => k === stem.get(c) && k.length > 2).map(([, k]) => k)); [...n.keys()].forEach((c) => to.set(c, bare.has(stem.get(c)) ? stem.get(c) : full.get(c)));
    const keys = [...group([...to], ([, k]) => k)].map(([k, a]) => [k, sum(a, ([c]) => n.get(c))]).sort((a, b) => b[1] - a[1]), fix = new Map();      // one letter off on a long name is a typing slip
    keys.forEach(([k], i) => { const h = k.length > 11 && keys.slice(0, i).find(([x]) => !fix.has(x) && apart(k, x) <= 1); if (h) fix.set(k, h[0]); }); to.forEach((k, c) => fix.has(k) && to.set(c, fix.get(k)));
    const name = new Map(); group([...to], ([, k]) => k).forEach((a, k) => name.set(k, carName(a.map(([c]) => c).sort((x, y) => (y === k) - (x === k) || n.get(y) - n.get(x) || y.length - x.length)[0])));
    return (c) => { const k = to.get(up(c)); return k ? { key: k, name: name.get(k) } : null; };
  }
  const carName = (s) => up(s).replace(/\s+(LLC|INC)\.?$/, "").toLowerCase().replace(/[a-z0-9]+(?:'[a-z]+)?/g, (w) => (/\d/.test(w) || (w.length < 4 && !/^(and|the|of|fox|sky|max|big|red|sea|mid|new|son|two|pro|lyn|go|am|tin|sys|eye|ex|cox|oak|kar|day)$/.test(w)) || !/[aeiouy]/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)));
  /* loads by truck: { ref, d, car, rows, stops } out, and { ref, d, car, n } in */
  function loadsByCarrier(B) {
    if (B.trucks) return B.trucks;
    const who = carrierNames([...B.outs, ...B.ins].map((x) => x.car).filter((c) => c && !broker(c))), pickCar = (a) => { const c = a.map((x) => x.car).filter(Boolean), t = c.find((x) => !broker(x)); return t ? who(t) : c.length ? { key: "", name: broker(c[0]), broker: true } : { key: "", name: "Not recorded", broker: true }; };
    const outs = [...group(B.outs, (x) => refBase(x.ref) || "R" + x.rc)].map(([ref, a]) => ({ ref, d: a[0].d, car: pickCar(a), rows: a, n: a.length, states: [...new Set(a.map((x) => up(x.state)).filter(Boolean))] })).sort((a, b) => (a.d < b.d ? 1 : -1));
    const ins = [...group(B.ins, (x) => x.rc || x.ref)].map(([ref, a]) => ({ ref, d: a[0].d, car: pickCar(a), n: a.length }));
    const by = new Map(), at = (c) => { let v = by.get(c.key); if (!v) by.set(c.key, (v = { key: c.key, name: c.name, outs: [], ins: [] })); return v; };
    outs.forEach((l) => l.car.broker || at(l.car).outs.push(l)); ins.forEach((l) => l.car.broker || at(l.car).ins.push(l));
    return (B.trucks = { outs, ins, by });
  }

  function build(raw, orders, master, typeNames, cities) {
    const M = new Map((master || []).map((m) => [up(m.item_number), m]));
    const T = new Map(TYPES.map((t) => [t.group, { ...t, name: (typeNames || {})[t.group] || t.group }]));
    (master || []).forEach((m) => { if (!T.has(m.model_group)) T.set(m.model_group, { key: m.model_group, group: m.model_group, name: (typeNames || {})[m.model_group] || m.model_group, short: m.model_group, art: "utility2", re: null }); });
    const colorIn = (s) => (COLORS.find(([c]) => up(s).endsWith(c)) || [])[0] || "";
    const item = (n) => { const m = M.get(up(n)); return m ? { g: m.model_group, ca: m.ship_to === "California", c: colorIn(m.model || m.model_description) } : { g: "", ca: false, c: "" }; };
    const mk = (o) => { const m = item(o.item); return { ...o, g: m.g, ca: m.ca, color: up(o.color) || m.c }; };

    const inv = raw.inv.map((r) => mk({ id: r[0], sn: up(r[1]), item: r[2], desc: r[3], qty: Number(r[4]) || 1, bay: r[5], rec: r[6], ref: r[7], color: r[8], from: r[9], rc: r[10], wh: r[11] }));
    const all = raw.tx.map((r) => mk({ d: r[0], out: r[1] === "O", id: r[2], sn: up(r[3]), item: r[4], desc: r[5], qty: Number(r[6]) || 1, ref: r[7], color: r[8], made: r[9], rc: r[10], shipper: r[11], to: r[12], car: r[13] }));
    // The saved history keeps every scan, so a load the WMS undid and re-shipped is in there twice. A unit counts once:
    // its last shipment, its first arrival, and no shipment at all if it is on the floor now.
    const here = new Set(inv.map((x) => x.id)), lastOut = new Map(), firstIn = new Map();
    const k = (t) => t.sn || String(t.made || t.id);
    all.forEach((t) => {
      if (t.out) { if (here.has(t.made)) return; const p = lastOut.get(k(t)); if (!p || t.d > p.d || (t.d === p.d && t.id > p.id)) lastOut.set(k(t), t); }
      else { const p = firstIn.get(k(t)); if (!p || t.d < p.d) firstIn.set(k(t), t); }
    });
    const lines = (orders && orders.lines) || [], byRef = group(lines, (l) => refBase(l.arcbest_ref));
    lines.forEach((l) => { if (l.load_id && !byRef.has(up(l.load_id))) byRef.set(up(l.load_id), lines.filter((x) => up(x.load_id) === up(l.load_id))); });
    // loads that shipped before the orders list began: same dealer on a later order (one letter off at most), else config.js > dealerCities
    const known = new Map(); lines.forEach((l) => { const n = plainName(l.dealer); if (n && !known.has(n)) known.set(n, l); });
    const knownList = [...known], same = new Map(), looked = new Map(Object.entries(cities || {}).map(([n, c]) => [plainName(n), c]));
    const byName = (to) => { const n = plainName(to); if (!n) return null; if (!same.has(n)) { const c = looked.get(n), h = known.get(n) || (n.length > 11 && (knownList.find(([x]) => apart(n, x) <= 1) || [])[1]);
      same.set(n, h ? { dealer: h.dealer, city: h.city, state: h.state, zip: h.zip } : c ? { dealer: c[0], city: c[1], state: c[2], zip: "" } : null); } return same.get(n); };
    // units re-scanned onto a load can come through with no carrier: the rest of that load has it
    const carBy = new Map(); all.forEach((t) => { if (t.out && t.car && !(carBy.has(refBase(t.ref)) && broker(t.car))) carBy.set(refBase(t.ref), t.car); });
    const outs = [...lastOut.values()].map((t) => {
      const o = byRef.get(refBase(t.ref)) || [], hit = o.find((l) => up(l.item_number) === up(t.item)) || o[0], a = firstIn.get(k(t)), w = hit || byName(t.to);
      return { ...t, car: t.car || carBy.get(refBase(t.ref)) || "", dealer: w ? w.dealer : tc(t.to), state: w ? up(w.state) : "", city: w ? w.city : "", zip: w ? w.zip || "" : "", order: hit ? hit.order_no : "", inD: a ? a.d : "", inRef: a ? a.ref : "", inFrom: a ? a.shipper : "" };
    }).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
    const ins = [...firstIn.values()].sort((a, b) => (a.d < b.d ? 1 : -1));
    const open = lines.filter((l) => Number(l.open_qty) > 0).map((l) => { const m = item(l.item_number); return { ...l, n: Number(l.open_qty), g: m.g || l.model_group || "", ca: m.ca, color: m.c || colorIn(l.model) }; });
    const books = (raw.bookings || []).filter((b) => b.day >= raw.today).map((b) => {
      const o = b.dir === "OUT" ? byRef.get(refBase(b.ref)) || [] : [];
      return { ...b, out: b.dir === "OUT", n: sum(o, (l) => l.open_qty), dealer: o[0] ? o[0].dealer : "", where: o[0] ? [o[0].city, o[0].state].filter(Boolean).join(", ") : "" };
    });
    const first = [...ins, ...outs].reduce((a, t) => (!a || t.d < a ? t.d : a), "") || raw.today;
    const dealers = [...new Set([...lines.map((l) => l.dealer), ...outs.map((t) => t.dealer)].filter(Boolean))];
    const inLoads = new Set(ins.map((t) => t.rc)).size;
    return { today: raw.today, first, inv, ins, outs, open, lines, books, types: T, master: M, item, dealers, perIn: inLoads ? ins.length / inLoads : 0,
             uploaded: orders && orders.uploads && orders.uploads[0] ? orders.uploads[0].uploaded_at : null };
  }

  /* ---------- counts by model for a date range (Models tab, and "how fast" questions) ---------- */
  function velocity(B, from, to) {
    const f = from < B.first ? B.first : from, t = to > B.today ? B.today : to, inR = (x) => x.d >= f && x.d <= t;
    const outs = B.outs.filter(inR), ins = B.ins.filter(inR), days = [...new Set(outs.map((x) => x.d))].sort(), nd = days.length;
    const one = (test) => {
      const o = outs.filter(test), h = B.inv.filter(test).length, rate = nd ? o.length / nd : 0;
      return { shipped: o.length, received: ins.filter(test).length, onHand: h, onOrder: sum(B.open.filter(test), (l) => l.n), rate, cover: rate ? h / rate : null, outs: o };
    };
    const models = [...B.types.values()].map((ty) => {
      const m = one((x) => x.g === ty.group), colors = [...new Set([...B.master.values()].filter((i) => i.model_group === ty.group).map((i) => B.item(i.item_number).c))].filter(Boolean)
        .map((c) => ({ c, ...one((x) => x.g === ty.group && x.color === c) }));
      const dim = [...B.master.values()].find((i) => i.model_group === ty.group);
      return { ...ty, ...m, colors, dim };
    });
    const other = outs.filter((x) => !B.types.has(x.g)).length;   // shipped on an item number that isn't on CFMOTO's list
    const cal = []; for (let d = f; d <= t; d = add(d, 1)) cal.push(d);
    return { from: f, to: t, clipped: from < B.first, shipDays: nd, days: cal, models, other, total: outs.length, received: ins.length };
  }

  /* ---------- reading a question ---------- */
  const COMMON = new Set("powersports powersport motorsports motorsport motors motor sports sport cycle cycles atv the and of llc inc co company equipment power center centre outdoors outdoor recreation marine auto group sales service world country river lake city super store shop big all new hot north south east west american america national first four seasons mountain valley county performance ride wild adventure adventures extreme action moto toys implement tractor".split(" "));
  const MON = "january february march april may june july august september october november december".split(" ");
  const WD = "sunday monday tuesday wednesday thursday friday saturday".split(" ");
  function readDates(q, B, ahead) {
    const t = B.today, dow = D(t).getDay(), mon = add(t, -((dow + 6) % 7)); let m;
    if (/\btoday\b/.test(q)) return { from: t, to: t, label: "today" };
    if (/\byesterday\b/.test(q)) return { from: add(t, -1), to: add(t, -1), label: "yesterday" };
    if (/\btomorrow\b/.test(q)) return { from: add(t, 1), to: add(t, 1), label: "tomorrow" };
    if (/\bnext week\b/.test(q)) return { from: add(mon, 7), to: add(mon, 13), label: "next week" };
    if (/\blast week\b/.test(q)) return { from: add(mon, -7), to: add(mon, -1), label: "last week" };
    if (/\bthis week\b/.test(q)) return { from: mon, to: add(mon, 6), label: "this week" };
    if (/\bthis month\b/.test(q)) return { from: t.slice(0, 8) + "01", to: iso(new Date(+t.slice(0, 4), +t.slice(5, 7), 0, 12)), label: "this month" };
    if (/\blast month\b/.test(q)) { const a = new Date(+t.slice(0, 4), +t.slice(5, 7) - 2, 1, 12); return { from: iso(a), to: iso(new Date(a.getFullYear(), a.getMonth() + 1, 0, 12)), label: "last month" }; }
    if ((m = /\b(?:last|past|previous)\s+(\d{1,3})\s+(day|week)s?\b/.exec(q))) { const n = +m[1] * (m[2] === "week" ? 7 : 1); return { from: add(t, 1 - n), to: t, label: `the last ${n} days` }; }
    if ((m = /\bnext\s+(\d{1,2})\s+(day|week)s?\b/.exec(q))) { const n = +m[1] * (m[2] === "week" ? 7 : 1); return { from: t, to: add(t, n), label: `the next ${n} days` }; }
    const one = (y, mo, d) => { const x = new Date(y, mo, d, 12); return x.getMonth() === mo ? iso(x) : null; };
    const yr = (mo, d) => { const y = +t.slice(0, 4), a = one(y, mo, d); if (!a) return null; if (!ahead && a > t) return one(y - 1, mo, d); if (ahead && a < t) return one(y + 1, mo, d); return a; };
    const found = [];
    const re = new RegExp(`\\b(${MON.map((x) => x.slice(0, 3) + `(?:${x.slice(3)})?`).join("|")})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b|\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b`, "g");
    while ((m = re.exec(q))) {
      if (m[1]) { const x = yr(MON.findIndex((z) => z.slice(0, 3) === m[1].slice(0, 3)), +m[2]); if (x) found.push(x); }
      else if (+m[3] >= 1 && +m[3] <= 12) { const x = m[5] ? one(m[5].length === 2 ? 2000 + +m[5] : +m[5], +m[3] - 1, +m[4]) : yr(+m[3] - 1, +m[4]); if (x) found.push(x); }
    }
    if (found.length > 1) { found.sort(); return { from: found[0], to: found[found.length - 1], label: `${fds(found[0])} to ${fds(found[found.length - 1])}` }; }
    if (found.length) { if (/\bsince\b|\bafter\b/.test(q)) return { from: found[0], to: t, label: "since " + fds(found[0]) }; return { from: found[0], to: found[0], label: fdw(found[0]) }; }
    const w = WD.findIndex((x) => new RegExp(`\\b(?:${x}|${x.slice(0, 3)})\\b`).test(q));
    if (w >= 0) { let n = w - dow; if (ahead) { if (n <= 0) n += 7; } else if (n > 0) n -= 7; const x = add(t, n); return { from: x, to: x, label: fdw(x) }; }
    const mo = MON.findIndex((x) => x !== "may" && new RegExp(`\\b(?:${x}|${x.slice(0, 3)})\\b`).test(q));
    if (mo >= 0) { const a = yr(mo, 1); return { from: a, to: iso(new Date(+a.slice(0, 4), mo + 1, 0, 12)), label: fd(a, { month: "long" }) }; }
    return null;
  }
  function readModels(q) {
    const four = /\b(4|four)[\s-]*(door|dr|seat|seater|passenger)s?\b|\bcrew\b/.test(q), two = /\b(2|two)[\s-]*(door|dr|seat|seater|passenger)s?\b/.test(q);
    const u = /\bu-?10\b|\buforce\b|\bhighland\b|\butilit(y|ies)\b|\bxl\b/.test(q), z = /\bz-?10\b|\bz-?10-?4\b|\bz104\b|\bzforce\b|\bsport\b|\bsport models?\b/.test(q);
    let g = [];
    if (TYPES[2].re.test(q)) g.push("Z10 (4 door)");
    else if (z) g.push(...(four ? ["Z10 (4 door)"] : two ? ["Z10 (2 Door)"] : ["Z10 (2 Door)", "Z10 (4 door)"]));
    if (TYPES[0].re.test(q)) g.push("U10 XL Highland");
    else if (u) g.push(...(four ? ["U10 XL Highland"] : two ? ["U10 Highland (2 door)"] : ["U10 Highland (2 door)", "U10 XL Highland"]));
    if (!g.length && (four || two)) g = four ? ["U10 XL Highland", "Z10 (4 door)"] : ["U10 Highland (2 door)", "Z10 (2 Door)"];
    return g;
  }
  function readColors(q) {
    const c = COLORS.filter(([, re]) => re.test(q)).map(([x]) => x);
    if (!c.length && /\bblues?\b/.test(q)) return ["TWILIGHT BLUE", "ZEPHYR BLUE"];
    return c;
  }
  function readDealer(q, B) {
    let best = null; const words = ` ${q.replace(/[^a-z0-9 ]/g, "")} `;
    B.dealers.forEach((d) => {
      const w = d.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean); let n = 0, own = false;
      for (let i = 0; i < w.length && words.includes(` ${w.slice(0, i + 1).join(" ")} `); i++) { n = i + 1; if (w[i].length > 3 && !COMMON.has(w[i])) own = true; }
      const ok = own || n >= 3 || (n >= 2 && n === w.length); if (!ok) return;
      if (!best || n > best.n) best = { n, key: w.slice(0, n).join(" "), names: [d] }; else if (n === best.n && w.slice(0, n).join(" ") === best.key) best.names.push(d);
    });
    if (best) return best.names;
    const dw = q.replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter((x) => x.length > 4 && !COMMON.has(x) && !STOP.has(x));   // a dealer's own word from the middle of its name
    for (const x of dw) { const hit = B.dealers.filter((d) => new RegExp(`\\b${x}\\b`, "i").test(d)); if (hit.length && hit.length <= 6) return hit; }
    return null;
  }
  const STOP = new Set("about after arrive arrived arriving available before black booked california coming count orders order dealer dealers delivered deliver doors enough forest green going hand highland history inbound inventory kanati loads loaded model models month nebula often oldest outbound pending pickup pickups received receive scheduled serial shipped shipping shipment shipments short since still stock there these today tomorrow trailer truck twilight uforce units utility waiting warehouse weigh weight which would yesterday zephyr zforce monday tuesday wednesday thursday friday saturday sunday show please could tell where when what have much many next last week days number color colors shows average velocity longest sitting expect expected".split(" "));
  function readState(raw, q) {
    for (const [a, n] of Object.entries(STATES)) if (new RegExp(`\\b${n.toLowerCase()}\\b`).test(q) && !(n === "Virginia" && /west virginia/.test(q))) return a;
    const m = /\b(?:to|in|for|from)\s+([A-Z]{2})\b/.exec(raw); return m && STATES[m[1]] ? m[1] : null;
  }
  /* serials, 801 / CFM / LD numbers, customer order numbers, control numbers, item numbers */
  function readIds(raw, B) {
    const toks = [...new Set(up(raw).split(/[\s,;?!"']+/).map((x) => x.replace(/^[(#]+|[).:]+$/g, "")).filter((x) => x.length >= 5 && /\d/.test(x) && !/^\d{1,2}\/\d/.test(x)))], hits = [];
    const last = up(raw).match(/\b(?:LAST|ENDS?|ENDING)\b/);
    toks.forEach((t) => {
      const full = (x) => x.sn === t || String(x.id) === t || String(x.made || "") === t, tail = (x) => /^\d{5,}$/.test(t) && x.sn.endsWith(t) || (t.length >= 6 && !/^\d+$/.test(t) && x.sn.includes(t));
      for (const f of last ? [tail, full] : [full, tail]) {
        const u = new Map(); [...B.inv, ...B.outs].filter(f).forEach((x) => u.set(x.sn || x.id, x));
        if (u.size) { hits.push({ kind: "unit", t, list: [...u.values()] }); return; }
      }
      if (B.master.has(t)) { hits.push({ kind: "item", t }); return; }
      const b = refBase(t), ref = (x) => refBase(x.ref) === b || String(x.rc) === t;
      const o = B.outs.filter(ref), i = B.ins.filter(ref), l = B.lines.filter((x) => refBase(x.arcbest_ref) === b || up(x.load_id) === t || up(x.order_no) === t || up(x.order_no).split("-")[0] === t), k = B.books.filter((x) => refBase(x.ref) === b);
      if (o.length || i.length || l.length || k.length) { hits.push({ kind: "load", t, o, i, l, k }); return; }
      if (/^(LCE|[A-HJ-NPR-Z0-9]{17}$)/.test(t) || /^(801\d+|CFM-|LD\d|400\d{5})/.test(t)) hits.push({ kind: "none", t });
    });
    return hits;
  }

  /* ---------- answering ---------- */
  /* what speech-to-text writes for the model names: "you 10", "z ten dash four", "u10 excel" */
  const heard = (q) => q.replace(/\b(?:you|yew|u)[\s-]*(?:10|ten)\b/g, "u10").replace(/\b(?:z|zee|zed)[\s-]*(?:10|ten)\b/g, "z10")
    .replace(/\b(?:home|carl|car|call|karma?|karl)\s+(?:alone|malone)\b/g, "karl malone")
    .replace(/\bu10[\s-]*(?:excel|x[\s.]?l|extra large)\b/g, "u10 xl").replace(/\bz10[\s-]*(?:dash|hyphen)?[\s-]*(?:4|four|for)\b(?=\s*(?:door|seat|\?|$|unit|on|in|are|is|do|does|fit|ship|weigh|order))/g, "z10-4");
  function ask(raw, B, prev, follow) {
    raw = String(raw || "").trim(); let q = " " + raw.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ") + " ";
    q = heard(q);
    const by = [...new Set(B.inv.map((x) => up(x.bay)))].find((b) => /\d/.test(b) && new RegExp(`(^|[^A-Z0-9])${b.replace(/[^A-Z0-9]/g, "\\$&")}([^A-Z0-9]|$)`).test(up(raw)));
    if (by) { const f0 = { g: [], c: [], bay: by }, a = ANSWERS.bay(f0, B); return { ...a, intent: "bay", f: f0, q: raw, read: ["one bay", by] }; }
    const ids = readIds(raw, B);
    if (ids.length > 1) return many(ids, B);
    if (ids.length && ids[0].kind !== "item") return ids[0].kind === "unit" ? unitAnswer(ids[0], B) : ids[0].kind === "load" ? loadAnswer(ids[0], B) : noId(ids[0], B);

    const has = (re) => re.test(q);
    const upcoming = has(/\bcoming\b|\bbooked\b|\bscheduled?\b|\bpick-?ups?\b|\bappointments?\b|\bexpect|\btomorrow\b|\bnext (week|\d)|\bnext (pick|load|truck|inbound|outbound)|\bwill\b|\barriving\b|\bupcoming\b|\bgoing out\b|\bdue\b|\bon the way\b|\b(is|are|'s) (shipping|leaving|going)\b/);
    const T = B.who ? loadsByCarrier(B) : null, cw = T && has(/\bcarriers?\b|\bhaul(s|ed|ing|ers?)?\b|\btruck(ing|ers?)\b|\blanes?\b|\bdedicated\b|\btruck compan/);
    const inDealer = (w) => B.lines.some((l) => up(`${l.dealer} ${l.city}`).includes(w)), nq = ` ${up(q).replace(/&/g, " AND ").replace(/['.]/g, "").replace(/[^A-Z0-9]+/g, " ").trim()} `, isState = (w) => Object.values(STATES).some((s) => up(s) === w);
    const cars = T ? [...T.by.values()].filter((c) => { const w = words(c.name); while (cw && w.length > 1 && PLAIN.has(w[w.length - 1])) w.pop(); if (cw && isState(w.join(" "))) return nq.includes(` ${up(c.name)} `); const t = (cw ? w.join(" ") : up(c.name).replace(/['.]/g, "").replace(/[^A-Z0-9]+/g, " ").trim()); return t.length > 2 && nq.includes(` ${t} `) && (cw || t.includes(" ") || (t.length > 3 && !inDealer(t))); }) : [];
    let intent = cw || cars.length ? "carrier" : has(/\b(zero|no|without|0)\b[^?]*\b(inventory|stock|units?|on hand)\b|\bout of( stock)?\b|\bsold out\b/) && !has(/\border|\bship/) ? "out" : has(/\bvelocity\b|\bpace\b|\bhow fast\b|\brates?\b|\bper (ship |shipping |work )?day\b|\brun out\b|\bdays of (stock|supply|inventory)\b|\bbest sell|\bmost popular\b|\btop (model|sell)|\bfastest\b|\bslowest\b|\bships? the most\b|\bmoving\b/) ? "velocity"
      : has(/\bweigh|\bhow (big|long|tall|wide|heavy) (is|are|does)\b|\bdimensions?\b|\bcrate size\b|\bcubes?\b|\bcubic\b/) ? "size"
      : has(/\bfit\b|\bper (truck|trailer|load)\b|\bon (a|one|each) (truck|trailer)\b/) ? "fit"
      : has(/\benough\b|\bshort(age|ages)?\b|\bwaiting (on|for)\b|\bbehind\b|\bback-?order|\bneed(ed)?\b|\bowe\b/) ? "short"
      : has(/\bavailable\b|\bunsold\b|\bnot (ordered|spoken|allocated)\b|\bextra\b/) ? "available"
      : has(/\boldest\b|\blongest\b|\bsitting\b|\baging\b|\bstale\b/) ? "oldest"
      : has(/\bhow long\b.*\b(stay|sit|here|take|turn)|\bturn ?(time|around)?\b|\bdwell\b|\baverage days\b/) ? "dwell"
      : has(/\b(who|which dealers?|what dealers?|top dealers?|dealers? .*most|which states?|what states?|top states?)\b/) && !has(/\bwait|\bhold\b|\border/) ? "who"
      : has(/\bhappened\b|\bwent on\b|\brecap\b|\bsummary\b/) ? "day"
      : has(/\b(any|have|many|got)\b.*\bleft\b/) && !readDates(q, B, false) ? "onhand"
      : has(/\borders?\b|\bordered\b|\bon hold\b|\bpending\b|\ballocated\b/) && !(upcoming && has(/\bpick-?ups?\b/)) ? "orders"
      : upcoming ? "upcoming"
      : has(/\breceived?\b|\barrived?\b|\bcame in\b|\binbound\b|\bunloaded?\b|\bcome in\b|\bget in\b|\bgot in\b/) ? "received"
      : has(/\bship(ped|ments?|s|ping)?\b|\bsent\b|\bsend\b|\bleft\b|\boutbound\b|\bdeliver|\bwent\b|\bgo out\b|\bgone out\b/) ? "shipped"
      : has(/\bbays?\b|\bwhere\b/) ? "where"
      : has(/\bon hand\b|\bin stock\b|\bstock\b|\bhave\b|\binventory\b|\bhow many\b|\bstill\b|\bon the floor\b|\bleft\b|\bgot\b/) ? "onhand" : null;
    const f = { g: ids.length ? [] : readModels(q), c: readColors(q), item: ids.length ? ids[0].t : null };
    if (f.g.length && f.c.length > 1) { const own = f.c.filter((c) => [...B.master.values()].some((m) => { const i = B.item(m.item_number); return f.g.includes(i.g) && i.c === c; })); if (own.length) f.c = own; }   // "U10 in blue" is Twilight; Zephyr only comes on the Z10
    f.cars = cars.length ? cars.map((c) => c.key) : null; if (intent === "carrier") f.lane = has(/\blanes?\b|\bdedicated\b/);
    f.dates = readDates(q, B, intent === "upcoming" || (intent === "orders" && upcoming));
    // a carrier's own name isn't a place: "Ohio Trucking", "Phoenix Cargo"
    const cut = (t) => cars.reduce((x, c) => x.replace(new RegExp(c.name.replace(/[^A-Za-z0-9]+/g, "[^A-Za-z0-9]+"), "ig"), " "), t), q1 = cut(q);
    f.dealers = readDealer(q1, B);
    f.state = f.dealers ? null : readState(cut(raw), q1);
    if (f.state === "CA" && !/\b(to|in) california\b|\bcalifornia dealers?\b|\b(to|in) CA\b/.test(q + raw)) { f.state = null; f.ca = true; }
    if (has(/\b(non|not)[ -]california\b|\b49[ -]state\b|\beverywhere\b/)) { f.ca = false; f.state = null; }
    const some = f.g.length || f.c.length || f.item || f.dates || f.dealers || f.state || f.ca != null;
    // "and in black?", "what about last week?", "what do they still have on order?" carry on from the question before
    const cont = /^ (and|what about|how about|same|just|only)\b/.test(q), they = has(/\b(they|them|their|those|these|that one|it)\b/);
    if (prev && prev.f && (follow || cont || they)) {
      const p = prev.f; if (!intent || (cont && intent === "onhand" && !has(/\bon hand\b|\bstock\b/))) intent = prev.intent;
      const doors = !/u-?10|z-?10|uforce|zforce|xl|sport|utilit/.test(q) && f.g.length > 1 ? f.g.filter((g) => p.g.includes(g)) : null; if (doors && doors.length) f.g = doors;
      if (!f.g.length && !f.item) { f.g = p.g; f.item = p.item; } if (!f.c.length) f.c = p.c; if (!f.dates && cont) f.dates = p.dates; if (!f.dealers && !f.state) { f.dealers = p.dealers; f.state = p.state; } if (f.ca == null) f.ca = p.ca;
    }
    if (intent === "day" && !f.dates) f.dates = readDates(" today ", B, false);
    if (!intent) intent = f.dealers || f.state ? "shipped" : f.dates ? "day" : some ? "onhand" : null;
    if (!intent) return { none: true, q: raw };
    if (intent === "onhand" && (f.dealers || f.state)) intent = "shipped";
    const a = ANSWERS[intent](f, B, q); if (a.no) a.say = a.say.replace(/\) and (?=[UZ]10)/g, ") or "); a.intent = intent; a.f = f; a.q = raw; a.read = readBack(intent, f, B); return a;
  }
  const NAMES = { carrier: "outbound carriers", out: "models with none on hand", who: "who received units", bay: "one bay", velocity: "how fast units ship", size: "crate size and weight", fit: "units per trailer", short: "what orders are waiting on", available: "units not on an order", oldest: "longest on the floor", dwell: "days in the building", orders: "open orders",
    upcoming: "booked at the dock", received: "units received", shipped: "units shipped", where: "bays", onhand: "units on hand", day: "one day at the dock" };
  const what = (f, B) => { const n = f.g.map((g) => (B.types.get(g) || {}).name || g); const w = [f.c.map(nice).join(" or "), f.item || n.join(" and "), ].filter(Boolean).join(" "); const x = f.ca === true ? "California-only" : f.ca === false ? "49-state" : ""; return [x, w].filter(Boolean).join(" "); };
  const readBack = (i, f, B) => [NAMES[i], what(f, B), f.dates ? f.dates.label : "", f.dealers ? f.dealers.slice(0, 2).join(", ") + (f.dealers.length > 2 ? ` and ${f.dealers.length - 2} more` : "") : "", f.state ? STATES[f.state] : ""].filter(Boolean);
  const test = (f) => (x) => (!f.g.length || f.g.includes(x.g)) && (!f.c.length || f.c.includes(x.color)) && (!f.item || up(x.item || x.item_number) === f.item) && (f.ca == null || x.ca === f.ca) &&
    (!f.dealers || f.dealers.includes(x.dealer)) && (!f.state || up(x.state) === f.state);
  const inDates = (f) => (x) => !f.dates || ((x.d || x.day) >= f.dates.from && (x.d || x.day) <= f.dates.to);
  const u = (n) => pl(n, "unit");
  const thing = (f, B, n) => { const w = what(f, B); return w ? `${w} ${n === 1 ? "unit" : "units"}` : n === 1 ? "unit" : "units"; };
  const to = (f) => (f.dealers ? ` to ${f.dealers.length > 1 ? f.dealers.length + " matching dealers" : f.dealers[0]}` : f.state ? ` to ${STATES[f.state]}` : "");
  const byModel = (rows, B, n = () => 1) => [...group(rows, (x) => x.g + "|" + x.color)].map(([k, a]) => { const [g, c] = k.split("|"); return { g, c, name: (B.types.get(g) || {}).name || "Not on item list", n: sum(a, n) }; }).sort((a, b) => b.n - a.n);
  const query = (f, B) => { const items = f.item ? [f.item] : [...B.master.values()].filter((m) => { const i = B.item(m.item_number); return test({ ...f, dealers: null, state: null, item: null })({ ...i, g: i.g, color: i.c }); }).map((m) => m.item_number); return items.join("\n"); };
  const dayWord = (f) => (!f.dates ? "" : /^(today|yesterday|tomorrow|this|last|next|since|the)/.test(f.dates.label) ? " " + (/^the (last|next)/.test(f.dates.label) ? "in " : "") + f.dates.label : (f.dates.from === f.dates.to ? " on " : / to /.test(f.dates.label) ? " from " : " in ") + f.dates.label);
  const since = (B) => `since ${fd(B.first)}`;

  const ANSWERS = {
    carrier(f, B, q) {
      const T = loadsByCarrier(B), hit = (l) => l.rows.some((r) => test(f)(r)) && inDates(f)(l) && (!f.cars || f.cars.includes(l.car.key)), ls = T.outs.filter(hit), named = ls.filter((l) => !l.car.broker), by = [...group(named, (l) => l.car.key)].sort((a, b) => b[1].length - a[1].length), tot = f.dates ? dayWord(f) : ` ${since(B)}`, st = (a) => [...new Set(a.flatMap((l) => l.states))];
      const again = /\bmore than once\b|\brepeat|\bregular|\bcommon\b|\bmost\b|\btop\b|\boften\b|\bcame back\b/.test(q || ""), rows = (a) => a.map((l) => [fds(l.d), [...new Set(l.rows.map((r) => r.dealer + (r.state ? `, ${up(r.state)}` : "")))].join("; "), l.n, { ask: l.ref }]);
      if (f.cars) { const n = [...new Set(f.cars.map((k) => T.by.get(k).name))], ins = f.cars.reduce((a, k) => a + T.by.get(k).ins.filter(inDates(f)).length, 0);
        return { big: nf(ls.length), no: !ls.length, say: ls.length ? `${ls.length === 1 ? "load" : "loads"} out on ${n.join(" and ")}${to(f)}${tot}.` : `No loads out on ${n.join(" and ")}${to(f)}${tot}.`, more: [ls.length ? `${u(sum(ls, (l) => l.n))}, to ${st(ls).map((s) => STATES[s] || s).join(", ")}.` : "", ins ? `They also brought ${pl(ins, "load")} in.` : ""].filter(Boolean).join(" "), table: ls.length ? { head: ["Date", "Dealer", "Units", "Load"], num: [2], rows: rows(ls) } : null, go: ls.length ? { label: "See them on the carrier map", carriers: { car: f.cars[0] } } : null, next: ["Which carriers have come more than once?", "Which lanes have the most loads?"] }; }
      if (f.lane && !f.state && !f.dealers) { const L = [...group(ls.flatMap((l) => l.states.map((s) => ({ s, l }))), (x) => x.s)].sort((a, b) => b[1].length - a[1].length), t = L[0];
        return { big: nf(L.length), no: !L.length, say: `states have had loads out of Fort Smith${tot}.`, more: t ? `The busiest is ${STATES[t[0]] || t[0]}, with ${pl(t[1].length, "load")} on ${pl(new Set(t[1].filter((x) => !x.l.car.broker).map((x) => x.l.car.key)).size, "different carrier")}.` : "", table: { head: ["State", "Loads", "Carriers", "Units on order"], num: [1, 2, 3], rows: L.map(([s, a]) => [STATES[s] || s, a.length, new Set(a.filter((x) => !x.l.car.broker).map((x) => x.l.car.key)).size, sum(B.open.filter((o) => up(o.state) === s), (o) => o.n)]) }, go: { label: "See the lanes on the map", carriers: { view: "lane" } }, next: ["Which carriers have come more than once?"], stamp: true }; }
      const show = again && !f.state && !f.dealers ? by.filter(([, a]) => a.length > 1) : by, no = ls.length - named.length;
      return { big: nf(show.length), no: !show.length, say: show === by ? `${show.length === 1 ? "carrier has" : "carriers have"} hauled ${thing(f, B, 2)}${to(f)}${tot}.` : `${show.length === 1 ? "carrier has" : "carriers have"} taken more than one load out${tot}.`, more: [`${pl(ls.length, "load")} in all.`, show.length && show[0][1].length > 1 ? `${show[0][1][0].car.name} took the most: ${nf(show[0][1].length)}.` : show.length ? "No carrier has gone twice." : "", no ? `${pl(no, "load")} went through ${[...new Set(ls.filter((l) => l.car.broker).map((l) => l.car.name))].join(" and ")} with no truck recorded.` : ""].filter(Boolean).join(" "),
        table: show.length ? { head: ["Carrier", "Loads", "To", "Last load"], num: [1], rows: show.map(([, a]) => [a[0].car.name, a.length, st(a).join(", "), fds(a[0].d)]) } : null, go: show.length ? { label: "See this on the carrier map", carriers: f.state ? { st: f.state } : show === by ? {} : { pick: "more" } } : null, next: ["Which carriers have come more than once?", "Which lanes have the most loads?"] };
    },
    out(f, B) {
      const all = [...group([...B.master.values()].map((m) => ({ ...B.item(m.item_number), color: B.item(m.item_number).c })).filter((x) => x.g && test({ ...f, dealers: null, state: null, ca: null })(x)), (x) => x.g + "|" + x.color).keys()].map((k) => { const [g, c] = k.split("|"), is = (x) => x.g === g && x.color === c; return { g, c, h: B.inv.filter(is).length, o: sum(B.open.filter(is), (l) => l.n), last: (B.ins.find(is) || {}).d }; });
      const z = all.filter((x) => !x.h).sort((a, b) => b.o - a.o);
      return { big: nf(z.length), say: z.length ? `of ${nf(all.length)} model and color choices ${z.length === 1 ? "has" : "have"} no units on hand.` : "Every model and color has units on hand.", more: z.length && z[0].o ? `The most wanted is ${(B.types.get(z[0].g) || {}).name} in ${nice(z[0].c)}, with ${u(z[0].o)} on order.` : "",
        table: z.length ? { head: ["Model", "Color", "On order", "Last received"], num: [2], rows: z.map((x) => [(B.types.get(x.g) || {}).name || x.g, nice(x.c), x.o, x.last ? fds(x.last) : "None yet"]) } : null, next: ["What are we short?", "What is arriving next week?"], stamp: true };
    },
    who(f, B, q) {
      const r = B.outs.filter(test(f)).filter(inDates(f)), st = /\bstates?\b/.test(q), rows = [...group(r, (x) => (st ? STATES[x.state] || "Not recorded" : x.dealer || "Not recorded"))].sort((a, b) => b[1].length - a[1].length), t = rows[0];
      return { big: nf(rows.length), say: rows.length ? `${rows.length === 1 ? (st ? "state" : "dealer") : st ? "states" : "dealers"} received ${thing(f, B, 2)}${f.dates ? dayWord(f) : " " + since(B)}.` : `Nothing shipped${f.dates ? dayWord(f) : ""}.`, no: !rows.length, more: t ? `${t[0]} received the most: ${nf(t[1].length)}.` : "",
        table: t ? { head: st ? ["State", "Units", "Last shipped"] : ["Dealer", "State", "Units", "Last shipped"], num: [st ? 1 : 2], rows: rows.map(([k, a]) => (st ? [k, a.length, fds(a[0].d)] : [k, a[0].state, a.length, fds(a[0].d)])) } : null, next: ["What are we short?", "How many shipped last week?"] };
    },
    bay(f, B) {
      const r = B.inv.filter((x) => up(x.bay) === f.bay);
      return { big: nf(r.length), say: `${r.length === 1 ? "unit" : "units"} in bay ${f.bay}.`, no: !r.length, marks: byModel(r, B), table: r.length ? { head: ["Serial number", "Model", "Color", "Arrived"], num: [], rows: r.map((y) => [{ ask: y.sn }, (B.types.get(y.g) || {}).name || y.item, nice(y.color), fds(y.rec)]) } : null, go: { label: "Open the bay map", tab: "baymap" }, next: ["What is the oldest unit here?"] };
    },
    onhand(f, B) {
      const r = B.inv.filter(test(f)), o = sum(B.open.filter(test({ ...f, dealers: null, state: null })), (l) => l.n), sh = B.outs.filter(test(f)).length;
      return { big: nf(r.length), say: r.length ? `${thing(f, B, r.length)} on hand.` : `No ${thing(f, B, 2)} on hand right now.`, no: !r.length,
        more: `${o ? u(o) + " on open orders" : "None on open orders"}. ${nf(sh)} shipped ${since(B)}.`, marks: byModel(r, B), go: r.length ? { label: "See these units", find: query(f, B) } : null,
        next: ["How many are on open orders?", "How many shipped this month?", "What bays are they in?"] };
    },
    orders(f, B, q) {
      let l = B.open.filter(test(f)); const st = /\bhold\b/.test(q || "") ? /hold/i : /\bpending\b/.test(q || "") ? /pend/i : null; if (st) l = l.filter((x) => st.test(x.order_status)); if (f.dates) l = l.filter((x) => x.appt_at && iso(new Date(x.appt_at)) >= f.dates.from && iso(new Date(x.appt_at)) <= f.dates.to);
      const n = sum(l, (x) => x.n), dl = new Set(l.map((x) => x.dealer)).size, od = new Set(l.map((x) => x.order_no || x.arcbest_ref)).size;
      const items = [...group(l, (x) => up(x.item_number))].map(([i, a]) => { const need = sum(B.open.filter((x) => up(x.item_number) === i), (x) => x.n), h = B.inv.filter((x) => up(x.item) === i).length; return { i, n: sum(a, (x) => x.n), need, h }; });
      const sh = sum(items, (x) => Math.max(0, x.need - x.h)), hold = sum(l.filter((x) => /hold/i.test(x.order_status)), (x) => x.n);
      return { big: nf(n), say: n ? `${thing(f, B, n)} on ${pl(od, "open order")} for ${pl(dl, "dealer")}${st ? (st.test("hold") ? ", on hold for inventory" : ", pending") : ""}.` : `No open orders${what(f, B) ? " for " + what(f, B) : ""}${to(f)}${dayWord(f)}.`, no: !n,
        more: n ? `${sh ? `Across every open order, ${items.length > 1 ? "these models need" : "this model and color needs"} ${pl(sh, "more unit")} than we have on hand.` : "Every one is covered by units on hand."}${hold && !st ? ` ${nf(hold)} on hold for inventory.` : ""}` : "",
        table: n ? { head: ["Dealer", "Model", "Units", "Load", "Pickup", "Status"], num: [2], rows: l.slice().sort((a, b) => (a.appt_at || "9") < (b.appt_at || "9") ? -1 : 1).map((x) => [x.dealer + (x.state ? `, ${x.state}` : ""), `${(B.types.get(x.g) || {}).name || x.item_number}, ${nice(x.color)}`, x.n, { ask: x.arcbest_ref }, x.appt_at ? fds(iso(new Date(x.appt_at))) : "Not booked", x.order_status || x.status]) } : null,
        go: n ? { label: "Open the orders page", tab: "orders" } : null, next: ["What are we short?", "How many do we have on hand?", "When are the next pickups?"], stamp: true };
    },
    short(f, B) {
      const rows = [...group(B.open.filter(test({ ...f, dealers: null, state: null })), (x) => up(x.item_number))].map(([i, a]) => { const m = B.item(i), h = B.inv.filter((x) => up(x.item) === i).length, need = sum(a, (x) => x.n); return { i, g: m.g, c: m.c, ca: m.ca, need, h, n: need - h, d: new Set(a.map((x) => x.dealer)).size }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
      const n = sum(rows, (x) => x.n);
      return { big: nf(n), say: n ? `${n === 1 ? "unit is" : "units are"} on order beyond what is on hand${what(f, B) ? ` for ${what(f, B)}` : ""}.` : `Every open order${what(f, B) ? ` for ${what(f, B)}` : ""} is covered by units on hand.`, more: n ? `The biggest gap is ${(B.types.get(rows[0].g) || {}).name || rows[0].i} in ${nice(rows[0].c)}: ${nf(rows[0].need)} ordered, ${nf(rows[0].h)} on hand.` : "",
        table: n ? { head: ["Model", "Color", "Ordered", "On hand", "Still needed", "Dealers"], num: [2, 3, 4, 5], rows: rows.map((x) => [((B.types.get(x.g) || {}).name || x.i) + (x.ca ? ", California only" : ""), nice(x.c), x.need, x.h, x.n, x.d]) } : null,
        next: ["What is arriving Monday?", "Which orders are on hold?"], go: { label: "Open the orders page", tab: "orders" }, stamp: true };
    },
    available(f, B) {
      const items = [...new Set([...B.inv, ...B.open].filter(test({ ...f, dealers: null, state: null })).map((x) => up(x.item || x.item_number)))].map((i) => { const m = B.item(i); return { i, g: m.g, color: m.c, n: Math.max(0, B.inv.filter((x) => up(x.item) === i).length - sum(B.open.filter((x) => up(x.item_number) === i), (x) => x.n)) }; }).filter((x) => x.n);
      const n = sum(items, (x) => x.n);
      return { big: nf(n), say: n ? `${thing(f, B, n)} on hand and not on an open order.` : `No ${thing(f, B, 2)} are free. Every one on hand is on an open order, or there are none here.`, no: !n, marks: byModel(items, B, (x) => x.n), next: ["What are we short?", "How many do we have on hand?"], stamp: true };
    },
    shipped(f, B, q) {
      const r = B.outs.filter(test(f)).filter(inDates(f)), dl = group(r, (x) => x.dealer || "Dealer not recorded"), loads = new Set(r.map((x) => x.rc)).size, op = f.dealers || f.state ? sum(B.open.filter(test(f)), (l) => l.n) : 0;
      const last = r[0], when = /\bwhen\b/.test(q || "");
      const tot = f.dates ? dayWord(f) : ` ${since(B)}`;
      return { big: when && last ? fds(last.d) : nf(r.length), say: r.length ? (when ? `is the last time ${thing(f, B, 2)} shipped${to(f)}. ${u(r.length)} went${tot}.` : `${thing(f, B, r.length)} shipped${to(f)}${tot}.`) : `No ${thing(f, B, 2)} shipped${to(f)}${tot}.`, no: !r.length,
        more: r.length ? `${pl(loads, "load")}, ${pl(dl.size, "dealer")}.${f.dates && f.dates.from === f.dates.to ? "" : ` Last one left ${fdw(last.d)}.`}${op ? ` ${u(op)} still on order.` : ""}` : op ? `${u(op)} on order.` : f.dates && f.dates.from < B.first ? `Records here start ${fd(B.first)}.` : "",
        marks: byModel(r, B), table: r.length ? { head: ["Date", "Dealer", "Units", "Load"], num: [2], rows: [...group(r, (x) => x.d + "|" + refBase(x.ref))].map(([k, a]) => [fds(a[0].d), (a[0].dealer || "Not recorded") + (a[0].state ? `, ${a[0].state}` : ""), a.length, { ask: refBase(a[0].ref) }]) } : null,
        go: r.length && (f.dealers || f.state) ? { label: "See it on the map", map: f.dealers ? { dealers: f.dealers } : { state: f.state } } : null,
        next: f.dealers ? ["What do they still have on order?", "How many shipped last week?"] : ["What about last week?", "Which model ships the most?"] };
    },
    received(f, B) {
      const ff = { ...f, dealers: null, state: null }, r = B.ins.filter(test(ff)).filter(inDates(f)), loads = new Set(r.map((x) => x.rc)).size;
      return { big: nf(r.length), say: r.length ? `${thing(ff, B, r.length)} received${f.dates ? dayWord(f) : " " + since(B)}.` : `No ${thing(ff, B, 2)} received${f.dates ? dayWord(f) : ""}.`, no: !r.length, more: r.length ? `${pl(loads, "load")}. The latest came in ${fdw(r[0].d)}.` : B.ins[0] ? `The latest units came in ${fdw(B.ins[0].d)}.` : "",
        marks: byModel(r, B), table: r.length ? { head: ["Date", "Inbound load", "From", "Units"], num: [3], rows: [...group(r, (x) => x.d + "|" + x.ref)].map(([, a]) => [fds(a[0].d), { ask: a[0].ref }, /^CWS/i.test(a[0].shipper || "") ? "Laredo (CWS)" : tc(a[0].shipper) === "Cfmoto" ? "CFMOTO, Mexico" : tc(a[0].shipper) || "Not recorded", a.length]) } : null, next: ["What is arriving next week?", "How many shipped this week?"] };
    },
    upcoming(f, B, q) {
      const o = /\boutbound\b|\bpick-?ups?\b|\bgoing out\b|\bship|\bleaving\b/.test(q), i = /\binbound\b|\barriv|\bcoming\b|\breceiv/.test(q), both = o === i;
      const r = B.books.filter(inDates(f)).filter((b) => both || (o ? b.out : !b.out)).filter((b) => !f.dealers || f.dealers.includes(b.dealer)).filter((b) => !f.state || b.where.endsWith(f.state));
      const ins = r.filter((b) => !b.out), outs = r.filter((b) => b.out), n = sum(outs, (b) => b.n);
      const bits = []; if (ins.length || (!both && !o)) bits.push(`${pl(ins.length, "load")} arriving`); if (outs.length || (!both && o)) bits.push(`${pl(outs.length, "pickup")}${n ? ` for ${u(n)}` : ""}`);
      return { big: nf(r.length), say: r.length ? `booked at the dock${dayWord(f)}: ${bits.join(" and ")}.` : `Nothing is booked${dayWord(f)}${to(f)}.`, no: !r.length,
        more: ins.length && B.perIn ? `Inbound loads have averaged ${B.perIn.toFixed(1)} units, so expect about ${nf(Math.round(ins.length * B.perIn))} arriving.` : "", table: r.length ? { head: ["Day", "Time", "", "Load", "Dealer", "Units"], num: [5], rows: r.map((b) => [fd(b.day, { weekday: "short", month: "short", day: "numeric" }), clock(b.time), b.out ? "Pickup" : "Arriving", { ask: refBase(b.ref) }, b.dealer ? `${b.dealer}, ${b.where}` : "", b.n || ""]) } : null,
        go: { label: "Open the calendar", tab: "calendar" }, next: ["What are we short?", "How many shipped this week?"] };
    },
    day(f, B) {
      if (f.dates.from > B.today) return ANSWERS.upcoming(f, B, "");
      const s = B.outs.filter(inDates(f)), r = B.ins.filter(inDates(f)), a = ANSWERS.shipped(f, B);
      return { ...a, big: nf(s.length), say: `${s.length === 1 ? "unit" : "units"} shipped and ${nf(r.length)} received${dayWord(f)}.` };
    },
    velocity(f, B) {
      const from = f.dates ? f.dates.from : B.first, end = f.dates ? f.dates.to : B.today, v = velocity(B, from, end), want = v.models.filter((m) => !f.g.length || f.g.includes(m.group));
      const rows = want.map((m) => { const cs = f.c.length ? m.colors.filter((c) => f.c.includes(c.c)) : null; const s = cs ? sum(cs, (c) => c.shipped) : m.shipped, h = cs ? sum(cs, (c) => c.onHand) : m.onHand; return { ...m, s, h, r: v.shipDays ? s / v.shipDays : 0 }; }).sort((a, b) => b.s - a.s);
      const top = rows[0], n = sum(rows, (x) => x.s), rt = v.shipDays ? n / v.shipDays : 0;
      return { big: rt.toFixed(1), say: `${thing(f, B, 2)} ship on an average shipping day.`, more: `${nf(n)} shipped over ${pl(v.shipDays, "shipping day")}, ${fds(v.from)} to ${fds(v.to)}.${rows.length > 1 && top.s ? ` ${top.name} ships the most.` : ""}`,
        table: { head: ["Model", "Shipped", "Per shipping day", "On hand", "Days of stock"], num: [1, 2, 3, 4], rows: rows.map((x) => [x.name, x.s, x.r.toFixed(1), x.h, x.r ? (x.h / x.r).toFixed(1) : ""]) }, go: { label: "Open the models page", tab: "items" }, next: ["What are we short?", "What about the last 7 days?"] };
    },
    size(f, B) {
      const g = f.item ? [B.item(f.item).g] : f.g.length ? f.g : [...B.types.keys()], rows = g.map((x) => { const m = [...B.master.values()].find((i) => i.model_group === x); return m && { m, t: B.types.get(x), cu: m.length_in * m.width_in * m.height_in / 1728 }; }).filter(Boolean);
      const one = rows.length === 1 && rows[0];
      return { big: one ? nf(Math.round(one.m.weight_lb)) + " lb" : nf(rows.length), say: one ? `for one ${one.t.name} in its crate.` : "models, crate size and weight.", more: one ? `${Math.round(one.m.length_in * 10) / 10} x ${Math.round(one.m.width_in * 10) / 10} x ${Math.round(one.m.height_in * 10) / 10} inches, ${nf(Math.round(one.cu))} cubic feet.` : "",
        table: { head: ["Model", "Length (in)", "Width (in)", "Height (in)", "Weight (lb)", "Cubic feet"], num: [1, 2, 3, 4, 5], rows: rows.map((r) => [r.t.name, (+r.m.length_in).toFixed(1), (+r.m.width_in).toFixed(1), (+r.m.height_in).toFixed(1), nf(Math.round(r.m.weight_lb)), nf(Math.round(r.cu))]) }, go: { label: "Plan a load", tab: "tools" }, next: ["How many fit on a truck?"] };
    },
    fit(f, B) {
      const g = f.g.length ? f.g : [...B.types.keys()], rows = g.map((x) => { const m = [...B.master.values()].find((i) => i.model_group === x), full = [...group(B.outs, (o) => o.rc).values()].filter((a) => a.every((o) => o.g === x)).map((a) => a.length); return m && { t: B.types.get(x), n: Math.floor(TRAILER / m.length_in), m, seen: full.filter((n) => n === Math.floor(TRAILER / m.length_in)).length }; }).filter(Boolean);
      const one = rows.length === 1 && rows[0];
      return { big: one ? nf(one.n) : nf(rows.length), say: one ? `${one.t.name} units fit on a 53 foot trailer, end to end.` : "models, and how many fit end to end on a 53 foot trailer.", more: one ? `${nf(Math.round(one.n * one.m.weight_lb))} lb. The crates are too tall to stack.${one.seen ? ` We have shipped ${pl(one.seen, "load")} of exactly ${nf(one.n)}.` : ""}` : "The crates are too tall to stack two high.",
        table: { head: ["Model", "Fit on a 53 ft trailer", "Weight (lb)", "Full loads we have shipped"], num: [1, 2, 3], rows: rows.map((r) => [r.t.name, r.n, nf(Math.round(r.n * r.m.weight_lb)), r.seen || ""]) }, go: { label: "Plan a mixed load", tab: "tools" }, next: ["How much does a Z10-4 weigh?"] };
    },
    oldest(f, B) {
      const r = B.inv.filter(test({ ...f, dealers: null, state: null })).sort((a, b) => (a.rec < b.rec ? -1 : 1)), x = r[0]; if (!x) return { big: "0", no: true, say: `No ${thing(f, B, 2)} on hand.` };
      const days = (d) => Math.round((D(B.today) - D(d)) / 864e5);
      return { big: pl(days(x.rec), "day"), say: `is the longest any ${thing(f, B, 1)} on hand has been here.`, more: `${pl(r.filter((y) => y.rec === x.rec).length, "unit")} arrived ${fdw(x.rec)}.`, table: { head: ["Serial number", "Model", "Color", "Arrived", "Days here", "Bay"], num: [4], rows: r.map((y) => [{ ask: y.sn }, (B.types.get(y.g) || {}).name || y.item, nice(y.color), fds(y.rec), days(y.rec), y.bay]) }, next: ["How long do units usually stay?"] };
    },
    dwell(f, B) {
      const r = B.outs.filter(test(f)).filter(inDates(f)).filter((x) => x.inD), d = r.map((x) => Math.round((D(x.d) - D(x.inD)) / 864e5)).sort((a, b) => a - b); if (!d.length) return { big: "0", no: true, say: "No shipped units match that." };
      const avg = sum(d, (x) => x) / d.length;
      return { big: avg.toFixed(1), say: `days from arrival to shipping, on average${what(f, B) ? `, for ${what(f, B)}` : ""}.`, more: `Half left within ${pl(d[Math.floor((d.length - 1) / 2)], "day")}. Based on ${u(d.length)} shipped${f.dates ? dayWord(f) : " " + since(B)}.`, next: ["What is the oldest unit here?"] };
    },
    where(f, B) {
      const r = B.inv.filter(test({ ...f, dealers: null, state: null })), b = [...group(r, (x) => x.bay)].sort((a, c) => c[1].length - a[1].length);
      return { big: nf(b.length), say: r.length ? `${b.length === 1 ? "bay holds" : "bays hold"} the ${nf(r.length)} ${thing(f, B, r.length)} on hand.` : `No ${thing(f, B, 2)} on hand.`, no: !r.length, table: r.length ? { head: ["Bay", "Units"], num: [1], rows: b.map(([k, a]) => [{ bay: k }, a.length]) } : null, go: { label: "Open the bay map", tab: "baymap" }, next: ["What is the oldest unit here?"] };
    }
  };
  const TRAILER = 630;   // inside length of a 53 ft van, inches. Matches what ships: 4 U10 XL, 5 U10, 4 Z10 (2 door)
  const clock = (t) => { const [h, m] = String(t).split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`; };
  const srcName = (s) => (/^CWS/i.test(s || "") ? "Laredo (CWS)" : up(s) === "CFMOTO" ? "CFMOTO, Mexico" : tc(s));

  function unitAnswer(h, B) {
    if (h.list.length > 1) return { big: nf(h.list.length), say: `units match ${h.t}. Pick one.`, read: ["serial number", h.t], table: { head: ["Serial number", "Model", "Color", "Now"], num: [], rows: h.list.slice(0, 40).map((x) => [{ ask: x.sn }, (B.types.get(x.g) || {}).name || x.item, nice(x.color), x.d ? "Shipped " + fds(x.d) : "In bay " + x.bay]) } };
    const x = h.list[0], here = !x.d, t = B.types.get(x.g), a = here ? null : x, rec = here ? x.rec : a.inD, days = (p, q) => Math.round((D(q) - D(p)) / 864e5);
    const steps = [];
    if (rec) steps.push({ d: rec, h: `Arrived ${fdw(rec)}`, facts: [["From", srcName(here ? x.from : a.inFrom)], ["Inbound load", { ask: here ? x.ref : a.inRef }]] });
    else steps.push({ h: `Arrived before ${fd(B.first)}`, facts: [] });
    if (here) steps.push({ now: true, h: `In bay ${x.bay} today`, facts: [["Days here", nf(days(x.rec, B.today))], ["Control #", x.id]] });
    else steps.push({ d: x.d, out: true, h: `Shipped ${fdw(x.d)}`, facts: [["To", x.dealer ? x.dealer + (x.state ? `, ${x.state}` : "") : "Not recorded"], ["Load", { ask: refBase(x.ref) }], ["Customer order", x.order], ["Carrier", /Arrive|not/i.test(x.car || "") ? tc(x.car) : tc(x.car)], ["Days here", rec ? nf(days(rec, x.d)) : ""]] });
    return { yes: here, no: !here, big: here ? "Here" : "Shipped", say: `${t ? t.name : x.item} in ${nice(x.color)}${here ? `, in bay ${x.bay}.` : `, left ${fdw(x.d)}${x.dealer ? ` for ${x.dealer}` : ""}.`}`, more: `Serial ${x.sn}. Item ${x.item}.`, art: t ? { art: t.art, c: x.color } : null, story: steps, read: ["the history of one unit", x.sn], bol: here ? null : refBase(x.ref), photos: here ? x.ref : x.ref, sn: x.sn, intent: null, next: [] };
  }
  function loadAnswer(h, B) {
    const o = h.o, i = h.i, l = h.l, k = h.k[0], units = o.length ? o : i;
    const tbl = units.length ? { head: ["Serial number", "Model", "Color"], num: [], rows: units.map((x) => [{ ask: x.sn }, (B.types.get(x.g) || {}).name || x.item, nice(x.color)]) }
      : l.length ? { head: ["Order", "Model", "Units", "Status"], num: [2], rows: l.map((x) => { const m = B.item(x.item_number); return [x.order_no, `${(B.types.get(m.g) || {}).name || x.item_number}, ${nice(m.c)}`, Number(x.qty), x.order_status || x.status]; }) } : null;
    const read = ["one load or order", h.t], left = sum(l, (x) => x.open_qty);
    if (o.length) return { no: true, big: "Shipped", say: `${u(o.length)} left ${fdw(o[0].d)}${o[0].dealer ? ` for ${o[0].dealer}${o[0].state ? ", " + o[0].state : ""}` : ""}.`, more: [o[0].order ? `Customer order ${o[0].order}.` : "", o[0].car ? `Carrier: ${tc(o[0].car)}.` : "", left ? `${u(left)} still open on it.` : ""].filter(Boolean).join(" "), table: tbl, read, marks: byModel(o, B), bol: refBase(o[0].ref), photos: o[0].ref };
    if (i.length) { const still = i.filter((x) => B.inv.some((y) => y.sn === x.sn)).length; return { yes: true, big: "Arrived", say: `${u(i.length)} came in ${fdw(i[0].d)} from ${srcName(i[0].shipper) || "an unrecorded shipper"}.`, more: `${nf(still)} still here, ${nf(i.length - still)} shipped.`, table: tbl, read, marks: byModel(i, B), bol: i[0].ref, photos: i[0].ref }; }
    if (l.length) { const s = l.every((x) => !Number(x.open_qty)); return { big: s ? "Shipped" : "Open", say: `${u(sum(l, (x) => x.qty))} for ${l[0].dealer}, ${[l[0].city, l[0].state].filter(Boolean).join(", ")}.`, more: s && l[0].ship_date ? `Left ${fdw(l[0].ship_date)}.` : k ? `Pickup booked ${fdw(k.day)} at ${clock(k.time)}.` : "No pickup booked yet.", table: tbl, read, stamp: true }; }
    return { big: "Booked", say: `${k.out ? "Pickup" : "Arriving"} ${fdw(k.day)} at ${clock(k.time)}.`, more: k.out ? "It isn't on the open-orders list." : "The units show here once the load is received.", read };
  }
  const noId = (h, B) => ({ no: true, big: "Not found", say: `${h.t} isn't in our records.`, more: `We checked units on hand, everything received and shipped ${since(B)}, and open orders.`, read: ["one number", h.t] });
  function many(ids, B) {
    return { big: nf(ids.length), say: "numbers looked up.", read: ["a list of numbers"], table: { head: ["Number", "What we found"], num: [], rows: ids.map((h) => { const a = h.kind === "unit" ? unitAnswer(h, B) : h.kind === "load" ? loadAnswer(h, B) : h.kind === "item" ? { say: `${B.inv.filter((x) => up(x.item) === h.t).length} on hand.` } : noId(h, B); return [h.kind === "none" ? h.t : { ask: h.t }, h.kind === "none" ? "Not in our records" : `${a.big && h.kind !== "item" ? a.big + ". " : ""}${a.say}`]; }) } };
  }

  root.Brain = { build, plainName, loadsByCarrier, carName, ask, velocity, TYPES, COLORS, STATES, TRAILER, nice, iso, add, D, fd, fds, fdw, nf, pl, clock, group, sum, refBase, tc, up };
})(typeof window !== "undefined" ? window : globalThis);
