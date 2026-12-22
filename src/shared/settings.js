// Everything about the glass and the rows that can be set. The playground builds its sliders
// from this list, and the server checks saved values against it.
import { FACES } from './look.js';

/**
 * @typedef {import('./look.js').Look} Look
 * @typedef {{ key: string, label: string, type: 'range' | 'choice', fallback: any, min?: number, max?: number, step?: number, unit?: string, hint?: string, options?: [string, string][] }} Setting
 * @typedef {{ title: string, open?: boolean, fields: Setting[] }} Part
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

/** @type {Part[]} */
export const LOOK = [
  {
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
    title: 'Edge of the glass',
    open: true,
    fields: [
      range('edge', 'Edge width', 0, 260, 1, 'px', 34),
      range('bend', 'Edge bend', -240, 240, 1, 'px', 80, 'Above 0 the edge shows what lies further inside, like on iOS.'),
      range('curve', 'Edge shape', 1, 6, 0.1, '', 2, 'Low is a slope. High is flat with a steep end.'),
      range('reflect', 'Reflection', 0, 100, 1, '%', 12, 'The edge mirrors what is outside the box.'),
      range('split', 'Colour split', 0, 100, 1, '%', 0, 'Rainbow at the edge, like a prism.'),
    ],
  },
  {
    title: 'Blur',
    open: true,
    fields: [
      range('blur', 'Blur', 0, 50, 0.5, 'px', 8.5, 'Behind the text.'),
      range('rimBlur', 'Blur at the edge', 0, 50, 0.5, 'px', 4),
      range('clear', 'Width of the sharper edge', 0, 260, 1, 'px', 60),
    ],
  },
  {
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
    title: 'Boxes',
    fields: [
      range('cardWidth', 'Width of the first box', 320, 1280, 10, 'px', 780, 'On a laptop. It grows on larger screens.'),
      range('fill', 'Size of the section boxes', 60, 100, 1, '%', 100),
      range('boxGap', 'Space between boxes', 6, 48, 2, 'px', 16, 'Gap between the two glass panels in sections.'),
      range('cardPad', 'Inner padding', 16, 64, 2, 'px', 36, 'Space inside the glass boxes around the text.'),
      range('radius', 'Round corners', 0, 140, 1, 'px', 38),
      range('corner', 'Corner smoothness', 2, 5, 0.1, '', 5, '2 is a circle. Higher is the longer iOS curve.'),
      range('flex', 'Stretch when pulled', 0, 300, 5, '%', 300, 'Grab any box or button and pull it.'),
    ],
  },
  {
    title: 'Hover & motion',
    fields: [
      range('hoverShift', 'Glass hover drift', 0, 12, 0.5, 'px', 3.5, 'How far a glass box gently follows the pointer on hover.'),
      range('hoverScale', 'Glass hover swell', 0, 3, 0.1, '%', 0.6, 'How much a glass box breathes up on hover.'),
      range('hoverGlow', 'Glass hover light', 0, 40, 1, '%', 10, 'Soft light inside the glass under the pointer.'),
      range('hoverLens', 'Glass hover bend', 0, 60, 1, '%', 14, 'Gentle liquid refraction under the pointer while hovering.'),
      range('sectionSpeed', 'Section row speed', 0, 200, 5, '%', 70, 'How fast the rows move behind open sections.'),
    ],
  },
  {
    title: 'Text in the boxes',
    fields: [
      range('text', 'Text size', 80, 140, 1, '%', 100),
      range('halo', 'Soft shadow', 0, 200, 5, '%', 100),
      range('outline', 'Dark outline', 0, 4, 0.1, 'px', 0),
    ],
  },
  {
    title: 'Menu',
    open: true,
    fields: [
      range('menuHeight', 'Menu row height', 50, 150, 2, '%', 100, 'Height of the four main menu rows.'),
      range('grow', 'Hovered menu row', 100, 200, 1, '%', 145, 'How much a menu row grows under the pointer.'),
      range('menuOuterHeight', 'Other rows height', 20, 120, 2, '%', 50, 'Height of the extra rows above and below the menu.'),
      range('menuOuterFade', 'Other rows opacity', 0, 100, 2, '%', 100, 'Fade the extra rows around the menu into the background.'),
      range('menuOuterShade', 'Other rows brightness', 0, 100, 2, '%', 100, 'Darken the extra rows around the menu.'),
      {
        key: 'menuOuterStyle',
        label: 'Other rows colour',
        type: 'choice',
        options: [
          ['alt', 'Alternating'],
          ['dark', 'All dark'],
          ['light', 'All light'],
        ],
        fallback: 'alt',
      },
      range('menuSpeed', 'Other rows speed', 0, 200, 5, '%', 60, 'How fast the extra rows move while the menu is open.'),
    ],
  },
  {
    title: 'Rows',
    fields: [
      { key: 'font', label: 'Font of the big rows', type: 'choice', options: Object.entries(FACES).map(([key, f]) => [key, f.name]), fallback: 'geist' },
      range('letters', 'Letter size', 50, 115, 1, '%', 100),
      range('gap', 'Space between words', 40, 300, 5, '%', 100),
      range('rows', 'Number of big rows', 4, 16, 0.1, '', 10),
      range('small', 'Height of the small rows', 12, 100, 1, '%', 25),
      range('weight', 'Boldness of the small rows', 200, 900, 10, '', 480),
      range('speed', 'Speed', 0, 4, 0.05, '×', 0.45),
      range('angle', 'Angle', -75, 75, 1, '°', -28),
      range('white', 'Brightness of the white rows', 30, 100, 1, '%', 98),
      range('black', 'Brightness of the black rows', 0, 50, 1, '%', 0),
      range('rowDim', 'Row text opacity', 15, 100, 5, '%', 100, 'Fade the moving letters into their row background.'),
      range('smallDim', 'Small rows opacity', 15, 100, 5, '%', 100, 'Fade only the small secondary rows.'),
      range('rowIconSize', 'Row icon size', 0, 140, 5, '%', 94, 'Size of project and experience icons in the rows. 0 hides them.'),
      range('rowIcons', 'Row icon contrast', 50, 200, 5, '%', 100, 'Contrast of the icons in the moving rows.'),
    ],
  },
];

