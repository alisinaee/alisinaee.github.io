// Everything about the look of the site that can be set. The playground builds its controls
// from this list, and the server checks saved values against it.
import { FACES } from './look.js';

/**
 * @typedef {import('./look.js').Look} Look
 * @typedef {{ key: string, label: string, type: 'range' | 'choice', fallback: any, min?: number, max?: number, step?: number, unit?: string, hint?: string, options?: [string, string][], fonts?: boolean }} Setting
 * @typedef {{ area: string, title: string, open?: boolean, shows?: 'menu' | 'hover', fields: Setting[] }} Part
 * `shows` is for settings that can only be seen in the menu, or only on the row under the pointer.
 */

/** @returns {Setting} */
const range = (/** @type {string} */ key, /** @type {string} */ label, /** @type {number} */ min, /** @type {number} */ max, /** @type {number} */ step, /** @type {string} */ unit, /** @type {number} */ fallback, /** @type {string} */ hint = '') => ({
  key,
  label,
  type: 'range',
  min,
  max,
  step,
  unit,
  fallback,
  ...(hint ? { hint } : {}),
});
/** @returns {Setting} */
const choice = (/** @type {string} */ key, /** @type {string} */ label, /** @type {[string, string][]} */ options, /** @type {string} */ fallback, /** @type {string} */ hint = '') => ({ key, label, type: 'choice', options, fallback, ...(hint ? { hint } : {}) });
/** @returns {Setting} */
const font = (/** @type {string} */ key, /** @type {string} */ label, /** @type {string} */ fallback) => ({ ...choice(key, label, Object.entries(FACES).map(([k, f]) => [k, f.name]), fallback), fonts: true });

/** The last choice for some motions: the site picks one by itself, and another one each time. What it picks from is in site/dynamic.ts. @type {[string, string]} */
const DYNAMIC = ['dynamic', 'Dynamic'];

/** Brightness and opacity of one kind of text. @returns {Setting[]} */
const light = (/** @type {string} */ key, /** @type {number} */ bright, /** @type {number} */ solid) => [
  range(`${key}Light`, 'Brightness', 0, 100, 1, '%', bright, '0 is black, 100 is white.'),
  range(`${key}Solid`, 'Opacity', 10, 100, 1, '%', solid),
];

/** The pages of the playground. */
export const AREAS = /** @type {const} */ (['Glass', 'Boxes', 'Text', 'Rows', 'Motion', 'Simple', 'PDF']);

