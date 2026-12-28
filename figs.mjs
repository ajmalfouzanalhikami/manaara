/* Instructional diagrams: line art of limbs, water, vessels and places.
   No photographs, no bodies, no faces, nothing living. One drawing language for the
   whole site: 64x64 grid, 2px round strokes, currentColor, inline SVG so it inherits
   the page palette and stays a few hundred bytes per figure. */

const wrap = (inner) => `<svg class="fig" viewBox="0 0 64 64" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

const drop = (x, y, s = 1) => `<path transform="translate(${x},${y}) scale(${s})" d="M0 -5c0 3-4 5.5-4 8.5a4 4 0 0 0 8 0c0-3-4-5.5-4-8.5z"/>`;
const ground = `<path d="M6 56h52"/>`;
const arrowUp = (x, y) => `<path d="M${x} ${y}v-12m-4 5 4-5 4 5"/>`;
const head = (cy = 24, r = 11) => `<circle cx="32" cy="${cy}" r="${r}"/>`;
const hand = (x, y, flip = false) => `<g transform="translate(${x},${y})${flip ? ' scale(-1,1)' : ''}"><rect x="0" y="8" width="16" height="16" rx="5"/><path d="M3.5 8V1.5a2.5 2.5 0 0 1 5 0V8M8.5 8V0a2.5 2.5 0 0 1 5 0v8M13.5 8V3a2.5 2.5 0 0 1 5 0v5"/></g>`;
const foot = (x, y, flip = false) => `<g transform="translate(${x},${y})${flip ? ' scale(-1,1)' : ''}"><path d="M6 4c4-2 10-1 12 3 2 4 1 9-2 12-2 2-2 6-2 10 0 5-3 8-7 7-4-1-6-5-6-9 0-5 1-8 2-12 1-3 2-8 3-11z"/><path d="M4 2v4M8 1v3M12 1v3"/></g>`;
const cube = `<path d="M20 28l12-6 12 6v22l-12 6-12-6z"/><path d="M20 28l12 6 12-6M32 34v22"/>`;
const circleArrow = `<path d="M32 16a16 16 0 1 1-11 5"/><path d="M18 15l3 6 6-3"/>`;
const hill = (x, w) => `<path d="M${x} 48c${w * 0.2} -8 ${w * 0.4} -8 ${w * 0.5} -4s${w * 0.3} 6 ${w * 0.5} 4"/>`;
const tent = (x) => `<path d="M${x} 48l8-12 8 12z"/>`;
const pillar = `<rect x="28" y="20" width="8" height="30" rx="2"/>`;
const stone = (x, y) => `<circle cx="${x}" cy="${y}" r="2.2"/>`;
const vessel = (x, y) => `<path d="M${x} ${y}h10l-2 6h-6z"/><path d="M${x + 10} ${y + 1}l6 3-6 3"/>`;
const waterLines = (x, y) => `<path d="M${x} ${y}q4 3 0 6M${x + 6} ${y + 1}q4 3 0 6M${x + 12} ${y}q4 3 0 6"/>`;

const FIG = {
  /* ---- wudu ---- */
  'wudu-palms': wrap(`${hand(8, 22)}${hand(40, 22, true)}${drop(20, 14, .8)}${drop(44, 14, .8)}`),
  'wudu-mouth': wrap(`<path d="M22 26h20a4 4 0 0 1 4 4v6a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8v-6a4 4 0 0 1 4-4z"/>${drop(32, 14, .9)}${drop(40, 18, .6)}`),
  'wudu-nose': wrap(`<path d="M26 16c0 10-4 16-4 22a6 6 0 0 0 12 2"/><path d="M22 38h8"/>${drop(30, 46, .8)}`),
  'wudu-face': wrap(`${head(26, 13)}${drop(20, 18, .7)}${drop(44, 18, .7)}${waterLines(18, 40)}`),
  'wudu-arms': wrap(`<path d="M12 18c0 12 6 18 18 20 8 1 12 4 14 10"/><path d="M20 14c0 12 5 15 14 17 9 2 14 6 16 13"/>${drop(46, 44, .7)}${drop(40, 48, .6)}`),
  'wudu-mash': wrap(`${head(26, 12)}<path d="M20 18c2-7 24-7 24 0"/><path d="M26 14l6-6 6 6"/>`),
  'wudu-ears': wrap(`${head(26, 12)}<path d="M18 20a5 5 0 0 0 0 10M46 20a5 5 0 0 1 0 10"/>${drop(14, 34, .6)}${drop(48, 34, .6)}`),
  'wudu-feet': wrap(`${foot(10, 26)}${foot(34, 26)}${drop(18, 18, .7)}${drop(42, 18, .7)}`),

  /* ---- salah ---- */
  'salah-takbir': wrap(`${head(22, 10)}${hand(6, 26)}${hand(42, 26, true)}${arrowUp(14, 22)}${arrowUp(50, 22)}`),
  'salah-qiyam': wrap(`${ground}<path d="M20 56v-8M44 56v-8"/><rect x="26" y="30" width="12" height="9" rx="3"/><path d="M32 30V18"/>${arrowUp(32, 14)}`),
  'salah-ruku': wrap(`${ground}<path d="M12 34h40"/><rect x="20" y="24" width="10" height="8" rx="3"/><rect x="34" y="24" width="10" height="8" rx="3"/><path d="M56 24a18 18 0 0 0-10-12"/><path d="M46 8l-2 6 6 1"/>`),
  'salah-rise': wrap(`${ground}<path d="M32 44V22"/>${arrowUp(32, 20)}<rect x="24" y="34" width="16" height="8" rx="3"/>`),
  'salah-sujud': wrap(`${ground}<path d="M18 56h10M36 56h10"/><path d="M32 44a8 8 0 0 1 8-8"/><path d="M22 56a10 10 0 0 1 10-10h4"/><path d="M44 34l-4 4 4 4"/>`),
  'salah-sit': wrap(`${ground}<path d="M18 56a10 10 0 0 1 10-10h8a10 10 0 0 1 10 10"/><rect x="24" y="34" width="16" height="7" rx="3"/><path d="M32 34v-8"/>`),
  'salah-sujud2': wrap(`${ground}<path d="M18 56h10M36 56h10"/><path d="M22 56a10 10 0 0 1 10-10h4"/><path d="M44 32l-4 4 4 4M44 40l-4 4 4 4"/>`),
  'salah-rakat2': wrap(`<path d="M32 14a18 18 0 1 1-13 5"/><path d="M16 12l3 7 7-3"/><path d="M28 30h8l-4 8h-8z"/>`),
  'salah-tashahhud': wrap(`${ground}<path d="M18 56a10 10 0 0 1 10-10h8a10 10 0 0 1 10 10"/><rect x="22" y="34" width="14" height="7" rx="3"/><path d="M40 34v-12"/><circle cx="40" cy="20" r="2.4"/>`),
  'salah-salam': wrap(`${head(26, 11)}<path d="M18 26a8 8 0 0 0-6 6"/><path d="M10 30l-2 6 6 1"/><path d="M46 26a8 8 0 0 1 6 6"/><path d="M54 30l2 6-6 1"/>`),

  /* ---- hajj ---- */
  'hajj-ihram': wrap(`<path d="M14 20c8 6 10 14 8 24M30 18c6 8 6 18 4 26"/><path d="M12 46h40"/><path d="M44 22l6 6-6 6"/>`),
  'hajj-tawaf': wrap(`${cube}${circleArrow}`),
  'hajj-sai': wrap(`${ground}${hill(6, 18)}${hill(40, 18)}<path d="M18 44q8-8 16 0" stroke-dasharray="3 4"/><path d="M34 40l6 4-6 4"/>`),
  'hajj-mina': wrap(`${ground}${tent(8)}${tent(24)}${tent(40)}`),
  'hajj-arafat': wrap(`${ground}<path d="M12 48l14-20 8 10 6-6 12 16z"/><path d="M40 22v10"/><circle cx="40" cy="18" r="2.2"/>`),
  'hajj-muzdalifah': wrap(`${ground}<path d="M40 20a8 8 0 1 0 6 12 9 9 0 1 1-6-12z"/><circle cx="16" cy="20" r="1.8"/><circle cx="24" cy="14" r="1.8"/><circle cx="12" cy="32" r="1.8"/>`),
  'hajj-jamarat': wrap(`${ground}${pillar}${stone(16, 24)}${stone(12, 34)}${stone(18, 42)}<path d="M22 26l4 2M20 36l4 2M24 44l4 1"/>`),
  'hajj-tawaf-ifada': wrap(`${cube}${circleArrow}<path d="M48 46l4 4-4 4"/>`),
  'hajj-mina-days': wrap(`${ground}${tent(8)}${tent(26)}${stone(46, 30)}${stone(52, 38)}${stone(46, 46)}`),
  'hajj-tawaf-wada': wrap(`${cube}<path d="M48 34h10M54 29l5 5-5 5"/><path d="M8 50h8"/>`),

  /* ---- ghusl ---- */
  'ghusl-niyyah': wrap(`<circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="3" fill="currentColor"/>`),
  'ghusl-hands': wrap(`${hand(8, 22)}${hand(40, 22, true)}${drop(24, 14, .8)}`),
  'ghusl-wudu': wrap(`${hand(8, 26)}${hand(40, 26, true)}${waterLines(22, 12)}`),
  'ghusl-head3': wrap(`${head(30, 12)}${vessel(38, 8)}${drop(30, 12, .7)}${drop(24, 16, .6)}${drop(36, 16, .6)}`),
  'ghusl-body': wrap(`<path d="M14 22h36"/><path d="M18 22c0 12 4 22 14 26 10-4 14-14 14-26"/><path d="M26 34q6 4 12 0" stroke-dasharray="3 4"/><path d="M44 30l6 4-6 4"/>`),
  'ghusl-feet': wrap(`${foot(12, 24)}${foot(34, 24)}${waterLines(16, 14)}`),

  /* ---- tayammum (kept ready for the page that teaches it) ---- */
  'tayammum-earth': wrap(`${hand(8, 20)}${hand(40, 20, true)}<path d="M10 52h44" stroke-dasharray="2 5"/><path d="M20 40l4-4M32 44l4-4M44 40l4-4"/>`),
  'tayammum-face': wrap(`${head(26, 12)}${hand(20, 34)}<path d="M12 50h40" stroke-dasharray="2 5"/>`),
};

/* The sequence each lesson is drawn in. The builder fails the build when a page's own
   numbered steps and this list do not have the same length, so a diagram can never sit
   against the wrong step or a step go without one. */
export const FIGS_ORDER = {
  wudu: ['wudu-palms', 'wudu-mouth', 'wudu-nose', 'wudu-face', 'wudu-arms', 'wudu-mash', 'wudu-ears', 'wudu-feet'],
  salah: ['salah-takbir', 'salah-qiyam', 'salah-ruku', 'salah-rise', 'salah-sujud', 'salah-sit', 'salah-sujud2', 'salah-rakat2', 'salah-tashahhud', 'salah-salam'],
  hajj: ['hajj-ihram', 'hajj-tawaf', 'hajj-sai', 'hajj-mina', 'hajj-arafat', 'hajj-muzdalifah', 'hajj-jamarat', 'hajj-tawaf-ifada', 'hajj-mina-days', 'hajj-tawaf-wada'],
  ghusl: ['ghusl-niyyah', 'ghusl-hands', 'ghusl-wudu', 'ghusl-head3', 'ghusl-body', 'ghusl-feet'],
  tayammum: ['tayammum-earth', 'tayammum-face'],
};

export function figSvg(name) {
  if (!FIG[name]) throw new Error(`Unknown figure: ${name}`);
  return FIG[name];
}

export function stepRow(key, items) {
  const order = FIGS_ORDER[key];
  if (!order) throw new Error(`Unknown figure sequence: ${key}`);
  if (order.length !== items.length) throw new Error(`Figure sequence "${key}" has ${order.length} drawings but the page gives ${items.length} steps`);
  return `<ol class="figrow">${items.map((label, i) => `<li><span class="fig-cell">${figSvg(order[i])}</span><span class="fig-n" aria-hidden="true">${i + 1}</span><p>${label}</p></li>`).join('')}</ol>`;
}
