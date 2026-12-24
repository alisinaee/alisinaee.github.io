// One description of the content. The admin panel builds its form from it and the
// server checks every save against it, so the two can never disagree.
import { SETTINGS, upgradeLook } from './settings.js';

/**
 * @typedef {{
 *   key: string, label: string,
 *   type: 'text'|'long'|'url'|'email'|'month'|'image'|'file'|'tags'|'lines'|'list'|'range'|'choice'|'count',
 *   hint?: string, max?: number, required?: boolean, placeholder?: string,
 *   fields?: Field[], title?: string, noun?: string,
 *   min?: number, step?: number, unit?: string, options?: [string, string][], fallback?: any, half?: boolean, card?: string,
 *   take?: RegExp, wrong?: string, apart?: boolean
 * }} Field
 * `take` finds the part of a text that is needed, and `wrong` says what is wrong when there is none.
 * A field that is `apart` has a place of its own in the admin panel, with help around it.
 * @typedef {{ key: string, label: string, place: string, intro?: string, fields?: Field[], list?: Field }} Group
 */

/** @type {Field[]} */
const link = [
  { key: 'label', label: 'Name', type: 'text', max: 60, half: true },
  { key: 'url', label: 'Address', type: 'url', half: true, placeholder: 'https://' },
];

/** @type {Field[]} */
const market = [
  { key: 'store', label: 'Store', type: 'text', max: 40, half: true, placeholder: 'Café Bazaar, Myket, Google Play…' },
  { key: 'downloads', label: 'Downloads', type: 'text', max: 30, half: true, placeholder: '1.1M+, 500K+, Live…' },
  { key: 'url', label: 'Store address', type: 'url', placeholder: 'https://' },
];

/** A short text with a title. @type {Field[]} */
const note = [
  { key: 'title', label: 'Title', type: 'text', max: 80 },
  { key: 'text', label: 'Text', type: 'long', max: 600 },
];