/** @type {Setting[]} */
export const SETTINGS = LOOK.flatMap((p) => p.fields);

/** @type {Look} */
export const DEFAULT_LOOK = /** @type {any} */ (Object.fromEntries(SETTINGS.map((f) => [f.key, f.fallback])));

/** Glass without a tint, bent a little across the whole box. The named looks differ from this one. @type {Partial<Look>} */
const PLAIN = { bulge: 46, zoom: 1.08, touch: 25, edge: 36, bend: 62, blur: 24, rimBlur: 4.5, clear: 34, shadow: 22, shadowSize: 50, shadowY: 18, inner: 22, tint: 0, outline: 0 };

/** Places to start from. Everything that is not named keeps its default value. @type {[string, Partial<Look>][]} */
export const PRESETS = [
  ['Default', {}],
  ['Soft lens', PLAIN],
  ['iOS regular', { ...PLAIN, bulge: 8, zoom: 1, edge: 30, blur: 26, rimBlur: 3, clear: 26, rim: 100, rimWidth: 1.2, touch: 0 }],
  ['iOS clear', { ...PLAIN, bulge: 0, zoom: 1, edge: 34, bend: 80, blur: 3, rimBlur: 0.5, clear: 30, rim: 120, gloss: 26, touch: 0, outline: 1.4, halo: 150 }],
  ['Deep lens', { ...PLAIN, bulge: 68, dome: 2.6, zoom: 1.15, edge: 40, bend: 60, blur: 16, rimBlur: 4, clear: 60 }],
  ['Liquid', { ...PLAIN, bulge: 30, wave: 34, waveSize: 320, waveSpeed: 0.8, edge: 40, bend: 60, blur: 14, rimBlur: 4, touch: 50 }],
  ['Droplet', { ...PLAIN, bulge: 80, dome: 3.2, zoom: 1.3, edge: 120, bend: 130, curve: 2.4, blur: 12, rimBlur: 3, clear: 130, gloss: 40, shadow: 34 }],
  ['Frosted', { ...PLAIN, bulge: 12, zoom: 1, edge: 24, bend: 30, blur: 36, rimBlur: 18, clear: 30, gloss: 8 }],
];

const STAY = LOOK.filter((p) => ['Rows', 'Menu', 'Boxes', 'Hover & motion'].includes(p.title)).flatMap((p) => p.fields.map((f) => f.key));

/**
 * The glass of a preset on somebody's own rows and boxes, which stay as they are.
 * @param {Look} look @param {Partial<Look>} preset @returns {Look}
 */
export const withPreset = (look, preset) => ({ ...DEFAULT_LOOK, ...Object.fromEntries(STAY.map((k) => [k, /** @type {any} */ (look)[k]])), ...preset });