/** @type {Part[]} */
export const LOOK = [
  {
    area: 'Glass',
    title: 'Warp, whole box',
    open: true,
    fields: [
      range('bulge', 'Bulge', -80, 90, 1, '%', 0, 'Bends the rows across the whole box. Below 0 it caves in.'),
      range('dome', 'Bulge shape', 1, 8, 0.1, '', 2, 'Low bends evenly from the middle. High bends only near the edge.'),
      range('zoom', 'Magnify', 0.6, 3, 0.01, '×', 1),
      range('wave', 'Liquid waves', 0, 80, 1, 'px', 0),
      range('waveSize', 'Wave size', 60, 900, 5, 'px', 300),
      range('waveSpeed', 'Wave speed', 0, 4, 0.05, '×', 1),
      range('twist', 'Twist', -180, 180, 1, '°', 0),
      range('touch', 'Lens under the pointer', 0, 100, 1, '%', 0),
    ],
  },
  {
    area: 'Glass',
    title: 'Edge of the glass',
    open: true,
    fields: [
      range('edge', 'Edge width', 0, 260, 1, 'px', 34),
      range('bend', 'Edge bend', -240, 240, 1, 'px', 80, 'Above 0 the edge shows what lies further inside, like on iOS.'),
      range('curve', 'Edge shape', 1, 6, 0.1, '', 2, 'Low is a slope. High is flat with a steep end.'),
      range('reflect', 'Reflection', 0, 100, 1, '%', 12, 'The edge mirrors what is outside the box.'),
    ],
  },
  {
    area: 'Glass',
    title: 'Rainbow and light spot',
    open: true,
    fields: [
      range('prism', 'Rainbow', 0, 100, 1, '%', 85, 'The edge splits the light into its colours, like a prism.'),
      range('split', 'Width of the rainbow', 0, 100, 1, '%', 0),
      range('spot', 'Light spot', 0, 100, 1, '%', 70, 'Where the light falls on the glass.'),
    ],
  },
  {
    area: 'Glass',
    title: 'Blur',
    open: true,
    fields: [
      range('blur', 'Blur', 0, 50, 0.5, 'px', 8.5, 'Behind the text.'),
      range('rimBlur', 'Blur at the edge', 0, 50, 0.5, 'px', 4),
      range('clear', 'Width of the sharper edge', 0, 260, 1, 'px', 60),
    ],
  },
  {
    area: 'Glass',
    title: 'Light',
    fields: [
      range('rim', 'Edge light', 0, 250, 1, '%', 90),
      range('rimWidth', 'Width of the light', 0.5, 10, 0.1, 'px', 1.3),
      range('gloss', 'Gloss', 0, 100, 1, '%', 18),
      range('lightAngle', 'Light comes from', 0, 360, 1, '°', 325, '0 is the top, 90 the right.'),
      range('spread', 'Length of the light', 0, 100, 1, '%', 55),
      range('far', 'Light on the far side', 0, 100, 1, '%', 70),
      range('follow', 'Follows the pointer', 0, 100, 1, '%', 60),
    ],
  },
  {
    area: 'Glass',
    title: 'Shadow and tint',
    fields: [
      range('shadow', 'Shadow', 0, 80, 1, '%', 80),
      range('shadowSize', 'Shadow size', 0, 160, 1, 'px', 160),
      range('shadowY', 'Shadow drop', -40, 100, 1, 'px', 100),
      range('inner', 'Dark inner edge', 0, 100, 1, '%', 100),
      range('tint', 'Tint, dark to light', -80, 80, 1, '%', -70, '0 is glass without colour.'),
      range('contrast', 'Contrast behind the glass', 0, 200, 1, '%', 100),
    ],
  },
  {
    area: 'Boxes',
    title: 'First box',
    open: true,
    fields: [
      range('heroWidth', 'Width', 30, 100, 1, '%', 70, 'Of the whole screen.'),
      range('heroHeight', 'Height', 0, 100, 1, '%', 0, '0 is as high as its text. The text grows or shrinks with the box.'),
    ],
  },
  {
    area: 'Boxes',
    title: 'Boxes of the sections',
    open: true,
    fields: [
      choice('boxFit', 'Size', [['need', 'As big as needed'], ['full', 'Always full']], 'need', 'As big as needed shows more of the rows behind. Width and height are then the most a box can get. Also on a phone.'),
      range('boxWidth', 'Width', 40, 100, 1, '%', 100, 'Of the whole screen, both boxes together.'),
      range('boxHeight', 'Height', 40, 100, 1, '%', 100),
      range('splitText', 'Left box in About and Contact', 25, 75, 1, '%', 50, 'The other box gets the rest.'),
      range('splitList', 'Left box in Skills and Work', 20, 60, 1, '%', 34),
      range('boxGap', 'Space between the boxes', 6, 48, 2, 'px', 16),
    ],
  },
  {
    area: 'Boxes',
    title: 'On a phone',
    fields: [range('phoneWidth', 'Width of all boxes', 70, 100, 1, '%', 100), range('phoneHeight', 'Height of the sections', 50, 100, 1, '%', 100)],
  },
  {
    area: 'Boxes',
    title: 'Shape',
    open: true,
    fields: [
      range('cardPad', 'Space inside', 16, 64, 2, 'px', 36, 'Between the edge of a box and its text.'),
      range('radius', 'Round corners', 0, 140, 1, 'px', 38),
      range('corner', 'Corner smoothness', 2, 5, 0.1, '', 5, '2 is a circle. Higher is the longer iOS curve.'),
      range('flex', 'Stretch when pulled', 0, 300, 5, '%', 300, 'Grab any box or button and pull it.'),
    ],
  },
  {
    area: 'Boxes',
    title: 'Bar at the top',
    fields: [
      range('barSize', 'Size', 75, 130, 1, '%', 100),
      choice('barWords', 'Buttons', [['words', 'Icons and words'], ['icons', 'Only icons']], 'words'),
    ],
  },
  {
    area: 'Text',
    title: 'Your name in the first box',
    open: true,
    fields: [
      font('headFont', 'Font', 'geist'),
      range('headSize', 'Size', 60, 160, 1, '%', 100),
      range('headWeight', 'Boldness', 200, 900, 10, '', 800),
      range('headSpace', 'Space between letters', -8, 10, 0.5, '%', -3),
      ...light('head', 100, 100),
    ],
  },
  {
    area: 'Text',
    title: 'Titles in the boxes',
    open: true,
    fields: [
      font('titleFont', 'Font', 'google'),
      range('titleSize', 'Size', 60, 200, 1, '%', 100, 'Skills, Work, the name of an app, Email and Phone.'),
      range('titleWeight', 'Boldness', 200, 900, 10, '', 500),
      range('titleSpace', 'Space between letters', -8, 10, 0.5, '%', -2),
      ...light('title', 100, 100),
    ],
  },
  {
    area: 'Text',
    title: 'Words in Skills',
    open: true,
    fields: [range('wordSize', 'Size', 70, 220, 1, '%', 100), range('wordWeight', 'Boldness', 200, 900, 10, '', 480, 'The font is the one of the text.')],
  },
  {
    area: 'Text',
    title: 'Text in the boxes',
    open: true,
    fields: [
      font('textFont', 'Font', 'mona'),
      range('text', 'Size', 70, 160, 1, '%', 100, 'In wide boxes the text also grows by itself until it fills them.'),
      range('textWeight', 'Boldness', 200, 700, 10, '', 460),
      range('textLines', 'Line height', 110, 200, 1, '%', 150),
      ...light('text', 100, 100),
    ],
  },
  {
    area: 'Text',
    title: 'Small labels',
    open: true,
    fields: [range('noteSize', 'Size', 70, 150, 1, '%', 100, 'Names of facts and stores, dates, companies in the lists.'), ...light('note', 100, 92)],
  },
  {
    area: 'Text',
    title: 'Lines and shadow',
    fields: [
      range('lineSolid', 'Opacity of the lines', 0, 100, 1, '%', 34),
      range('halo', 'Soft shadow of the text', 0, 200, 5, '%', 100),
      range('outline', 'Dark outline of the text', 0, 4, 0.1, 'px', 0),
    ],
  },
  {
    area: 'Rows',
    title: 'Big rows',
    open: true,
    fields: [
      font('font', 'Font', 'geist'),
      range('rowWeight', 'Boldness', 200, 900, 10, '', 800),
      range('letters', 'Letter size', 50, 115, 1, '%', 100),
      range('gap', 'Space between words', 40, 300, 5, '%', 100),
      range('rowDim', 'Opacity of the text', 15, 100, 5, '%', 100, 'Fades the letters into their row.'),
    ],
  },
  {
    area: 'Rows',
    title: 'Small rows',
    open: true,
    fields: [
      font('smallFont', 'Font', 'mona'),
      range('weight', 'Boldness', 200, 900, 10, '', 480),
      range('smallLetters', 'Letter size', 50, 130, 1, '%', 100),
      range('small', 'Height of the rows', 12, 100, 1, '%', 25, 'Next to a big row.'),
      range('smallDim', 'Opacity of the text', 15, 100, 5, '%', 100),
    ],
  },
  {
    area: 'Rows',
    title: 'All rows',
    open: true,
    fields: [
      range('rows', 'Number of big rows', 4, 16, 0.1, '', 10),
      range('angle', 'Angle', -75, 75, 1, '°', -28),
      range('white', 'Brightness of white', 30, 100, 1, '%', 98, 'The four rows of the menu have their own.'),
      range('black', 'Brightness of black', 0, 50, 1, '%', 0),
      range('rowIconSize', 'Size of the app icons', 0, 140, 5, '%', 94, '0 hides them.'),
      range('rowIcons', 'Contrast of the app icons', 50, 200, 5, '%', 100),
    ],
  },
  {
    area: 'Rows',
    title: 'Menu',
    shows: 'menu',
    fields: [
      font('menuFont', 'Font', 'geist'),
      range('menuWeight', 'Boldness', 200, 900, 10, '', 800),
      range('menuWhite', 'Brightness of white', 30, 100, 1, '%', 98, 'Of the four menu rows.'),
      range('menuBlack', 'Brightness of black', 0, 50, 1, '%', 0),
      range('menuHeight', 'Height of the menu rows', 50, 150, 2, '%', 100),
      range('menuOuterHeight', 'Height of the other rows', 20, 120, 2, '%', 50, 'Above and below the menu.'),
      range('menuOuterFade', 'Opacity of the other rows', 0, 100, 2, '%', 100),
      range('menuOuterShade', 'Brightness of the other rows', 0, 100, 2, '%', 100),
      choice('menuOuterStyle', 'Colour of the other rows', [['alt', 'Alternating'], ['dark', 'All dark'], ['light', 'All light']], 'alt'),
    ],
  },
  {
    area: 'Rows',
    title: 'Menu: big row on hover',
    open: true,
    shows: 'hover',
    fields: [
      range('grow', 'Size of the big row', 100, 300, 1, '%', 145, 'The row under the pointer. It never gets bigger than the screen has room for.'),
      range('growSpeed', 'Speed', 30, 250, 5, '%', 100),
      range('growBounce', 'Bounce', 0, 80, 1, '%', 22),
      range('growDim', 'Darken the other rows', 0, 90, 1, '%', 0),
    ],
  },
  {
    area: 'Motion',
    title: 'Boxes come in',
    open: true,
    fields: [
      choice(
        'boxIn',
        'How',
        [['condense', 'Condense'], ['fade', 'Fade'], ['rise', 'Rise'], ['drop', 'Fall'], ['slide', 'Slide in'], ['zoom', 'Zoom out'], ['pop', 'Pop'], ['unfold', 'Unfold'], ['stretch', 'Stretch'], DYNAMIC],
        'condense',
      ),
      range('boxSpeed', 'Speed', 30, 250, 5, '%', 100),
      range('boxBounce', 'Bounce', 0, 85, 1, '%', 40),
      range('boxDelay', 'Time between two boxes', 0, 600, 10, 'ms', 70),
      range('float', 'Floating', 0, 24, 0.5, 'px', 0, 'The boxes move gently up and down.'),
    ],
  },
  {
    area: 'Motion',
    title: 'Text comes in',
    open: true,
    fields: [
      choice('textIn', 'How', [['none', 'With its box'], ['fade', 'Fade'], ['rise', 'Rise'], ['slide', 'Slide'], ['blur', 'Sharpen'], ['grow', 'Grow'], DYNAMIC], 'none'),
      range('textStep', 'Time between two lines', 0, 160, 5, 'ms', 40),
      choice('countUp', 'Numbers', [['off', 'Stand still'], ['on', 'Count up']], 'off'),
    ],
  },
  {
    area: 'Motion',
    title: 'Rows change',
    open: true,
    fields: [
      choice('turn', 'How', [['flip', 'Flip'], ['spin', 'Spin'], ['roll', 'Roll'], ['fade', 'Fade'], DYNAMIC], 'flip'),
      choice('turnFrom', 'First', [['near', 'The chosen row'], ['top', 'The top row'], ['bottom', 'The bottom row'], ['random', 'Any row'], DYNAMIC], 'near'),
      range('turnSpeed', 'Speed', 30, 250, 5, '%', 100),
      range('turnStep', 'Time between two rows', 0, 160, 2, 'ms', 34),
    ],
  },
  {
    area: 'Motion',
    title: 'Rows run',
    open: true,
    fields: [
      range('speed', 'Speed', 0, 4, 0.05, '×', 0.45),
      range('sectionSpeed', 'Speed behind the sections', 0, 200, 5, '%', 70),
      range('menuSpeed', 'Speed around the menu', 0, 200, 5, '%', 60),
      choice('flow', 'Direction', [['mixed', 'Against each other'], ['left', 'All to the left'], ['right', 'All to the right'], DYNAMIC], 'mixed'),
      range('breathe', 'Breathing', 0, 100, 1, '%', 0, 'The rows swell and shrink in slow waves.'),
      range('lean', 'Tilt with the pointer', 0, 12, 0.5, '°', 0),
      range('away', 'Move away from the pointer', 0, 80, 1, 'px', 0),
      range('wheel', 'Push by scrolling', 0, 300, 5, '%', 100, 'On the start page.'),
    ],
  },
  {
    area: 'Motion',
    title: 'Glass under the pointer',
    fields: [
      range('hoverShift', 'Follows the pointer', 0, 24, 0.5, 'px', 3.5),
      range('hoverScale', 'Swells', 0, 6, 0.1, '%', 0.6),
      range('hoverGlow', 'Light', 0, 60, 1, '%', 10),
      range('hoverLens', 'Bends', 0, 80, 1, '%', 14),
      range('lightSpin', 'Edge light goes round', 0, 90, 1, '°/s', 0),
    ],
  },
  {
    area: 'Simple',
    title: 'Simple mode',
    open: true,
    fields: [
      choice('simplePaper', 'Colours', [['auto', 'Like the device'], ['light', 'Light'], ['dark', 'Dark']], 'auto', 'Visitors can also change it on the page.'),
      font('simpleHead', 'Font of the headings', 'geist'),
      font('simpleFont', 'Font of the text', 'mona'),
      range('simpleSize', 'Text size', 80, 150, 1, '%', 100),
      range('simpleWidth', 'Width of the page', 40, 100, 1, '%', 64, 'Of the whole screen. On a phone it is always full.'),
      range('simpleInk', 'Strength of the text', 50, 100, 1, '%', 92, 'Lower is softer.'),
    ],
  },
  {
    area: 'PDF',
    title: 'PDF résumé',
    open: true,
    fields: [
      choice('pdfFrom', 'The PDF button gives', [['data', 'A PDF made from my data'], ['file', 'The file I uploaded']], 'data', 'Your own file is under Profile.'),
      choice('pdfTop', 'Top of the first page', [['dark', 'Black'], ['light', 'White']], 'dark'),
      choice('pdfPhoto', 'Photo', [['on', 'With photo'], ['off', 'Without']], 'on'),
      font('pdfHead', 'Font of the headings', 'geist'),
      font('pdfFont', 'Font of the text', 'mona'),
      range('pdfSize', 'Text size', 80, 125, 1, '%', 100),
      range('pdfInk', 'Strength of the text', 50, 100, 1, '%', 90, 'Lower is softer.'),
      range('pdfMargin', 'Edge of the paper', 8, 24, 1, 'mm', 12),
    ],
  },
];

