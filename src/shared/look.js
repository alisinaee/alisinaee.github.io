// How the site looks: what the page needs to know about it. The list of all settings is in settings.js.

/**
 * @typedef {{
 *   zoom: number, bulge: number, dome: number, twist: number, wave: number, waveSize: number, waveSpeed: number, touch: number,
 *   edge: number, bend: number, curve: number, reflect: number, split: number, prism: number, spot: number,
 *   blur: number, rimBlur: number, clear: number,
 *   rim: number, rimWidth: number, gloss: number, lightAngle: number, spread: number, far: number, follow: number,
 *   shadow: number, shadowSize: number, shadowY: number, inner: number, tint: number, contrast: number,
 *   heroWidth: number, heroHeight: number, boxFit: string, boxWidth: number, boxHeight: number, splitText: number, splitList: number, phoneWidth: number, phoneHeight: number,
 *   boxGap: number, cardPad: number, radius: number, corner: number, flex: number, barSize: number, barWords: string,
 *   headFont: string, headSize: number, headWeight: number, headSpace: number, headLight: number, headSolid: number,
 *   titleFont: string, titleSize: number, titleWeight: number, titleSpace: number, titleLight: number, titleSolid: number, wordSize: number, wordWeight: number,
 *   textFont: string, text: number, textWeight: number, textLines: number, textLight: number, textSolid: number,
 *   noteSize: number, noteLight: number, noteSolid: number, lineSolid: number, halo: number, outline: number,
 *   font: string, rowWeight: number, letters: number, gap: number, rowDim: number,
 *   smallFont: string, weight: number, smallLetters: number, smallDim: number,
 *   rows: number, small: number, angle: number, white: number, black: number, rowIconSize: number, rowIcons: number,
 *   menuFont: string, menuWeight: number, menuWhite: number, menuBlack: number, menuHeight: number, menuOuterHeight: number, menuOuterFade: number, menuOuterShade: number, menuOuterStyle: string,
 *   grow: number, growSpeed: number, growBounce: number, growDim: number,
 *   boxIn: string, boxSpeed: number, boxBounce: number, boxDelay: number, float: number, textIn: string, textStep: number, countUp: string,
 *   turn: string, turnFrom: string, turnSpeed: number, turnStep: number,
 *   speed: number, sectionSpeed: number, menuSpeed: number, flow: string, breathe: number, lean: number, away: number, wheel: number,
 *   hoverShift: number, hoverScale: number, hoverGlow: number, hoverLens: number, lightSpin: number,
 *   simpleHead: string, simpleFont: string, simpleSize: number, simpleWidth: number, simplePaper: string, simpleInk: number,
 *   pdfFrom: string, pdfHead: string, pdfFont: string, pdfSize: number, pdfInk: number, pdfMargin: number, pdfTop: string, pdfPhoto: string
 * }} Look
 */

/**
 * The fonts, one file each. A visitor only loads the chosen ones. All have the same letter
 * height, so a change of font keeps the size of the text. `size` makes the headings of all
 * fonts about equally wide, so the same words fit in the same boxes.
 * @type {Record<string, { name: string, kind: string, size: number, thin: number, thick: number }>}
 */
