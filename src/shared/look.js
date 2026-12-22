// How the site looks: what the page needs to know about it. The list of all settings is in settings.js.

/**
 * @typedef {{
 *   zoom: number, bulge: number, dome: number, twist: number, wave: number, waveSize: number, waveSpeed: number, touch: number,
 *   edge: number, bend: number, curve: number, reflect: number, split: number,
 *   blur: number, rimBlur: number, clear: number,
 *   rim: number, rimWidth: number, gloss: number, lightAngle: number, spread: number, far: number, follow: number,
 *   shadow: number, shadowSize: number, shadowY: number, inner: number, tint: number, contrast: number,
 *   cardWidth: number, fill: number, radius: number, corner: number, flex: number, boxGap: number, cardPad: number,
 *   hoverShift: number, hoverScale: number, hoverGlow: number, hoverLens: number, sectionSpeed: number,
 *   text: number, halo: number, outline: number,
 *   menuHeight: number, menuOuterHeight: number, menuOuterFade: number, menuOuterShade: number, menuOuterStyle: string, menuSpeed: number,
 *   font: string, angle: number, speed: number, rows: number, small: number, weight: number, letters: number, gap: number, white: number, black: number, grow: number,
 *   rowDim: number, smallDim: number, rowIconSize: number, rowIcons: number
 * }} Look
 */

/**
 * Fonts for the big rows and the headings. A visitor only loads the chosen one. Wide ones
 * get smaller headings through `size`, so the same words fit in the same boxes.
 * @type {Record<string, { name: string, family: string, weight: number, file: string, size: number }>}
 */
export const FACES = {
  unbounded: { name: 'Unbounded', family: 'Lane Unbounded', weight: 800, file: 'lane-unbounded', size: 0.85 },
  gothic: { name: 'Special Gothic', family: 'Lane Gothic', weight: 400, file: 'lane-gothic', size: 0.9 },
  archivo: { name: 'Archivo Wide', family: 'Lane Archivo', weight: 850, file: 'lane-archivo', size: 0.88 },
  sora: { name: 'Sora', family: 'Lane Sora', weight: 800, file: 'lane-sora', size: 1.03 },
  geist: { name: 'Geist', family: 'Lane Geist', weight: 800, file: 'lane-geist', size: 1.05 },
  outfit: { name: 'Outfit', family: 'Lane Outfit', weight: 800, file: 'lane-outfit', size: 1.1 },
  bricolage: { name: 'Bricolage', family: 'Lane Bricolage', weight: 800, file: 'lane-bricolage', size: 1.08 },
  syne: { name: 'Syne', family: 'Lane Syne', weight: 800, file: 'lane-syne', size: 0.68 },
  space: { name: 'Space Grotesk', family: 'Lane Space', weight: 700, file: 'lane-space', size: 1.1 },
  mona: { name: 'Mona Sans', family: 'Lane Black', weight: 900, file: 'lane-black', size: 1 },
};
/** @param {string} key */
export const faceOf = (key) => FACES[key] ?? Object.values(FACES)[0];

/**
 * Short 32-bit FNV-1a fingerprint of published content, so stale browser-mode drafts
 * saved before a newer deploy are cleared automatically.
 * @param {unknown} v
 */
export const contentHash = (v) => {
  const s = JSON.stringify(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/**
 * What the page needs before the script runs: sizes, text shadow, the plain glass and the
 * stripes that stand in for the drawing while it loads.
 * @param {Look} look
 */
export const lookVars = (look) => {
  const num = (/** @type {unknown} */ v, /** @type {number} */ fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const pair = 100 / look.rows;
  const big = pair / (1 + look.small / 100);
  const from = 50 - big / 2 - pair * Math.floor((50 - big / 2) / pair);
  const grey = (/** @type {number} */ v) => `rgb(${Math.round(v * 2.55)} ${Math.round(v * 2.55)} ${Math.round(v * 2.57)})`;
  const at = (/** @type {number} */ v) => `${v.toFixed(3)}%`;
  const shade = (/** @type {number} */ v) => `rgb(${v < 0 ? '0 0 0' : '255 255 255'} / ${Math.abs(v) / 100})`;
  const face = faceOf(look.font);
  return {
    '--display': `"${face.family}"`,
    '--display-w': String(face.weight),
    '--display-k': String(face.size),
    // In rem, so the box grows with its text on large screens.
    '--card-w': `${look.cardWidth / 16}rem`,
    '--fill': String(look.fill / 100),
    '--pane-gap': `${num(look.boxGap, 16)}px`,
    '--box-pad': `${num(look.cardPad, 36)}px`,
    '--round': `${look.radius}px`,
    '--text': String(look.text / 100),
    '--halo-k': String(look.halo / 100),
    '--outline': num(look.outline, 0) > 0 ? `${num(look.outline, 0)}px` : '0px',
    // The same glass, as far as the browser can draw it by itself: while it loads, and without WebGL.
    '--glass': shade(look.tint),
    '--glass-blur': `${look.blur}px`,
    '--glass-shadow': `0 ${look.shadowY}px ${look.shadowSize}px ${shade(-look.shadow)}`,
    '--angle': `${look.angle}deg`,
    '--rows': `repeating-linear-gradient(${180 + look.angle}deg, ${grey(look.black)} ${at(from)} ${at(from + big)}, ${grey(look.white)} ${at(from + big)} ${at(from + pair)})`,
  };
};

/** The same as a rule for the first paint. It outranks the values in the stylesheet. @param {Look} look */
export const lookCss = (look) =>
  `html:root{${Object.entries(lookVars(look))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')}}`;