/** @type {Setting[]} */
export const SETTINGS = LOOK.flatMap((p) => p.fields);

/** @type {Look} */
export const DEFAULT_LOOK = /** @type {any} */ (Object.fromEntries(SETTINGS.map((f) => [f.key, f.fallback])));

/**
 * A look from before some settings were split up or got another unit, with the new ones
 * filled in so that it stays the same. @param {any} look @returns {any}
 */
export const upgradeLook = (look) => {
  if (!look || typeof look !== 'object') return look;
  const { cardWidth, fill, font: big, white, black, headLight, headSolid } = look;
  return {
    ...(cardWidth ? { heroWidth: Math.round(cardWidth / 14.4) } : {}),
    ...(fill ? { boxWidth: fill, boxHeight: fill } : {}),
    ...(big ? { headFont: big, menuFont: big } : {}),
    ...(white === undefined ? {} : { menuWhite: white }),
    ...(black === undefined ? {} : { menuBlack: black }),
    // The titles in the boxes have a font of their own now. Only their colour is the one they had.
    ...(headLight === undefined ? {} : { titleLight: headLight }),
    ...(headSolid === undefined ? {} : { titleSolid: headSolid }),
    ...look,
  };
};

const keysOf = (/** @type {string} */ area) => LOOK.filter((p) => p.area === area).flatMap((p) => p.fields.map((f) => f.key));
const only = (/** @type {string[]} */ keys, /** @type {any} */ from) => Object.fromEntries(keys.map((k) => [k, from[k]]));

