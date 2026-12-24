import '../shared/again';
import '../shared/fonts.css';
import './styles.css';
import { playground, type Kept, type Playground } from '../playground/playground';
import { h } from '../shared/dom';
import { glyph, type Glyph } from '../shared/icons';
import { carry } from '../shared/edits.js';
import type { Look } from '../shared/look.js';
import { slugs, workItems } from '../shared/render.js';
import { cleanLook } from '../shared/schema.js';
import { ApiError, server } from './api';
import { cards, control, isGithubKey, keyField, list, type FormContext } from './form';
import { ANALYTICS_URL, googleShortcuts, googleTools } from './google';
import { repository } from './github';
import { GROUPS, type Field } from './types';
import { visitors } from './visitors';
import { follow, readToken } from './live.ts';
import { lock, panelKey, SESSION, unlock } from './vault.ts';

interface Repo {
  repo: string;
  name: string;
  url: string;
  stars: number;
  summary: string;
  stack: string[];
}

/** "owner/name" and the branch. Only the site on GitHub Pages has them: no server runs there, so the panel saves to GitHub. */
const [repo, branch] = document.querySelector<HTMLMetaElement>('meta[name="github"]')?.content.split(' ') ?? [];
const api = repo ? repository(repo, branch) : server;

const app = document.getElementById('admin')!;
let draft: any;
let tag = '';
let saved = '';
let savedLook: Look;
let place = '/';
let githubConnected = false;
let hasLocalChanges = false;
/** The version of the site that this panel started from, and its name. */
let online: any = null;
let base = '';
const startFrom = (out: any) => {
  online = structuredClone(out.online ?? out.content);
  base = out.base ?? '';
};
/** Edits this browser saved earlier that are not in use, and if they are in the draft now. */
let older: any = null;
let olderUsed = false;
const dirty = () => draft !== undefined && JSON.stringify(draft) !== saved;
/** Remembers what the site uses now. */
const isSaved = (content: any) => {
  saved = JSON.stringify(content);
  savedLook = { ...content.look };
};

/** Settings of the playground that are not saved yet stay in this browser, so a reload does not lose them. */
const UNSAVED = 'admin-look';
const newLook = (look: Look) => JSON.stringify(look) !== JSON.stringify(savedLook);
function rememberLook() {
  try {
    if (draft && newLook(draft.look)) localStorage.setItem(UNSAVED, JSON.stringify(draft.look));
    else localStorage.removeItem(UNSAVED);
  } catch {
    // No room for them. The browser asks before the tab is closed.
  }
}
function unsavedLook(): Look | null {
  try {
    const kept = JSON.parse(localStorage.getItem(UNSAVED) ?? 'null');
    const look = kept && (cleanLook(kept) as Look);
    return look && newLook(look) ? look : null;
  } catch {
    return null;
  }
}

// --------------------------------------------------------------- signing in

/** What opens the panel. */
const secret = repo ? 'GitHub token' : 'Password';
const tokenPage = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Admin panel of my site', description: `Lets the admin panel save to ${repo}`, target_name: `${repo}`.split('/')[0], expires_in: '366', contents: 'write' })}`;
const outside = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const steps = () =>
  h(
    'ol',
    { className: 'steps' },
    h('li', {}, outside(tokenPage, 'Open the token page on GitHub'), '. Most of it is filled in.'),
    h('li', {}, 'There, under “Repository access”, choose “Only select repositories” and pick ', h('strong', {}, repo.split('/')[1]), '.'),
    h('li', {}, 'Press “Generate token” at the bottom, and copy the token.'),
  );

/** The pages before the panel: one card in the middle. */
function door(card: HTMLElement) {
  app.className = 'door';
  card.prepend(h('img', { className: 'door-sign', src: '/favicon.svg', alt: '' }));
  app.replaceChildren(card);
}

function gate(o: { title: string; text?: string; more?: Node; fields: [string, string, string, string?][]; stay?: boolean; action: string; run: (v: Record<string, string>) => Promise<void> }) {
  const error = h('p', { className: 'error', role: 'alert' });
  const inputs = o.fields.map(([name, label, auto, type]) => ({ name, label, el: h('input', { type: type ?? 'password', id: `g-${name}`, name, autocomplete: auto, required: true }) }));
  const stay = o.stay ? h('input', { type: 'checkbox' }) : null;
  const button = h('button', { type: 'submit', className: 'button is-main' }, o.action);
  const form = h(
    'form',
    {
      className: 'gate',
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        error.textContent = '';
        button.disabled = true;
        try {
          await o.run({ ...Object.fromEntries(inputs.map((i) => [i.name, i.el.value])), stay: stay?.checked ? 'yes' : '' });
        } catch (err) {
          error.textContent = (err as Error).message;
          button.disabled = false;
          inputs[0].el.select();
        }
      },
    },
    h('h1', {}, o.title),
    o.text ? h('p', { className: 'hint' }, o.text) : null,
    o.more,
    ...inputs.map((i) => h('div', { className: 'field' }, h('label', { htmlFor: i.el.id }, i.label), i.el)),
    stay ? h('label', { className: 'check' }, stay, 'Stay signed in on this device') : null,
    error,
    button,
  );
  door(form);
  inputs[0]?.el.focus();
}