export const FACES = {
  geist: { name: 'Geist', kind: 'Modern', size: 1.058, thin: 100, thick: 900 },
  inter: { name: 'Inter', kind: 'Modern', size: 1.118, thin: 100, thick: 900 },
  google: { name: 'Google Sans', kind: 'Modern', size: 1.045, thin: 100, thick: 900 },
  mona: { name: 'Mona Sans', kind: 'Modern', size: 1.078, thin: 200, thick: 900 },
  figtree: { name: 'Figtree', kind: 'Modern', size: 1.098, thin: 300, thick: 900 },
  onest: { name: 'Onest', kind: 'Modern', size: 1.122, thin: 100, thick: 900 },
  manrope: { name: 'Manrope', kind: 'Modern', size: 1.121, thin: 200, thick: 800 },
  jakarta: { name: 'Plus Jakarta', kind: 'Modern', size: 1.115, thin: 200, thick: 800 },
  instrument: { name: 'Instrument Sans', kind: 'Modern', size: 1.078, thin: 400, thick: 700 },
  dm: { name: 'DM Sans', kind: 'Modern', size: 1.027, thin: 100, thick: 900 },
  hanken: { name: 'Hanken Grotesk', kind: 'Modern', size: 1.11, thin: 100, thick: 900 },
  host: { name: 'Host Grotesk', kind: 'Modern', size: 1.118, thin: 300, thick: 800 },
  funnel: { name: 'Funnel Display', kind: 'Modern', size: 1.054, thin: 300, thick: 800 },
  redhat: { name: 'Red Hat', kind: 'Modern', size: 1.076, thin: 300, thick: 900 },
  urbanist: { name: 'Urbanist', kind: 'Modern', size: 1.107, thin: 100, thick: 900 },
  outfit: { name: 'Outfit', kind: 'Modern', size: 1.044, thin: 100, thick: 900 },
  sora: { name: 'Sora', kind: 'Modern', size: 1.056, thin: 100, thick: 800 },
  lexend: { name: 'Lexend', kind: 'Modern', size: 1.053, thin: 100, thick: 900 },
  space: { name: 'Space Grotesk', kind: 'Modern', size: 1.049, thin: 300, thick: 700 },
  bricolage: { name: 'Bricolage', kind: 'Modern', size: 1.069, thin: 200, thick: 800 },
  unbounded: { name: 'Unbounded', kind: 'Wide', size: 0.921, thin: 200, thick: 900 },
  monawide: { name: 'Mona Wide', kind: 'Wide', size: 0.968, thin: 200, thick: 900 },
  archivo: { name: 'Archivo Wide', kind: 'Wide', size: 0.904, thin: 100, thick: 900 },
  gothic: { name: 'Special Gothic', kind: 'Wide', size: 0.885, thin: 400, thick: 400 },
  syne: { name: 'Syne', kind: 'Wide', size: 0.631, thin: 400, thick: 800 },
  shoulders: { name: 'Big Shoulders', kind: 'Narrow', size: 1.309, thin: 100, thick: 900 },
  anton: { name: 'Anton', kind: 'Narrow', size: 1.489, thin: 400, thick: 400 },
  snpro: { name: 'SN Pro', kind: 'Round', size: 1.08, thin: 200, thick: 900 },
  nunito: { name: 'Nunito', kind: 'Round', size: 1.095, thin: 200, thick: 900 },
  fraunces: { name: 'Fraunces', kind: 'Serif', size: 0.967, thin: 100, thick: 900 },
  newsreader: { name: 'Newsreader', kind: 'Serif', size: 0.98, thin: 200, thick: 800 },
  serif4: { name: 'Source Serif', kind: 'Serif', size: 1.046, thin: 200, thick: 900 },
  editorial: { name: 'Instrument Serif', kind: 'Serif', size: 1.237, thin: 400, thick: 400 },
  geistmono: { name: 'Geist Mono', kind: 'Code', size: 1.016, thin: 100, thick: 900 },
  jetbrains: { name: 'JetBrains Mono', kind: 'Code', size: 1.053, thin: 100, thick: 800 },
};
/** @param {string} key */
export const faceOf = (key) => FACES[key] ?? FACES.geist;
/** @param {string} key */
const known = (key) => (key in FACES ? key : 'geist');
/** The css name of a font. @param {string} key */
export const familyOf = (key) => `Lane ${known(key).replace(/^./, (c) => c.toUpperCase())}`;
/** @param {string} key */
export const fontFile = (key) => `/fonts/lane-${known(key)}.woff2`;
/** The weight a font has that is closest to the wanted one. @param {string} key @param {number} weight */
export const weightOf = (key, weight) => Math.min(Math.max(weight, faceOf(key).thin), faceOf(key).thick);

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