/** Glass without a tint, bent a little across the whole box. The named looks differ from this one. @type {Partial<Look>} */
const PLAIN = { bulge: 46, zoom: 1.08, touch: 25, edge: 36, bend: 62, blur: 24, rimBlur: 4.5, clear: 34, shadow: 22, shadowSize: 50, shadowY: 18, inner: 22, tint: 0, outline: 0 };
/** Two fonts that go well together: one for the headings and big rows, one for the text. @returns {Partial<Look>} */
const pair = (/** @type {string} */ head, /** @type {string} */ text, bold = 800) => ({
  headFont: head,
  titleFont: head,
  font: head,
  menuFont: head,
  simpleHead: head,
  pdfHead: head,
  textFont: text,
  smallFont: text,
  simpleFont: text,
  pdfFont: text,
  headWeight: bold,
  rowWeight: bold,
  menuWeight: bold,
});

/**
 * Places to start from, for each page of the playground. They only change that page:
 * everything they do not name gets its usual value, and all other pages stay.
 * @type {Record<string, { title: string, hint?: string, keys: string[], list: [string, Partial<Look>][] }>}
 */
export const PRESETS = {
  Glass: {
    title: 'Start from',
    keys: [...keysOf('Glass'), 'halo', 'outline'],
    list: [
      ['Default', {}],
      ['Soft lens', PLAIN],
      ['iOS regular', { ...PLAIN, bulge: 8, zoom: 1, edge: 30, blur: 26, rimBlur: 3, clear: 26, rim: 100, rimWidth: 1.2, touch: 0, prism: 30, spot: 30 }],
      ['iOS clear', { ...PLAIN, bulge: 0, zoom: 1, edge: 34, bend: 80, blur: 3, rimBlur: 0.5, clear: 30, rim: 120, gloss: 26, touch: 0, outline: 1.4, halo: 150, prism: 45, spot: 45 }],
      ['Prism', { ...PLAIN, bulge: 30, dome: 2.4, zoom: 1.12, edge: 84, bend: 130, curve: 2.2, blur: 7, rimBlur: 1.5, clear: 90, rim: 130, gloss: 30, touch: 0, tint: -34, outline: 1, halo: 130, prism: 100, split: 60, spot: 85 }],
      ['Deep lens', { ...PLAIN, bulge: 68, dome: 2.6, zoom: 1.15, edge: 40, bend: 60, blur: 16, rimBlur: 4, clear: 60 }],
      ['Liquid', { ...PLAIN, bulge: 30, wave: 34, waveSize: 320, waveSpeed: 0.8, edge: 40, bend: 60, blur: 14, rimBlur: 4, touch: 50 }],
      ['Droplet', { ...PLAIN, bulge: 80, dome: 3.2, zoom: 1.3, edge: 120, bend: 130, curve: 2.4, blur: 12, rimBlur: 3, clear: 130, gloss: 40, shadow: 34, prism: 45 }],
      ['Frosted', { ...PLAIN, bulge: 12, zoom: 1, edge: 24, bend: 30, blur: 36, rimBlur: 18, clear: 30, gloss: 8, prism: 20, spot: 20 }],
    ],
  },
  Boxes: {
    title: 'Start from',
    keys: ['heroWidth', 'heroHeight', 'boxFit', 'boxWidth', 'boxHeight', 'splitText', 'splitList'],
    list: [
      ['Default', {}],
      ['Full screen', { heroWidth: 100, heroHeight: 100, boxFit: 'full' }],
      ['70 %', { boxFit: 'full', boxWidth: 70, boxHeight: 80 }],
      ['Compact', { heroWidth: 54, boxFit: 'full', boxWidth: 80, boxHeight: 80 }],
      ['More rows', { heroWidth: 46, boxWidth: 62, boxHeight: 72 }],
    ],
  },
  Text: {
    title: 'Pairs of fonts, for the whole site',
    keys: Object.keys(pair('', '')),
    list: [
      ['Geist + Mona Sans', pair('geist', 'mona')],
      ['Inter + Inter', pair('inter', 'inter')],
      ['Google Sans + Google Sans', pair('google', 'google')],
      ['SN Pro + SN Pro', pair('snpro', 'snpro')],
      ['Funnel + Figtree', pair('funnel', 'figtree')],
      ['Bricolage + Hanken', pair('bricolage', 'hanken')],
      ['Host + Onest', pair('host', 'onest')],
      ['Space + Instrument', pair('space', 'instrument')],
      ['Unbounded + Manrope', pair('unbounded', 'manrope')],
      ['Mona Wide + Mona Sans', pair('monawide', 'mona')],
      ['Anton + DM Sans', pair('anton', 'dm')],
      ['Big Shoulders + Jakarta', pair('shoulders', 'jakarta', 900)],
      ['Fraunces + Figtree', pair('fraunces', 'figtree', 700)],
      ['Instrument Serif + Sans', pair('editorial', 'instrument')],
      ['Newsreader + Geist', pair('newsreader', 'geist', 700)],
      ['Geist Mono + Geist', pair('geistmono', 'geist')],
    ],
  },
  Motion: {
    title: 'Start from',
    hint: 'Dynamic picks a new motion each time. Random picks one now and keeps it.',
    keys: keysOf('Motion'),
    list: [
      ['Default', {}],
      ['Calm', { boxIn: 'fade', boxSpeed: 70, boxBounce: 0, turn: 'fade', turnStep: 20, speed: 0.25, hoverShift: 1.5, hoverScale: 0.2 }],
      ['Lively', { boxIn: 'pop', boxBounce: 56, boxDelay: 120, textIn: 'rise', turnStep: 46, speed: 0.7, hoverShift: 6, hoverScale: 1.2, countUp: 'on' }],
      ['Elegant', { boxIn: 'rise', boxSpeed: 80, boxBounce: 14, boxDelay: 110, textIn: 'blur', textStep: 55, turn: 'roll', turnFrom: 'top', turnStep: 30, flow: 'left', speed: 0.35 }],
      ['Show', { boxIn: 'zoom', boxBounce: 45, boxDelay: 140, textIn: 'grow', turn: 'spin', turnSpeed: 80, turnStep: 50, breathe: 40, lean: 3, float: 5, lightSpin: 24, countUp: 'on' }],
      ['Water', { boxIn: 'stretch', boxBounce: 62, boxSpeed: 85, textIn: 'fade', turn: 'roll', turnStep: 40, breathe: 60, float: 8, away: 24, speed: 0.55 }],
      ['Slides', { boxIn: 'slide', boxBounce: 20, boxDelay: 90, textIn: 'slide', turn: 'roll', turnFrom: 'top', flow: 'left' }],
      ['Still', { boxIn: 'fade', boxSpeed: 160, boxBounce: 0, turn: 'fade', turnStep: 0, turnSpeed: 160, speed: 0, sectionSpeed: 0, menuSpeed: 0, hoverShift: 0, hoverScale: 0, hoverLens: 0, wheel: 0 }],
      ['Dynamic', { boxIn: 'dynamic', boxBounce: 44, boxDelay: 120, textIn: 'dynamic', turn: 'dynamic', turnFrom: 'dynamic', turnStep: 44, flow: 'dynamic', countUp: 'on' }],
    ],
  },
};

/** A look with the values of a place to start from. @param {Look} look @param {string} area @param {Partial<Look>} preset @returns {Look} */
export const withPreset = (look, area, preset) => ({ ...look, .../** @type {any} */ (only(PRESETS[area].keys, DEFAULT_LOOK)), ...preset });