/** @type {Group[]} */
export const GROUPS = [
  {
    key: 'profile',
    label: 'Profile',
    place: '/',
    intro: 'The glass box on the start page, and the first moving row. The box also shows your current job, your facts from About, and your links.',
    fields: [
      { key: 'photo', label: 'Photo', type: 'image' },
      { key: 'name', label: 'Name', type: 'text', max: 60, required: true },
      { key: 'role', label: 'Role', type: 'text', max: 60, half: true },
      { key: 'role2', label: 'Second role', type: 'text', max: 60, half: true },
      { key: 'phone', card: 'Phone and place', label: 'Phone', type: 'text', max: 30, half: true, placeholder: '+98 …', hint: 'Public. Leave empty to hide it.' },
      { key: 'place', label: 'Location', type: 'text', max: 60, half: true },
      { key: 'intro', card: 'In the first box', label: 'What you do, in one sentence', type: 'long', max: 160 },
      { key: 'skills', label: 'Main skills', type: 'tags', hint: 'Shown in the first box. Separate with commas.' },
      { key: 'status', label: 'Availability', type: 'text', max: 90 },
      { key: 'resume', card: 'Résumé', label: 'Your own résumé file', type: 'file', hint: 'PDF. The site makes one from your data by itself. This one is only used if you choose it in the Playground under PDF.' },
    ],
  },
  {
    key: 'about',
    label: 'About',
    place: '/about',
    fields: [
      { key: 'summary', label: 'About you', type: 'long', max: 2000, hint: 'An empty line starts a new paragraph.' },
      {
        key: 'facts',
        label: 'Facts',
        type: 'list',
        noun: 'fact',
        title: 'label',
        fields: [
          { key: 'label', label: 'Label', type: 'text', max: 40, half: true },
          { key: 'value', label: 'Value', type: 'text', max: 160, half: true },
        ],
      },
      { key: 'servicesTitle', label: 'Heading of the second box', type: 'text', max: 60 },
      {
        key: 'services',
        label: 'Services',
        type: 'list',
        noun: 'service',
        title: 'title',
        fields: [
          { key: 'title', label: 'Title', type: 'text', max: 80 },
          { key: 'text', label: 'Description', type: 'long', max: 400 },
        ],
      },
      {
        key: 'more',
        label: 'More parts of the second box',
        type: 'list',
        noun: 'part',
        title: 'title',
        fields: [
          { key: 'title', label: 'Title', type: 'text', max: 40, hint: 'Short. It is the word on the button above the box.' },
          { key: 'items', label: 'Points', type: 'list', noun: 'point', title: 'title', fields: note },
        ],
      },
    ],
  },
  {
    key: 'skills',
    label: 'Skills',
    place: '/skills',
    list: {
      key: 'skills',
      label: 'Skill groups',
      type: 'list',
      noun: 'group',
      title: 'name',
      fields: [
        { key: 'name', label: 'Group', type: 'text', max: 60, half: true },
        { key: 'note', label: 'Level', type: 'text', max: 40, half: true },
        { key: 'items', label: 'Skills', type: 'tags', hint: 'Separate with commas.' },
      ],
    },
  },
  {
    key: 'experience',
    label: 'Experience',
    place: '/experience',
    list: {
      key: 'experience',
      label: 'Products and jobs',
      type: 'list',
      noun: 'job',
      title: 'name',
      fields: [
        { key: 'icon', label: 'Icon', type: 'image' },
        { key: 'name', label: 'Product', type: 'text', max: 60, required: true, half: true },
        { key: 'company', label: 'Company', type: 'text', max: 100, half: true, hint: 'Shown in the companies row.' },
        { key: 'role', label: 'Role', type: 'text', max: 80, half: true },
        { key: 'type', label: 'Kind of job', type: 'text', max: 40, half: true, placeholder: 'Full-time, freelance, project…' },
        { key: 'place', label: 'Location', type: 'text', max: 60, half: true },
        { key: 'platforms', label: 'Platforms', type: 'tags', half: true, hint: 'Separate with commas.' },
        { key: 'start', label: 'From', type: 'month', half: true },
        { key: 'end', label: 'Until', type: 'month', half: true, hint: 'Leave empty if you still work there.' },
        { key: 'what', label: 'What it is, for search results', type: 'text', max: 60, placeholder: 'Banking app in Flutter', hint: 'Stands behind the name. Use the words that people search for.' },
        { key: 'summary', label: 'Summary', type: 'long', max: 900 },
        { key: 'points', label: 'Highlights', type: 'lines', hint: 'One per line.' },
        { key: 'stack', label: 'Stack', type: 'tags', hint: 'Separate with commas.' },
        { key: 'details', label: 'More details', type: 'list', noun: 'detail', title: 'title', fields: note },
        { key: 'markets', label: 'App markets', type: 'list', noun: 'market', title: 'store', fields: market },
        { key: 'links', label: 'Links', type: 'list', noun: 'link', title: 'label', fields: link },
      ],
    },
  },
  {
    key: 'projects',
    label: 'Projects',
    place: '/experience',
    list: {
      key: 'projects',
      label: 'Open-source projects',
      type: 'list',
      noun: 'project',
      title: 'name',
      fields: [
        { key: 'icon', label: 'Icon', type: 'image' },
        { key: 'name', label: 'Name', type: 'text', max: 60, required: true, half: true },
        { key: 'url', label: 'Address', type: 'url', half: true, placeholder: 'https://' },
        { key: 'repo', label: 'GitHub repository', type: 'text', max: 120, half: true, placeholder: 'owner/name', hint: 'Used to update the stars.' },
        { key: 'stars', label: 'Stars', type: 'count', half: true },
        { key: 'pub', label: 'Package on pub.dev', type: 'text', max: 60, half: true, placeholder: 'my_package', hint: 'Shows its downloads of the last 30 days.' },
        { key: 'downloads', label: 'Downloads', type: 'count', half: true, hint: 'The site gets the newest number by itself.' },
        { key: 'start', label: 'Since', type: 'month', half: true },
        { key: 'what', label: 'What it is, for search results', type: 'text', max: 60, half: true, placeholder: 'Remote debugging for Flutter' },
        { key: 'summary', label: 'Summary', type: 'long', max: 600 },
        { key: 'points', label: 'Highlights', type: 'lines', hint: 'One per line. The PDF only shows those of the first project.' },
        { key: 'stack', label: 'Stack', type: 'tags', hint: 'Separate with commas.' },
        { key: 'links', label: 'More links', type: 'list', noun: 'link', title: 'label', fields: link },
      ],
    },
  },
  {
    key: 'contact',
    label: 'Contact',
    place: '/contact',
    fields: [
      { key: 'headline', label: 'Headline', type: 'text', max: 120 },
      { key: 'text', label: 'Text', type: 'long', max: 600 },
      { key: 'email', label: 'Email', type: 'email' },
      {
        key: 'links',
        label: 'Links',
        type: 'list',
        noun: 'link',
        title: 'label',
        fields: [
          { key: 'label', label: 'Name', type: 'text', max: 40, half: true },
          { key: 'note', label: 'Handle', type: 'text', max: 60, half: true },
          { key: 'url', label: 'Address', type: 'url', placeholder: 'https://' },
        ],
      },
    ],
  },
  {
    key: 'menu',
    label: 'Menu',
    place: '/',
    intro: 'The four big buttons. Short words read best.',
    fields: [
      { key: 'about', label: 'Row 1, name and info', type: 'text', max: 16, required: true, fallback: 'About' },
      { key: 'skills', label: 'Row 2, skills', type: 'text', max: 16, required: true, fallback: 'Skills' },
      { key: 'experience', label: 'Row 3, work and projects', type: 'text', max: 16, required: true, fallback: 'Work' },
      { key: 'contact', label: 'Row 4, contact', type: 'text', max: 16, required: true, fallback: 'Contact' },
    ],
  },
  {
    key: 'look',
    label: 'Playground',
    place: '/',
    fields: SETTINGS,
  },
  {
    key: 'site',
    label: 'Search',
    place: '/',
    fields: [
      { key: 'title', label: 'Title in search results', type: 'text', max: 90, required: true },
      { key: 'description', label: 'Description in search results', type: 'long', max: 300 },
      { key: 'url', label: 'Address of the site', type: 'url', placeholder: 'https://', hint: 'Used for link previews. Leave empty until the site is online.' },
      { key: 'aboutTitle', card: 'Titles of the other pages', label: 'About', type: 'text', max: 70 },
      { key: 'skillsTitle', label: 'Skills', type: 'text', max: 70 },
      { key: 'experienceTitle', label: 'Work', type: 'text', max: 70 },
      { key: 'contactTitle', label: 'Contact', type: 'text', max: 70, hint: 'Use the words that people search for. Your name comes behind them by itself, and an empty title is made from your data.' },
      { key: 'google', label: 'Line or code from Google', type: 'text', max: 300, apart: true, take: /^(?:<meta\s[^>]*?content=["'])?([\w-]{20,100})(?:["'][^<]*)?$/i, wrong: 'copy the whole line from Google, or only the code in it.' },
      { key: 'ga', label: 'Google Analytics ID', type: 'text', max: 40, apart: true, take: /^(G-[A-Z0-9]{6,20})$/i, wrong: 'write your Measurement ID, like "G-XXXXXXXXXX".', hint: 'Leave it empty to stop Google Analytics.' },
      { key: 'counter', label: 'Name at GoatCounter', type: 'text', max: 120, apart: true, take: /^(?:https?:\/\/)?([a-z\d][a-z\d-]{0,60})(?:\.goatcounter\.com(?:\/.*)?)?$/i, wrong: 'write only the name, like "my-name".', hint: 'Leave it empty to stop counting.' },
    ],
  },
];

const text = (/** @type {unknown} */ v, max = 200) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .slice(0, max);
const oneLine = (/** @type {unknown} */ v, max = 200) => text(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);

const LOCAL = /^\/media\/[\w][\w.-]*$/;

export class ContentError extends Error {
  /** @param {string} path @param {string} message */
  constructor(path, message) {
    super(message);
    this.path = path;
  }
}

/** Turns anything into a valid value for a field, or throws with the place that is wrong. @param {Field} f @param {any} v @param {string} at @returns {any} */
export function cleanField(f, v, at) {
  const need = (/** @type {string} */ s) => {
    if (s || !f.required) return s;
    if (f.fallback !== undefined) return f.fallback;
    throw new ContentError(at, `${f.label} is empty.`);
  };
  switch (f.type) {
    case 'text': {
      const s = need(oneLine(v, f.max));
      if (!s || !f.take) return s;
      const found = f.take.exec(s);
      if (!found) throw new ContentError(at, `${f.label}: ${f.wrong}`);
      return found[1];
    }
    case 'long':
      return need(text(v, f.max ?? 1000).replace(/\r\n?/g, '\n').trim());
    case 'email': {
      const s = oneLine(v, 120);
      if (s && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s)) throw new ContentError(at, `${f.label}: "${s}" is not an email address.`);
      return s;
    }
    case 'url': {
      const s = oneLine(v, 600);
      if (!s) return '';
      const full = /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) ? `https://${s}` : s;
      if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(full) && !/^https?:\/\/localhost/i.test(full)) throw new ContentError(at, `${f.label}: "${s}" is not a web address.`);
      return full;
    }
    case 'image':
    case 'file': {
      const s = oneLine(v, 300);
      if (s && !LOCAL.test(s)) throw new ContentError(at, `${f.label}: upload the file here instead of linking to it.`);
      return s;
    }
    case 'month': {
      const s = oneLine(v, 7);
      if (s && !/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(s)) throw new ContentError(at, `${f.label}: use a month like 2024-10.`);
      return s;
    }
    case 'tags':
    case 'lines': {
      const list = Array.isArray(v) ? v : String(v ?? '').split(f.type === 'tags' ? /[,\n]/ : /\n/);
      return list.map((x) => oneLine(x, f.type === 'tags' ? 60 : 300)).filter(Boolean).slice(0, 100);
    }
    case 'range': {
      const n = Number(v);
      const ok = v !== '' && v !== null && v !== undefined && Number.isFinite(n);
      return Math.min(f.max ?? 1, Math.max(f.min ?? 0, ok ? n : f.fallback));
    }
    case 'count':
      return Math.min(1e7, Math.max(0, Math.round(Number(v)) || 0));
    case 'choice':
      return (f.options ?? []).some(([k]) => k === v) ? v : f.fallback;
    case 'list':
      return (Array.isArray(v) ? v : []).slice(0, 60).map((x, i) => cleanObject(f.fields ?? [], x, `${at}.${i}`));
  }
}

/** @param {Field[]} fields @param {any} v @param {string} at */
const cleanObject = (fields, v, at) => {
  const src = v && typeof v === 'object' ? v : {};
  return Object.fromEntries(fields.map((f) => [f.key, cleanField(f, src[f.key], `${at}.${f.key}`)]));
};

/** A look by itself, with every value inside its range. @param {any} look */
export const cleanLook = (look) => cleanObject(SETTINGS, upgradeLook(look), 'look');

/** The whole content, with unknown keys dropped. Throws ContentError. @param {any} input */
export function cleanContent(input) {
  const src = input && typeof input === 'object' ? input : {};
  /** @type {Record<string, any>} */
  const out = { version: 1 };
  for (const g of GROUPS) out[g.key] = g.key === 'look' ? cleanLook(src.look) : g.list ? cleanField(g.list, src[g.key], g.key) : cleanObject(g.fields ?? [], src[g.key], g.key);
  return out;
}

/** An empty value to start a new list entry from. @param {Field} f @returns {any} */
export const blank = (f) =>
  f.type === 'list' || f.type === 'tags' || f.type === 'lines'
    ? []
    : f.type === 'range' || f.type === 'choice'
      ? f.fallback
      : f.type === 'count'
        ? 0
        : '';
