/* Drawings of the units, side view, in their paint color. These are our own simple illustrations, not CFMOTO's art:
   to use CFMOTO's approved photos instead, list them in config.js > modelPhotos ("Z10-4|ZEPHYR BLUE": "photos/file.jpg"). */
(function () {
  "use strict";
  const PAINT = { "NEBULA BLACK": ["#2A2F33", "#171B1E", "#4A5257"], "FOREST GREEN": ["#3D7048", "#285032", "#5E9569"], "TWILIGHT BLUE": ["#31509A", "#213870", "#5674BD"], "ZEPHYR BLUE": ["#7DB4DE", "#5390BE", "#A9D2EF"], "TT KANATI": ["#8A7A55", "#5F5439", "#A99A73"] };
  let n = 0;
  const wheel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#15191B"/><circle cx="${x}" cy="${y}" r="${r - 1.6}" fill="none" stroke="#31383C" stroke-width="3" stroke-dasharray="5 3.2"/><circle cx="${x}" cy="${y}" r="${r * .56}" fill="#8D989C"/><circle cx="${x}" cy="${y}" r="${r * .46}" fill="#23292C"/>${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M${x} ${y}L${(x + Math.cos(a * Math.PI / 180) * r * .5).toFixed(1)} ${(y + Math.sin(a * Math.PI / 180) * r * .5).toFixed(1)}" stroke="#A9B3B6" stroke-width="3.4"/>`).join("")}<circle cx="${x}" cy="${y}" r="${r * .15}" fill="#D3DADC"/>`;
  const seat = (x, y) => `<path d="M${x} ${y}l-7 -30q-1 -6 5 -6h5q5 0 6 5l4 24h17q6 0 6 7z" fill="#262C2F"/><path d="M${x + 4} ${y - 9}l-5 -20" stroke="#4B555A" stroke-width="2"/>`;

  function utility(doors, P, id) {
    const x = doors === 4 ? 66 : 0, W = 262 + x, f = 208 + x;    // f: front wheel center
    const door = (a) => `<path d="M${a} 72h55l5 34h-60z" fill="${P}"/><path d="M${a} 72h55l5 34h-60z" fill="none" stroke="#0008" stroke-width="1.6"/><path d="M${a + 6} 80h44" stroke="url(#${id}h)" stroke-width="3"/><rect x="${a + 7}" y="87" width="13" height="4" rx="2" fill="#0B0E10"/>`;
    return { W, H: 154, s: `
      <path d="M20 103H${W - 26}v18H30z" fill="#1B2023"/>
      ${doors === 4 ? seat(112, 100) + seat(176, 100) : seat(112, 100)}
      <path d="M${152 + x} 82l-13 -12" stroke="#1B2023" stroke-width="4"/><path d="M${133 + x} 60l10 18" stroke="#30383B" stroke-width="5" stroke-linecap="round"/>
      <path d="M8 66h78v38H16z" fill="${P}"/><path d="M8 66h78v9H9z" fill="url(#${id}h)"/><path d="M14 82h66M15 91h65" stroke="#0005" stroke-width="2"/><path d="M4 63h86" stroke="#14181A" stroke-width="6" stroke-linecap="round"/><path d="M10 63v-9h70v9" fill="none" stroke="#14181A" stroke-width="3.5"/>
      ${door(96)}${doors === 4 ? door(162) : ""}
      <path d="M${157 + x} 69l53 5q22 3 27 15l6 17h-10a27 27 0 0 0 -50 0h-21z" fill="${P}"/><path d="M${159 + x} 70l51 5q19 2 25 12l-76 -8z" fill="url(#${id}h)"/>
      <path d="M${228 + x} 86l10 3 4 9 -10 -2z" fill="#E9F8FF"/><path d="M${236 + x} 104h16q4 0 4 4v8h-22z" fill="#14181A"/>
      <path d="M16 106a27 27 0 0 1 54 0" transform="translate(9 0)" fill="none" stroke="#14181A" stroke-width="7"/><path d="M${f - 27} 106a27 27 0 0 1 54 0" fill="none" stroke="#14181A" stroke-width="7"/>
      <path d="M92 70L99 20M${157 + x} 70L${139 + x} 20${doors === 4 ? "M160 70V20" : ""}" stroke="#14181A" stroke-width="6" stroke-linecap="round"/><path d="M${154 + x} 67L${138 + x} 24h-10l8 43z" fill="#BFE3EC" opacity=".5"/>
      <path d="M88 19q0 -8 9 -8h${45 + x}q8 0 8 8z" fill="#14181A"/><path d="M96 13h${47 + x}" stroke="${P}" stroke-width="3"/>
      ${wheel(52, 121, 27)}${wheel(f, 121, 27)}` };
  }
  function sport(doors, P, id) {
    const x = doors === 4 ? 62 : 0, W = 276 + x, f = 226 + x;
    return { W, H: 148, s: `
      <path d="M46 108L${222 + x} 108" stroke="#1B2023" stroke-width="10"/><path d="M50 112L86 84M${f} 112L${192 + x} 82" stroke="#5C686D" stroke-width="5"/><path d="M58 104L80 80M${f - 8} 104L${196 + x} 80" stroke="#E50052" stroke-width="4" stroke-dasharray="3 2.4"/>
      ${doors === 4 ? seat(112, 101) + seat(172, 101) : seat(118, 101)}
      <path d="M${146 + x} 66l10 15" stroke="#30383B" stroke-width="5" stroke-linecap="round"/>
      <path d="M22 72l58 -12 14 16 -8 28H72a31 31 0 0 0 -46 -14z" fill="${P}"/><path d="M22 72l58 -12 5 6 -58 13z" fill="url(#${id}h)"/><path d="M20 66l26 -12 34 2 -4 6z" fill="#14181A"/>
      <path d="M94 80l${54 + x} -2 14 28H88z" fill="${P}"/><path d="M98 85l${48 + x} -2" stroke="url(#${id}h)" stroke-width="4"/><path d="M96 100l${58 + x} 0 4 8H90z" fill="#14181A"/>${doors === 4 ? `<path d="M158 80l5 26" stroke="#0009" stroke-width="2"/>` : ""}
      <path d="M${150 + x} 70l44 2 54 17 10 13 -14 1a31 31 0 0 0 -50 -6l-14 9h-16z" fill="${P}"/><path d="M${152 + x} 71l42 2 50 15 -30 -3z" fill="url(#${id}h)"/><path d="M${176 + x} 88l22 4 -14 8z" fill="#14181A"/><path d="M${236 + x} 88l14 4 5 8 -12 -3z" fill="#E9F8FF"/>
      <path d="M86 62L104 22H${140 + x}L${172 + x} 70M${doors === 4 ? "158 22L152 78M" : ""}104 22L98 78" fill="none" stroke="#14181A" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M99 19h${43 + x}l6 7H101z" fill="${P}" stroke="#14181A" stroke-width="2.4"/>
      ${wheel(50, 114, 29)}${wheel(f, 114, 29)}` };
  }
  function svg(kind, color, opt) {
    opt = opt || {}; const c = String(color || "").toUpperCase(), P = PAINT[c] || ["#8C9A9D", "#6C797C", "#AEB9BB"], id = "u" + (++n), camo = c === "TT KANATI", fill = camo ? `url(#${id}c)` : `url(#${id}p)`;
    const d = /^sport/.test(kind) ? sport(kind === "sport4" ? 4 : 2, fill, id) : utility(kind === "utility4" ? 4 : 2, fill, id);
    return `<svg class="unit-art" viewBox="0 0 ${d.W} ${d.H}" role="img" aria-label="${opt.label || "Unit drawing"}"><defs>
      <linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P[0]}"/><stop offset="1" stop-color="${P[1]}"/></linearGradient>
      <linearGradient id="${id}h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${P[2]}" stop-opacity="${camo ? .35 : .9}"/><stop offset="1" stop-color="${P[2]}" stop-opacity=".25"/></linearGradient>
      ${camo ? `<pattern id="${id}c" width="46" height="34" patternUnits="userSpaceOnUse"><rect width="46" height="34" fill="#A08F68"/><path d="M0 6q9 -8 18 0t14 3 -4 9 -16 0 -12 -2zM28 24q8 -6 18 0v8q-10 4 -20 -1z" fill="#5E5238"/><path d="M20 0q10 6 22 2l4 7q-9 6 -17 2zM2 23q8 -4 14 2t-4 8H0z" fill="#3F4229"/><path d="M34 14l9 3 -6 5zM14 17l7 4 -8 2z" fill="#CDBE97"/></pattern>` : ""}</defs>
      <ellipse cx="${d.W / 2}" cy="${d.H - 5}" rx="${d.W / 2 - 12}" ry="4" fill="#001A21" opacity=".14"/>${d.s}</svg>`;
  }
  function photo(short, color) { const p = (window.APP_CONFIG && window.APP_CONFIG.modelPhotos) || {}; return p[`${short}|${String(color).toUpperCase()}`] || p[short] || null; }
  /* Small drawings beside a model and color in the app's own words. Decoration only (screen readers skip it), never in print or Excel. */
  const mini = (group, color) => { const t = ((window.Brain || {}).TYPES || []).find((x) => x.group === group); return t ? `<span class="ua${/4$/.test(t.art) ? " long" : ""}" aria-hidden="true">${window.UnitArt.html(t, color, "")}</span>` : ""; };
  const forItem = (item, color) => { const S = (window.App || {}).S, k = String(item || "").toUpperCase(), m = ((S && S.dash && S.dash.item_master) || []).find((x) => String(x.item_number).toUpperCase() === k); if (!m) return "";
    const d = String(m.model || m.model_description || "").toUpperCase(); return mini(m.model_group, color || Object.keys(PAINT).find((c) => d.endsWith(c)) || ""); };
  const mix = (rows) => rows.map((r) => `<span class="uc" title="${String(r.name || "").replace(/"/g, "&quot;")}">${r.g !== undefined ? mini(r.g, r.c) : forItem(r.item, r.c)}<em>${r.n}</em></span>`).join("");
  window.UnitArt = { mini, forItem, mix, svg, html: (t, color, label) => { const p = photo(t.short, color); return p ? `<img class="unit-art" src="${p}" alt="${label || t.name}">` : svg(t.art, color, { label }); },
    swatch: (c) => (String(c).toUpperCase() === "TT KANATI" ? "repeating-linear-gradient(35deg,#6B5B41 0 5px,#A3946F 5px 9px,#4A4A33 9px 13px)" : (PAINT[String(c).toUpperCase()] || ["#8C9A9D"])[0]) };
})();