async function logIn(username: string, password: string, stay: boolean) {
  if (isGithubKey(password)) throw new Error('Your browser filled in your GitHub token here. Type the password of this panel.');
  const out = await api('POST', '/api/login', { username, password, stay });
  githubConnected = Boolean(out.github);
}

const signIn = () =>
  gate(
    repo
      ? {
          title: 'Sign in',
          text: 'Sign in to edit your site and playground.',
          fields: [
            ['username', 'Username', 'username', 'text'],
            ['password', 'Password', 'current-password', 'password'],
          ],
          stay: true,
          action: 'Sign in',
          run: async ({ username, password, stay }) => {
            await logIn(username, password, stay !== '');
            await open();
          },
        }
      : {
          title: 'Sign in',
          fields: [['password', secret, 'current-password']],
          action: 'Sign in',
          run: async ({ password }) => {
            await api('POST', '/api/login', { password });
            await open();
          },
        },
  );

function setup() {
  const code = new URLSearchParams(location.hash.slice(1)).get('setup');
  if (!code) {
    door(
      h('div', { className: 'gate' }, h('h1', {}, 'Almost there'), h('p', {}, 'No password is set yet. Open the setup link that the server printed in the terminal. It proves that this site is yours.')),
    );
    return;
  }
  gate({
    title: 'Choose a password',
    text: 'At least 10 characters. You will use it to edit your site.',
    fields: [
      ['password', 'Password', 'new-password'],
      ['again', 'Password again', 'new-password'],
    ],
    action: 'Save and continue',
    run: async ({ password, again }) => {
      if (password !== again) throw new Error('The two passwords are different.');
      await api('POST', '/api/setup', { code, password });
      history.replaceState(null, '', location.pathname);
      await open();
    },
  });
}

// ------------------------------------------------------------------- notices

const notices = h('div', { className: 'notices', role: 'status' });
document.body.append(notices);
let noticeTimer = 0;
function notice(text: string, undo?: () => void, label = 'Undo') {
  clearTimeout(noticeTimer);
  const close = () => notices.replaceChildren();
  notices.replaceChildren(h('div', { className: 'notice' }, h('span', {}, text), undo ? h('button', { type: 'button', onclick: () => (undo(), close()) }, label) : null));
  noticeTimer = window.setTimeout(close, undo ? 8000 : 4000);
}

// ------------------------------------------------------------------- uploads

/** Photos are scaled down in the browser, so the site stays light. */
async function shrink(file: File, size: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This image cannot be read. Try a PNG, JPEG or WebP file.');
  });
  const k = Math.min(1, size / Math.min(bitmap.width, bitmap.height));
  const canvas = h('canvas', { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('This image cannot be converted.'))), 'image/webp', 0.88));
}

/** What was chosen since the panel was opened. On GitHub Pages it is online only some time after the save. */
const fresh: Record<string, string> = {};
const upload: FormContext['upload'] = async (file, kind, key) => {
  if (kind === 'file' && file.type !== 'application/pdf') throw new Error('Choose a PDF file.');
  if (kind === 'file' && file.size > 8 * 1024 * 1024) throw new Error('This file is too big. The limit is 8 MB.');
  const data = kind === 'image' ? await shrink(file, key === 'photo' ? 480 : 192) : file;
  const { url } = await api<{ url: string }>('POST', `/api/media?name=${encodeURIComponent(file.name)}`, data);
  fresh[url] ??= URL.createObjectURL(data);
  return url;
};

// -------------------------------------------------------------------- editor

let play: Playground;
const state = h('p', { className: 'state', role: 'status' });
const save = h('button', { type: 'button', className: 'button is-main', title: 'Cmd or Ctrl and S', onclick: () => store() }, 'Save');
/** Takes the place of "Save" as long as a save is only in this browser. */
const go = h('button', { type: 'button', className: 'button is-main', hidden: true, onclick: () => connect() }, 'Put it online');
const discard = h('button', { type: 'button', className: 'button discard', onclick: () => revert() }, 'Discard');
const main = h('main', { className: 'editor', tabIndex: -1 });
const nav = h('nav', { 'aria-label': 'Parts of your site' });
const me = h('div', { className: 'me' });
const toggle = h('button', { type: 'button', className: 'button preview-toggle', onclick: () => previewing(!app.classList.contains('is-preview')) });
/** On a small screen the preview takes the place of the form. */
function previewing(on: boolean) {
  app.classList.toggle('is-preview', on);
  toggle.setAttribute('aria-pressed', String(on));
  toggle.textContent = on ? 'Back to editing' : 'Preview';
}

let previewTimer = 0;
function send() {
  // Next to a form somebody can open the simple page in the preview. Then the draft goes there.
  const at = current === 'look' ? play.place() : play.page() === '/' ? place : play.page();
  // Another page has to load first. Then it asks for the draft again.
  if (play.visit(at)) play.post({ type: 'draft', content: draft, place: at, files: fresh });
}