/** A grey between black (0) and white (100), more or less solid. @param {number} light @param {number} [solid] */
export const ink = (light, solid = 100) => {
  const v = Math.round(light * 2.55);
  return `rgb(${v} ${v} ${v}${solid < 100 ? ` / ${solid / 100}` : ''})`;
};
/** Font, weight and size of a heading. @param {string} name @param {string} font @param {number} weight @param {number} size @returns {Record<string, string>} */
export const headVars = (name, font, weight, size) => ({
  [`--${name}`]: `"${familyOf(font)}"`,
  [`--${name}-w`]: String(weightOf(font, weight)),
  [`--${name}-k`]: String(Number(((faceOf(font).size * size) / 100).toFixed(3))),
});

/**
 * What the page needs before the script runs: fonts, sizes and colours of the text, the boxes,
 * the plain glass and the stripes that stand in for the drawing while it loads.
 * @param {Look} look
 */
export const lookVars = (look) => {
  const pair = 100 / look.rows;
  const big = pair / (1 + look.small / 100);
  const from = 50 - big / 2 - pair * Math.floor((50 - big / 2) / pair);
  const grey = (/** @type {number} */ v) => `rgb(${Math.round(v * 2.55)} ${Math.round(v * 2.55)} ${Math.round(v * 2.57)})`;
  const at = (/** @type {number} */ v) => `${v.toFixed(3)}%`;
  const shade = (/** @type {number} */ v) => `rgb(${v < 0 ? '0 0 0' : '255 255 255'} / ${Math.abs(v) / 100})`;
  const part = (/** @type {number} */ v) => String(v / 100);
  const columns = (/** @type {number} */ left, /** @type {string} */ least) => `minmax(${least}, ${left}fr) minmax(0, ${100 - left}fr)`;
  return {
    ...headVars('display', look.headFont, look.headWeight, look.headSize),
    '--display-space': `${look.headSpace / 100}em`,
    '--head-ink': ink(look.headLight, look.headSolid),
    ...headVars('title', look.titleFont, look.titleWeight, look.titleSize),
    '--title-space': `${look.titleSpace / 100}em`,
    '--title-ink': ink(look.titleLight, look.titleSolid),
    '--word-k': part(look.wordSize),
    '--word-w': String(weightOf(look.textFont, look.wordWeight)),
    '--letters': `"${familyOf(look.textFont)}"`,
    '--letters-w': String(look.textWeight),
    '--text': part(look.text),
    '--leading': part(look.textLines),
    '--ink': ink(look.textLight, look.textSolid),
    '--note-k': part(look.noteSize),
    '--ink-2': ink(look.noteLight, look.noteSolid),
    '--line': `rgb(255 255 255 / ${look.lineSolid / 100})`,
    '--halo-k': part(look.halo),
    '--outline': `${look.outline}px`,
    ...headVars('menu', look.menuFont, look.menuWeight, 100),
    // Boxes, as a part of the screen. A height of 0 is as high as the text.
    '--hero-w': part(look.heroWidth),
    '--hero-h': part(look.heroHeight),
    '--box-w': part(look.boxWidth),
    '--box-h': part(look.boxHeight),
    '--phone-w': part(look.phoneWidth),
    '--phone-h': part(look.phoneHeight),
    '--split-text': columns(look.splitText, '0'),
    '--split-list': columns(look.splitList, '280px'),
    '--pane-gap': `${look.boxGap}px`,
    '--box-pad': `${look.cardPad}px`,
    '--round': `${look.radius}px`,
    '--bar-k': part(look.barSize),
    // The same glass, as far as the browser can draw it by itself: while it loads, and without WebGL.
    '--glass': shade(look.tint),
    '--glass-blur': `${look.blur}px`,
    '--glass-shadow': `0 ${look.shadowY}px ${look.shadowSize}px ${shade(-look.shadow)}`,
    '--angle': `${look.angle}deg`,
    '--rows': `repeating-linear-gradient(${180 + look.angle}deg, ${grey(look.black)} ${at(from)} ${at(from + big)}, ${grey(look.white)} ${at(from + big)} ${at(from + pair)})`,
  };
};

/** Variables as a rule for the first paint. It outranks the values in the stylesheet. @param {Record<string, string>} vars */
export const rootCss = (vars) =>
  `html:root{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(';')}}`;
/** @param {Look} look */
export const lookCss = (look) => rootCss(lookVars(look));