/** What GitHub is doing with the last save. */
let progress: string | Node = '';
function mark() {
  const d = dirty();
  const here = !d && onlyHere();
  const focused = document.activeElement === save || document.activeElement === go;
  state.replaceChildren(d ? 'Unsaved changes' : here ? 'Saved in this browser only' : progress || 'Everything is saved');
  state.dataset.is = d ? 'new' : here ? 'here' : 'saved';
  save.disabled = !d;
  discard.hidden = !d;
  go.hidden = !here;
  save.hidden = here;
  if (focused) (here ? go : save).focus();
  paintMe();
  rememberLook();
}
function touched(at?: string) {
  if (at !== undefined) place = at;
  mark();
  clearTimeout(previewTimer);
  previewTimer = window.setTimeout(send, 220);
}

const ctx: FormContext = { changed: (at) => touched(at), upload, seen: (url) => fresh[url] ?? url, notice };

/** These are about the site itself, and all others are about its owner. */
const ABOUT_SITE = ['menu', 'look', 'site'];
function paintNav() {
  const link = (key: string, label: string) => {
    const n = GROUPS.find((g) => g.key === key)?.list ? draft[key].length : 0;
    return h('a', { href: `#${key}`, 'aria-current': key === current ? 'page' : undefined }, h('span', { className: `tile is-${key}` }, glyph(key as Glyph)), label, n ? h('span', { className: 'count', 'aria-hidden': 'true' }, String(n)) : null);
  };
  const links = (ofSite: boolean) => GROUPS.filter((g) => ABOUT_SITE.includes(g.key) === ofSite).map((g) => link(g.key, g.label));
  nav.replaceChildren(h('p', { className: 'nav-title' }, 'Content'), ...links(false), h('p', { className: 'nav-title' }, 'Site'), ...links(true), link('visitors', 'Visitors'), link('account', 'Account'));
  paintToday();
  nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
let current = GROUPS[0].key;

/** The visitors of the last hours, always fresh. It asks nothing before somebody is signed in. */
const live = follow(() => (nav.isConnected ? (draft?.site.counter ?? '') : ''), () => current === 'visitors');
/**
 * Connects the visitor numbers in every browser in which somebody signs in here: the first one
 * that is connected to GitHub puts the token online, locked, and the others take it from there.
 */
async function everywhere() {
  const key = panelKey();
  const { counter } = draft.site;
  if (!repo || !key || !counter) return;
  const online = await api('GET', '/api/counter');
  const theirs = online?.counter === counter ? await unlock(online.box, key) : '';
  const mine = readToken();
  if (theirs && !mine) live.token(theirs);
  if (mine && !theirs) await share(mine);
}
async function share(token: string) {
  const key = panelKey();
  if (repo && key && githubConnected) await api('PUT', '/api/counter', { counter: draft.site.counter, box: await lock(token, key) });
}
/** When something goes wrong here the page Visitors says how to connect, and it is tried again the next time. */
const later = () => {};
const all = {
  again: () => !panelKey(),
  signIn: async (name: string, password: string) => {
    await logIn(name, password, [SESSION, 'github-token'].some((key) => localStorage.getItem(key) !== null));
    await everywhere().catch(later);
  },
  can: () => githubConnected && panelKey() !== '',
  share: (token: string) => void share(token).catch(later),
};

/** The number beside "Visitors" says how many people came today. */
function paintToday() {
  const link = nav.querySelector('a[href="#visitors"]');
  const today = (live.hours ?? []).filter((hour) => hour.at >= new Date().setHours(0, 0, 0, 0)).reduce((n, hour) => n + hour.visitors, 0);
  link?.querySelector('.count')?.remove();
  if (today) link?.append(h('span', { className: 'count', 'aria-hidden': 'true', title: 'Visitors today' }, String(today)));
}

/** Whose site this is, above the list of its parts. */
let shownMe = '';
function paintMe() {
  const { photo, name } = draft.profile;
  if (shownMe === `${photo} ${name}`) return;
  shownMe = `${photo} ${name}`;
  me.replaceChildren(h('img', { src: photo ? ctx.seen(photo) : '/favicon.svg', alt: '' }), h('div', {}, h('h1', {}, name || 'Your site'), h('p', {}, location.host)));
}

const head = (title: string, text?: string) => h('header', { className: 'head' }, h('h2', {}, title), text ? h('p', { className: 'intro' }, text) : null);
const card = (title: string, ...body: (Node | null)[]) => h('section', { className: 'part' }, h('h3', {}, title), h('div', { className: 'card' }, ...body));

function show(key: string) {
  const g = GROUPS.find((x) => x.key === key);
  current = g || key === 'visitors' ? key : 'account';
  // The address always names the part on screen, so every link in the list works.
  if (location.hash.slice(1) !== current) history.replaceState(null, '', `#${current}`);
  paintNav();
  main.scrollTop = 0;
  // The playground has the settings in place of the form, and its preview is a large one.
  const playing = current === 'look';
  app.classList.toggle('is-look', playing);
  // The numbers get all the room, because there is nothing to preview.
  app.classList.toggle('is-visitors', current === 'visitors');
  if (current === 'visitors') previewing(false);
  play.tabs(playing);
  if (playing) {
    previewing(false);
    main.replaceChildren(play.panel);
    play.paint();
    return touched();
  }
  if (!g) {
    main.replaceChildren(...(current === 'visitors' ? [visitors({ ...ctx, content: () => draft, saved: () => JSON.parse(saved), field: apart('counter'), save: saveCounter, live, all: repo ? all : undefined })] : account()));
    return touched();
  }
  place = g.place;
  const parts: Node[] = [head(g.label, g.intro)];
  if (g.key === 'projects') parts.push(github());
  if (g.list) {
    const previewPlace = (x: any) => {
      if (g.key === 'experience' || g.key === 'projects') {
        const all = workItems(draft);
        const i = all.findIndex((item) => item.name === x.name && item.kind === (g.key === 'projects' ? 'project' : 'experience'));
        const listSlugs = slugs(all);
        return `/experience/${listSlugs[i >= 0 ? i : 0] ?? ''}`;
      }
      return `${g.place}/${slugs(draft[g.key])[draft[g.key].indexOf(x)]}`;
    };
    parts.push(list(g.list, draft, '', ctx, () => g.place, previewPlace));
  }
  else parts.push(...cards((g.fields ?? []).filter((f) => !f.apart), draft[g.key], g.key, ctx, () => g.place));
  if (g.key === 'site') parts.push(google(), analytics(), checks());
  main.replaceChildren(...parts);
  touched();
}

/** A field that has a place of its own, with help around it. */
const apart = (key: string): Field => GROUPS.find((g) => g.key === 'site')!.fields!.find((f) => f.key === key)!;

/** The way to the numbers of Google: what people searched for before they found the site. */
function google() {
  const at = `${(draft.site.url || location.origin).replace(/\/$/, '')}/`;
  const verified = Boolean(draft.site.google && draft.site.google === JSON.parse(saved).site.google);
  if (verified) {
    return card(
      'Google Search Console',
      h('p', { className: 'intro' }, glyph('done'), ' Connected to ', h('strong', {}, at), '. Open any report directly:'),
      googleShortcuts(at),
      control(apart('google'), draft.site, 'site', ctx),
    );
  }
  return card(
    'Google',
    h('p', { className: 'intro' }, 'Google Search Console shows what people searched for before they found you. It also tells Google about all your pages.'),
    h(
      'ol',
      { className: 'steps' },
      h('li', {}, outside('https://search.google.com/search-console/welcome', 'Open Google Search Console'), '. Under “URL prefix” write ', h('strong', {}, at), ' and press “Continue”.'),
      h('li', {}, 'Open “HTML tag” there and copy the line. Paste it here, and press Save.', control(apart('google'), draft.site, 'site', ctx)),
      h('li', {}, 'When your site is updated, press “Verify” there.'),
      h('li', {}, 'Then open “Sitemaps” there, write ', h('strong', {}, 'sitemap.xml'), ' and press “Submit”.'),
    ),
  );
}

/** Optional Google Analytics 4 Measurement ID and shortcuts. */
function analytics() {
  const id = String(draft.site.ga ?? '').trim().toUpperCase();
  return card(
    'Google Analytics',
    h('p', { className: 'intro' }, id ? `Connected to Google Analytics 4 (${id}) alongside GoatCounter.` : 'Connect Google Analytics 4 to see visitors, traffic sources, countries, devices and clicks alongside GoatCounter.'),
    h(
      'div',
      { className: 'row' },
      h('a', { className: 'button', href: ANALYTICS_URL, target: '_blank', rel: 'noopener' }, glyph('open'), 'Open Google Analytics'),
      h('button', { type: 'button', className: 'button', onclick: () => show('visitors') }, glyph('visitors'), 'Visitors panel'),
    ),
    control(apart('ga'), draft.site, 'site', ctx),
  );
}

/** Direct links to public Google SEO and performance checks for this site. */
function checks() {
  const at = `${(draft.site.url || location.origin).replace(/\/$/, '')}/`;
  return card(
    'Google checks & tools',
    h('p', { className: 'intro' }, 'Test your live pages in Google’s public SEO and speed tools — no setup needed.'),
    googleTools(at),
  );
}

/** Puts the name of a new counter online at once, but not together with edits that the owner did not save yet. */
function saveCounter() {
  if (repo && !githubConnected) return false;
  const before = JSON.parse(saved);
  before.site.counter = draft.site.counter;
  if (JSON.stringify(before) !== JSON.stringify(draft)) return false;
  store();
  return true;
}

/** Brings the field that the server refused into view. */
function pointAt(path: string, message: string) {
  const parts = path.split('.');
  const page = path === 'site.counter' ? 'visitors' : parts[0];
  if (page !== current) show(page);
  parts.forEach((part, i) => {
    if (/^\d+$/.test(part)) main.querySelector<any>(`.list[data-path="${parts.slice(0, i).join('.')}"]`)?.reveal(Number(part));
  });
  const field = main.querySelector<HTMLElement>(`[data-path="${path}"]`);
  if (!field) return notice(message);
  field.querySelector(':scope > .error')?.remove();
  field.append(h('p', { className: 'error', role: 'alert' }, message));
  field.scrollIntoView({ block: 'center' });
  field.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true });
}

/** Takes over the checked values but keeps the objects, because open fields write into them. */
function adopt(to: any, from: any) {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && to[k] && typeof to[k] === 'object') adopt(to[k], v);
    else to[k] = v;
  }
}

async function store() {
  if (!dirty() || save.disabled) return;
  save.disabled = true;
  state.textContent = 'Saving…';
  state.dataset.is = 'busy';
  const sent = JSON.stringify(draft);
  try {
    const out = await api('PUT', '/api/content', { content: draft, tag });
    tag = out.tag;
    // Edits made while it was saving stay in the draft and count as unsaved.
    const more = JSON.stringify(draft) !== sent;
    if (!more) adopt(draft, out.content);
    isSaved(more ? out.content : draft);
    play.paint();
    main.querySelectorAll('.field > .error').forEach((e) => e.remove());
    touched();
    if (olderUsed) {
      await api('DELETE', '/api/old');
      older = null;
      olderUsed = false;
    }
    if (repo && githubConnected) {
      hasLocalChanges = false;
      publish('Saved. Your site updates in about a minute');
    } else if (repo) {
      hasLocalChanges = true;
      if (!more) mark();
      if (!state.offsetParent) notice('Saved in this browser only.');
    } else if (!more) state.textContent = 'Saved. Your site is up to date';
  } catch (err) {
    const e = err as ApiError;
    touched();
    state.textContent = 'Not saved';
    if (e.status === 401) {
      notice('You were signed out. Sign in again; your changes are kept in this tab.');
      signInAgain('Sign in and save').then(store, () => {});
    } else if (e.path) pointAt(e.path, e.message);
    else if (e.status === 409) {
      notice(`${e.message} Your next save will replace it.`);
      tag = (await api('GET', '/api/content')).tag;
    } else notice(e.message);
  }
}

/** Without a GitHub token nobody else sees a save, so the panel says it and shows the way. */
const onlyHere = () => Boolean(repo) && hasLocalChanges && !githubConnected;

/** What the window below is for: there is something to put online, or not yet. */
const connectLabel = () => (hasLocalChanges || dirty() ? 'Put it online' : 'Connect GitHub');
/** Asks for the GitHub token. It is needed once. Then everything that this browser has goes online at once, and later every save does. */
function connect() {
  const edited = hasLocalChanges || dirty();
  const action = connectLabel();
  const dialog = h('dialog', { className: 'dialog is-wide', 'aria-labelledby': 'connect-title' });
  const key = keyField('gh-token');
  const stay = h('input', { type: 'checkbox', checked: true });
  const error = h('p', { className: 'error', role: 'alert' });
  const button = h('button', { type: 'submit', className: 'button is-main' }, action);
  const send = async (e: SubmitEvent) => {
    e.preventDefault();
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Asking GitHub…';
    try {
      await api('POST', '/api/github-token', { token: key.value, stay: stay.checked });
      const remote = await api('GET', '/api/content');
      const newer = remote.base !== base;
      githubConnected = true;
      hasLocalChanges = false;
      tag = remote.tag;
      older = remote.old;
      // What this browser saved is still in the draft. Without edits the draft is what GitHub has.
      olderUsed = edited && older !== null;
      if (!edited) draft = remote.content;
      else if (newer) draft = carry(online, draft, remote.content);
      startFrom(remote);
      isSaved(remote.content);
      progress = '';
      play.paint();
      show(current);
      dialog.close();
      if (dirty()) await store();
      else notice('Connected. From now on Save puts your changes online.');
      void everywhere().catch(later);
    } catch (err) {
      error.textContent = (err as Error).message;
      button.disabled = false;
      button.textContent = action;
      key.select();
    }
  };
  dialog.append(
    h(
      'form',
      { onsubmit: send },
      h('h2', { id: 'connect-title' }, action),
      h('p', { className: 'intro' }, 'Your password only opens this panel. The site itself is on GitHub, and GitHub asks for its own key, a “token”. You make it one time. After that, every Save goes online by itself.'),
      steps(),
      h('div', { className: 'field' }, h('label', { htmlFor: 'gh-token' }, 'Paste the token here'), key),
      h('div', { className: 'field' }, h('label', { className: 'check' }, stay, 'Stay connected on this device'), h('p', { className: 'hint' }, 'GitHub shows a token only once. If you switch this off, you need a new one the next time.')),
      error,
      h('div', { className: 'row' }, button, h('button', { type: 'button', className: 'button', onclick: () => dialog.close() }, 'Not now')),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** The name of the content that the site shows now. */
const nameOnline = () => fetch(`/version.txt?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '');

/** GitHub builds the site again after a save. This says so, and looks when the new content is there. */
async function publish(text: string) {
  const mine = tag;
  const say = (now: string | Node) => {
    progress = now;
    mark();
    // On a phone the playground has no room for this line.
    if (!state.offsetParent && typeof now === 'string') notice(`${now}.`);
  };
  say(text);
  for (const end = Date.now() + 5 * 60_000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 4000))) {
    const there = (await nameOnline()) === mine;
    // A newer save looks for itself.
    if (tag !== mine) return;
    if (!there) continue;
    // Browsers keep the start page for some minutes. This gets the new one, for "View site".
    await fetch('/', { cache: 'reload' }).catch(() => {});
    return say('Your site is up to date');
  }
  say(h('span', {}, 'Saved, but not online yet. ', outside(`https://github.com/${repo}/actions`, 'See why')));
}

/** Asks for the password without leaving the page. Fails when the question is closed. */
function signInAgain(action: string): Promise<void> {
  const dialog = h('dialog', { className: 'dialog' });
  const pass = h('input', { type: 'password', id: 'again', autocomplete: 'current-password', required: true });
  const error = h('p', { className: 'error', role: 'alert' });
  return new Promise((done, stop) => {
    dialog.append(
      h(
        'form',
        {
          onsubmit: async (e: SubmitEvent) => {
            e.preventDefault();
            try {
              if (repo && githubConnected) await api('POST', '/api/github-token', { token: pass.value });
              else await api('POST', '/api/login', { password: pass.value });
              done();
              dialog.close();
            } catch (err) {
              error.textContent = (err as Error).message;
            }
          },
        },
        h('h2', {}, 'Sign in again'),
        h('div', { className: 'field' }, h('label', { htmlFor: 'again' }, secret), pass, repo ? h('p', { className: 'hint' }, outside(tokenPage, 'Make a new token')) : null),
        error,
        h('button', { type: 'submit', className: 'button is-main' }, action),
      ),
    );
    dialog.addEventListener('close', () => {
      dialog.remove();
      stop(new Error('Not kept, because you are signed out.'));
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** The looks somebody kept are on the server, so every device has them. */
async function kept(method: string, url = '/api/looks', data?: unknown): Promise<Kept[]> {
  const ask = async () => (await api<{ kept: Kept[] }>(method, url, data)).kept;
  try {
    return await ask();
  } catch (err) {
    if ((err as ApiError).status !== 401) throw err;
    await signInAgain('Sign in');
    return ask();
  }
}

function revert() {
  const before = draft;
  play.step();
  draft = JSON.parse(saved);
  show(current);
  notice('Changes discarded.', () => {
    draft = before;
    show(current);
  });
}

// -------------------------------------------------------------------- github

function github() {
  const owner = () => {
    const from = (draft.contact.links ?? []).map((l: any) => /github\.com\/([\w-]+)/i.exec(l.url)?.[1]).find(Boolean);
    return from ?? String(draft.projects[0]?.repo ?? '').split('/')[0];
  };
  const out = h('div', { className: 'github-list' });
  const button = h('button', { type: 'button', className: 'button' }, 'Update from GitHub');
  button.addEventListener('click', async () => {
    const user = owner();
    if (!user) return notice('Add your GitHub link under Contact first.');
    button.disabled = true;
    button.textContent = 'Asking GitHub…';
    try {
      const { repos } = await api<{ repos: Repo[] }>('GET', `/api/github?user=${encodeURIComponent(user)}`);
      let changed = 0;
      for (const p of draft.projects) {
        const r = repos.find((x) => x.repo.toLowerCase() === String(p.repo ?? '').toLowerCase());
        if (r && r.stars !== p.stars) {
          p.stars = r.stars;
          changed++;
        }
      }
      const known = new Set(draft.projects.map((p: any) => String(p.repo ?? '').toLowerCase()));
      const rest = repos.filter((r) => !known.has(r.repo.toLowerCase()));
      out.replaceChildren(
        ...(rest.length ? [h('p', { className: 'hint' }, 'On GitHub, but not on your site:')] : []),
        ...rest.map((r) => {
          const row = h(
            'div',
            { className: 'repo' },
            h('span', {}, h('strong', {}, r.name), r.summary ? ` ${r.summary}` : ''),
            h(
              'button',
              {
                type: 'button',
                className: 'button',
                'aria-label': `Add ${r.name}`,
                onclick: () => {
                  draft.projects.push({ icon: '', name: r.name, url: r.url, repo: r.repo, stars: r.stars, summary: r.summary, points: [], stack: r.stack });
                  row.remove();
                  main.querySelector<any>('.list')?.refresh();
                  touched();
                  notice(`${r.name} added at the end of the list.`);
                },
              },
              'Add',
            ),
          );
          return row;
        }),
      );
      main.querySelector<any>('.list')?.refresh();
      touched();
      notice(changed ? `Stars updated for ${changed} ${changed === 1 ? 'project' : 'projects'}.` : 'Stars are up to date.');
    } catch (err) {
      notice((err as Error).message);
    }
    button.disabled = false;
    button.textContent = 'Update from GitHub';
  });
  return h('div', { className: 'card github' }, h('div', { className: 'github-head' }, h('p', {}, h('strong', {}, 'GitHub'), ' Gets the newest number of stars, and shows what is not on your site yet.'), button), out);
}

// ------------------------------------------------------------------- account

function account(): Node[] {
  const now = h('input', { type: 'password', id: 'pw-now', autocomplete: 'current-password', required: true });
  const next = h('input', { type: 'password', id: 'pw-next', autocomplete: 'new-password', required: true, minLength: 10 });
  const error = h('p', { className: 'error', role: 'alert' });
  const form = h(
    'form',
    {
      className: 'fields',
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        error.textContent = '';
        try {
          await api('POST', '/api/password', { current: now.value, next: next.value });
          form.reset();
          notice('Password changed. Other devices were signed out.');
        } catch (err) {
          error.textContent = (err as Error).message;
        }
      },
    },
    h('div', { className: 'field is-half' }, h('label', { htmlFor: 'pw-now' }, 'Current password'), now),
    h('div', { className: 'field is-half' }, h('label', { htmlFor: 'pw-next' }, 'New password'), next, h('p', { className: 'hint' }, 'At least 10 characters.')),
    h('div', { className: 'field' }, error, h('button', { type: 'submit', className: 'button' }, 'Change password')),
  );
  const file = h('input', { type: 'file', className: 'sr', accept: 'application/json,.json', id: 'restore' });
  file.addEventListener('change', async () => {
    try {
      const out = await api('POST', '/api/check', JSON.parse(await file.files![0].text()));
      const before = draft;
      play.step();
      draft = out.content;
      show(GROUPS[0].key);
      notice('Backup loaded. Check it, then save.', () => {
        draft = before;
        show(current);
      });
    } catch (err) {
      notice(err instanceof ApiError ? err.message : 'This file is not a backup of your site.');
    }
    file.value = '';
  });
  const githubAccount = (): Node[] => {
    if (!repo) return [];
    if (githubConnected) {
      return [
        card(
          'Publish to GitHub',
          h('p', { className: 'intro' }, `Connected to ${repo}. Every Save commits to GitHub and updates the live site.`),
          h(
            'div',
            { className: 'row' },
            h(
              'button',
              {
                type: 'button',
                className: 'button',
                onclick: async () => {
                  await api('DELETE', '/api/github-token');
                  githubConnected = false;
                  progress = '';
                  show('account');
                  notice('Disconnected from GitHub. Saves now stay in this browser.');
                },
              },
              'Disconnect GitHub',
            ),
          ),
        ),
      ];
    }
    return [
      card(
        'Publish to GitHub',
        h('p', { className: 'intro' }, 'Your saves stay in this browser now, and only you see them. Connect GitHub once, and every Save goes online for everybody.'),
        h('div', { className: 'row' }, h('button', { type: 'button', className: 'button is-main', onclick: connect }, connectLabel())),
      ),
    ];
  };
  /** Loads something from the earlier edits. Only when it was all of them, the next save lets go of them. */
  const loader = (label: string, all: boolean, take: () => any) =>
    h(
      'button',
      {
        type: 'button',
        className: 'button',
        onclick: () => {
          const before = draft;
          play.step();
          draft = take();
          olderUsed = all;
          show(all ? GROUPS[0].key : 'look');
          notice(all ? 'Your earlier edits are loaded. Check them, then save.' : 'Your earlier look is loaded. Check it, then save.', () => {
            draft = before;
            olderUsed = false;
            show(current);
          });
        },
      },
      label,
    );
  /** Edits of this browser that are not in use. */
  const earlier = (): Node[] => [
    card(
      'Your earlier edits',
      h('p', { className: 'intro' }, 'You saved these in this browser some time ago. They are not in use. "The look" is everything in the Playground, and "everything" also brings the texts of that time back.'),
      h(
        'div',
        { className: 'row' },
        loader('Load the look', false, () => ({ ...draft, look: { ...older.look } })),
        loader('Load everything', true, () => structuredClone(older)),
        h(
          'button',
          {
            type: 'button',
            className: 'button',
            onclick: async () => {
              if (!confirm('Delete your earlier edits? They cannot be brought back.')) return;
              await api('DELETE', '/api/old');
              older = null;
              show('account');
            },
          },
          'Delete them',
        ),
      ),
    ),
  ];
  return [
    head('Account'),
    ...(older && !olderUsed ? earlier() : []),
    ...(repo ? githubAccount() : [card('Password', form)]),
    card(
      'Backup',
      h('p', { className: 'intro' }, `${repo ? (githubConnected ? 'GitHub keeps every version' : 'Saves stay in this browser until you connect GitHub') : 'The server keeps your last 20 versions'}. You can also keep a copy yourself.`),
      h(
        'div',
        { className: 'row' },
        h(
          'button',
          {
            type: 'button',
            className: 'button',
            onclick: () => {
              const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
              h('a', { href: url, download: `resume-${new Date().toISOString().slice(0, 10)}.json` }).click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            },
          },
          'Download a copy',
        ),
        h('button', { type: 'button', className: 'button', onclick: () => file.click() }, 'Load a copy'),
        file,
        repo && !githubConnected && hasLocalChanges
          ? h(
              'button',
              {
                type: 'button',
                className: 'button',
                onclick: async () => {
                  if (!confirm('Go back to the site as it is online? Your edits in this browser are deleted.')) return;
                  await api('DELETE', '/api/local');
                  for (const k of Object.keys(fresh)) delete fresh[k];
                  const out = await api('GET', '/api/content');
                  draft = out.content;
                  tag = out.tag;
                  startFrom(out);
                  older = null;
                  olderUsed = false;
                  hasLocalChanges = false;
                  progress = '';
                  isSaved(draft);
                  play.paint();
                  show('account');
                  notice('Reset to the published site.');
                },
              },
              'Reset browser changes',
            )
          : null,
        repo ? h('a', { className: 'button', href: `https://github.com/${repo}/commits/${branch}/data/content.json`, target: '_blank', rel: 'noopener' }, 'All versions') : null,
      ),
    ),
    card(
      'This device',
      repo ? h('p', { className: 'intro' }, 'Signing out forgets your session and any saved token on this device. To switch a GitHub token off everywhere, ', outside('https://github.com/settings/personal-access-tokens', 'delete it on GitHub'), '.') : null,
      h('div', { className: repo ? 'row' : '' }, h('button', { type: 'button', className: 'button', onclick: async () => (await api('POST', '/api/logout', {}), (draft = undefined), location.reload()) }, 'Sign out')),
    ),
  ];
}

// --------------------------------------------------------------------- start

async function open() {
  let expired = false;
  const out = await api('GET', '/api/content').catch(async (err: ApiError) => {
    if (!githubConnected || err.status !== 401) throw err;
    // The token ran out or was deleted on GitHub. The panel opens without it, so a new one can be given.
    await api('DELETE', '/api/github-token');
    githubConnected = false;
    expired = true;
    return api('GET', '/api/content');
  });
  draft = out.content;
  tag = out.tag;
  startFrom(out);
  older = out.old ?? null;
  olderUsed = false;
  hasLocalChanges = Boolean(out.local);
  if (repo) {
    // Pictures that are in this browser only are shown from here.
    try {
      for (const [url, copy] of Object.entries<string>(JSON.parse(localStorage.getItem('demo-media') ?? '{}'))) if (String(copy).startsWith('data:')) fresh[url] ??= copy;
    } catch {
      // Not readable: the preview shows them once they are online.
    }
  }
  isSaved(draft);
  try {
    // The visits of the owner do not count, see shared/count.ts.
    localStorage.setItem('skipgc', 't');
  } catch {
    // This browser keeps nothing.
  }
  const connects = everywhere().catch(later);
  // In a new browser the numbers are there from the start.
  if (!readToken()) await connects;
  const left = unsavedLook();
  if (left) draft.look = left;
  progress = '';
  play = playground({
    saved: () => savedLook,
    look: () => draft.look,
    change: (look) => {
      draft.look = look;
      mark();
    },
    ready: send,
    kept: () => kept('GET'),
    keep: (look) => kept('POST', undefined, { look }),
    drop: (name) => kept('DELETE', `/api/looks?name=${encodeURIComponent(name)}`),
  });
  app.className = 'panel';
  app.replaceChildren(
    h('div', { className: 'side' }, me, nav),
    h('header', { className: 'bar' }, state, toggle, h('a', { className: 'button view', href: '/', target: '_blank', rel: 'noopener' }, glyph('open'), 'View site'), discard, go, save),
    main,
    h('aside', { className: 'preview', 'aria-label': 'Preview' }, play.stage),
  );
  previewing(false);
  live.on(nav, paintToday);
  live.go();
  show(expired ? 'account' : location.hash.slice(1) || GROUPS[0].key);
  if (expired) notice('GitHub does not accept the saved token any more. Paste a new one here to publish again.');
  else if (left)
    notice('Your last changes in the Playground were not saved. They are here again.', () => {
      draft.look = { ...savedLook };
      show(current);
    });
  else if (out.back) notice('Your saved changes are in use again. An update had put them aside.');
  else if (older && current !== 'account') notice('You saved another look in this browser before. It is not in use now.', () => show('account'), 'Show it');
  if (repo && githubConnected && (await nameOnline()) !== tag) publish('Your site is being updated');
}

window.addEventListener('hashchange', () => draft && show(location.hash.slice(1)));
window.addEventListener('beforeunload', (e) => dirty() && e.preventDefault());
window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && draft) {
    e.preventDefault();
    store();
  }
});

async function start() {
  const { signedIn, needsSetup, github = false } = await api<{ signedIn: boolean; needsSetup: boolean; github?: boolean }>('GET', '/api/session');
  githubConnected = Boolean(github);
  if (needsSetup) setup();
  else if (signedIn) await open();
  else signIn();
}
start().catch((err: ApiError) => {
  if (err.status === 401) return signIn();
  door(
    h(
      'div',
      { className: 'gate' },
      h('h1', {}, repo ? 'Your content did not load' : 'The admin panel needs the server'),
      h('p', {}, err.message),
      h('button', { type: 'button', className: 'button', onclick: () => location.reload() }, 'Try again'),
    ),
  );
});
