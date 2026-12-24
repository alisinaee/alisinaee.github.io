import { onTop } from '../shared/edits.js';
import { dropLook, joinLooks, keepLook, readKept } from '../shared/kept.js';
import { contentHash } from '../shared/look.js';
import { mediaName } from '../shared/media.js';
import { settled } from '../shared/own.ts';
import { listRepos } from '../shared/repos.js';
import { cleanContent, ContentError, GROUPS } from '../shared/schema.js';
import { ApiError, type Api } from './api.ts';
import { keyOf, SESSION } from './vault.ts';

// GitHub Pages has no server, so there the panel does the work of the server itself. It keeps
// everything in the repository that the site is built from. A save is one commit, and after
// every commit GitHub builds the site again and puts it online.
//
// That needs a GitHub token. Without one a save stays in this browser, and only this browser
// shows it. The name and the password open no more than that: whoever reads this file could
// get past them, so they are no lock. The token is.

const KEY = 'github-token';
/** the edits of this browser, and the version that was online when they were saved */
const DEMO_CONTENT = 'demo-content';
const DEMO_FROM = 'demo-from';
/** the fingerprint of that version, from older panels that kept nothing else */
const DEMO_BASE = 'demo-base';
/** what the site made of them, see shared/own.ts */
const DEMO_SHOWN = 'demo-shown';
const DEMO_LOOKS = 'demo-looks';
const DEMO_MEDIA = 'demo-media';
/** edits that are not in use now, and what they started from */
const DEMO_OLD = 'demo-old';
const DEMO_OLD_FROM = 'demo-old-from';
/** says that they are not in use because GitHub is, see shared/own.ts */
const DEMO_WAIT = 'demo-wait';
/** "name:password", hashed */
const ACCOUNT = '36c8ee0270a91d0d2dea3893c9ec3c1e538ea85675974e5af520294f369d77e1';
const CONTENT = 'data/content.json';
const LOOKS = 'data/looks.json';
const COUNTER = 'data/counter.json';

type Files = [path: string, file: Blob][];

const asFile = (data: unknown) => new Blob([`${JSON.stringify(data, null, 2)}\n`]);

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readJsonStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function base64(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let out = '';
  // In pieces, because one call cannot take millions of values.
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/** Back from the form in which this browser keeps a file. */
function fromData(url: string) {
  const [head, body] = url.split(',');
  return new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: /^data:([^;,]*)/.exec(head)?.[1] });
}

/** Content that this browser keeps, or nothing when it does not fit the site any more. */
function readable(key: string): any {
  try {
    const found = readJsonStorage<unknown>(key);
    return found && cleanContent(found);
  } catch {
    return null;
  }
}

/** Edits on top of the version that is online. Nothing when there are none, or when they cannot be read. */
function edited(kept: { edits: any; from?: any } | null, online: any): any {
  try {
    return kept?.edits ? onTop(kept, online) : null;
  } catch {
    return null;
  }
}

/** Keeps all of these in this browser, or none of them. */
function keepAll(values: Record<string, string>) {
  const before = Object.keys(values).map((key) => [key, localStorage.getItem(key)] as const);
  try {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
  } catch {
    for (const [key, value] of before) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);
    throw new ApiError('Browser storage is full. Try smaller images or connect GitHub.', 413);
  }
}

/** With GitHub the site is what is there. Edits of this browser wait until they are loaded or deleted. Of the ones that waited before, the look goes to the kept looks. */
function setAside() {
  const [edits, from, old] = [DEMO_CONTENT, DEMO_FROM, DEMO_OLD].map((key) => localStorage.getItem(key));
  if (edits || old) localStorage.setItem(DEMO_WAIT, '1');
  if (!edits || !readable(DEMO_CONTENT)) return;
  const before = readable(DEMO_OLD);
  for (const key of [DEMO_CONTENT, DEMO_FROM, DEMO_BASE, DEMO_SHOWN, DEMO_OLD_FROM]) localStorage.removeItem(key);
  localStorage.setItem(DEMO_OLD, edits);
  if (from) localStorage.setItem(DEMO_OLD_FROM, from);
  if (!before) return;
  try {
    localStorage.setItem(DEMO_LOOKS, JSON.stringify(joinLooks(readKept(readJsonStorage(DEMO_LOOKS)), [{ name: '', look: before.look }])));
  } catch {
    // No room for one more look. That is no reason not to open.
  }
}

/** Answers the same addresses as the server, but from a repository. @param repo "owner/name" */
export function repository(repo: string, branch: string, account = ACCOUNT): Api {
  const at = `/repos/${repo}`;
  let token = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? '';
  let signedIn = sessionStorage.getItem(SESSION) !== null || localStorage.getItem(SESSION) !== null || token !== '';
  /** The content that is online, as text, so nothing can change it by accident. */
  let published = '';
  /** Files that were chosen but not saved yet, by their address on the site. */
  const waiting = new Map<string, Blob>();

  async function ask<T = any>(method: string, path: string, data?: unknown, key = token): Promise<T> {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      // Browsers may keep an answer for a minute, but an edit has to start from what is there now.
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${key}`, 'X-GitHub-Api-Version': '2026-03-10', ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(60_000),
    }).catch(() => {
      throw new ApiError('GitHub did not answer. Check your connection and try again.', 0);
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok) return out;
    if (res.status === 401) throw new ApiError('GitHub does not accept this token. Copy it again, or make a new one.', 401);
    if (res.status === 429 || res.headers.has('retry-after') || res.headers.get('x-ratelimit-remaining') === '0') throw new ApiError('GitHub asks for a short break. Try again in a few minutes.', 429);
    if (res.status === 403) throw new ApiError(`This token may not change ${repo}. On GitHub, pick that repository for it, with Contents: Read and write.`, 403);
    throw new ApiError(`GitHub answered with an error (${res.status}). ${out.message ?? ''}`.trim(), res.status);
  }

  async function read(path: string, ref = branch): Promise<{ data: any; sha: string }> {
    const { content, sha } = await ask('GET', `${at}/contents/${path}?ref=${encodeURIComponent(ref)}`);
    return { data: JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(content), (c) => c.charCodeAt(0)))), sha };
  }

  /**
   * Adds one commit to the branch. `make` gets the commit that it will sit on. If somebody
   * else was faster it is asked again, so nobody's work is ever written over.
   * @returns the names GitHub gave the files, by their path
   */
  async function commit(make: (head: string) => Promise<{ message: string; files: Files }>) {
    const me = await ask('GET', '/user');
    // Commits are public for ever. This is the address GitHub gives to every account for them.
    const who = { name: me.name || me.login, email: `${me.id}+${me.login}@users.noreply.github.com` };
    for (let tries = 1; ; tries++) {
      const { commit: head } = await ask('GET', `${at}/branches/${encodeURIComponent(branch)}`);
      const { message, files } = await make(head.sha);
      const tree = await Promise.all(
        files.map(async ([path, file]) => {
          const { sha } = await ask<{ sha: string }>('POST', `${at}/git/blobs`, { content: await base64(file), encoding: 'base64' });
          return { path, mode: '100644', type: 'blob', sha };
        }),
      );
      const before = head.commit.tree.sha;
      const after = (await ask('POST', `${at}/git/trees`, { base_tree: before, tree })).sha;
      if (after !== before) {
        const { sha } = await ask('POST', `${at}/git/commits`, { message, tree: after, parents: [head.sha], author: who, committer: who });
        try {
          await ask('PATCH', `${at}/git/refs/heads/${branch}`, { sha, force: false });
        } catch (err) {
          if (tries < 4 && (err as ApiError).status === 422) continue;
          throw err;
        }
      }
      return new Map(tree.map((f) => [f.path, f.sha]));
    }
  }

  const looks = async (ref?: string) => {
    const file = await read(LOOKS, ref).catch((err: ApiError) => {
      if (err.status === 404) return { data: [] };
      throw err;
    });
    return readKept(file.data);
  };
  /** Kept looks are not part of the site, so it does not have to be built again for them. */
  async function changeLooks(message: string, edit: (kept: Awaited<ReturnType<typeof looks>>) => Awaited<ReturnType<typeof looks>>) {
    let kept: Awaited<ReturnType<typeof looks>> = [];
    await commit(async (head) => {
      kept = edit(await looks(head));
      return { message: `${message} [skip ci]`, files: [[LOOKS, asFile(kept)]] };
    });
    return { kept };
  }

  function forgetToken() {
    token = '';
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  }

  function forgetAll() {
    forgetToken();
    signedIn = false;
    sessionStorage.removeItem(SESSION);
    localStorage.removeItem(SESSION);
  }

  /** Deletes the edits of this browser. Looks that were kept stay, they have their own buttons. */
  function clearLocal() {
    for (const key of [DEMO_CONTENT, DEMO_FROM, DEMO_BASE, DEMO_SHOWN, DEMO_OLD, DEMO_OLD_FROM, DEMO_WAIT, DEMO_MEDIA]) localStorage.removeItem(key);
  }

  /** Edits that are not in use, as they would look on the version that is online. */
  const waitingEdits = (online: any) => edited({ edits: readJsonStorage(DEMO_OLD), from: readJsonStorage(DEMO_OLD_FROM) }, online);

  async function readPublishedContent() {
    const res = await fetch('/content.json', { cache: 'no-store' }).catch(() => {
      throw new ApiError('Could not load the published content. Check your connection and try again.', 0);
    });
    if (!res.ok) throw new ApiError(`Could not load the published content (${res.status}).`, res.status);
    return res.json().catch(() => {
      throw new ApiError('The published content could not be read.', 500);
    });
  }

  const localLooks = () => readKept(readJsonStorage(DEMO_LOOKS));
  const saveLocalLooks = (kept: Awaited<ReturnType<typeof looks>>) => {
    try {
      localStorage.setItem(DEMO_LOOKS, JSON.stringify(kept));
    } catch {
      throw new ApiError('Browser storage is full. Remove a kept look or connect GitHub.', 413);
    }
    return { kept };
  };

  const routes: Record<string, (data: any, query: URLSearchParams) => Promise<unknown>> = {
    'GET /api/session': async () => ({ signedIn, needsSetup: false, github: token !== '' }),
    'POST /api/login': async ({ username, password, stay = false }) => {
      const hash = await sha256Hex(`${String(username ?? '').trim()}:${String(password ?? '')}`);
      if (hash !== account) throw new ApiError('Wrong username or password.', 401);
      sessionStorage.removeItem(SESSION);
      localStorage.removeItem(SESSION);
      signedIn = true;
      (stay ? localStorage : sessionStorage).setItem(SESSION, await keyOf(String(username).trim(), String(password)));
      return { ok: true, github: token !== '' };
    },
    'POST /api/github-token': async ({ token: rawToken, stay = localStorage.getItem(KEY) !== null }) => {
      const key = String(rawToken ?? '').trim();
      // An empty file that belongs to nothing: the only way to find out if a token may write.
      await ask('POST', `${at}/git/blobs`, { content: '', encoding: 'utf-8' }, key);
      forgetToken();
      token = key;
      signedIn = true;
      (stay ? localStorage : sessionStorage).setItem(KEY, key);
      // From now on the site is what GitHub has. Edits of this browser wait until they are published.
      setAside();
      return { ok: true, github: true };
    },
    'DELETE /api/github-token': async () => {
      forgetToken();
      localStorage.removeItem(DEMO_WAIT);
      return { ok: true, github: false };
    },
    'POST /api/logout': async () => (forgetAll(), { ok: true }),
    'DELETE /api/local': async () => (clearLocal(), { ok: true }),
    'DELETE /api/old': async () => {
      for (const key of [DEMO_OLD, DEMO_OLD_FROM, DEMO_WAIT]) localStorage.removeItem(key);
      if (!localStorage.getItem(DEMO_CONTENT)) localStorage.removeItem(DEMO_MEDIA);
      return { ok: true };
    },

    // `online` is the version of the site, `base` its name. `old` are edits that are not in use.
    'GET /api/content': async () => {
      if (token !== '') {
        const { data, sha } = await read(CONTENT);
        const content = cleanContent(data);
        return { content, tag: sha, base: contentHash(content), old: waitingEdits(content) };
      }
      const online = cleanContent(await readPublishedContent());
      published = JSON.stringify(online);
      const kept = await settled(online).catch(() => null);
      const mine = edited(kept, online);
      return { content: structuredClone(mine ?? online), tag: mine ? 'local' : 'published', local: mine !== null, online, base: contentHash(online), old: waitingEdits(online), back: mine !== null && kept!.back };
    },
    'PUT /api/content': async ({ content, tag }) => {
      const clean = cleanContent(content);
      if (token === '') {
        published ||= JSON.stringify(cleanContent(await readPublishedContent()));
        keepAll({ [DEMO_CONTENT]: JSON.stringify(clean), [DEMO_FROM]: published });
        for (const key of [DEMO_BASE, DEMO_SHOWN]) localStorage.removeItem(key);
        return { content: clean, tag: 'local', local: true };
      }
      // Files and looks that this browser kept while there was no token go along.
      for (const [url, file] of Object.entries(readJsonStorage<Record<string, string>>(DEMO_MEDIA) ?? {})) if (!waiting.has(url)) waiting.set(url, fromData(file));
      const mine = localLooks();
      const words = JSON.stringify(clean);
      const used = [...waiting].filter(([url]) => words.includes(`"${url}"`));
      const names = await commit(async (head) => {
        const now = await read(CONTENT, head);
        if (tag && now.sha !== tag) throw new ApiError('The content was changed somewhere else since you opened it.', 409);
        // Settings that came with an update are not something the owner changed.
        const before = cleanContent(now.data);
        const parts = GROUPS.filter((g) => JSON.stringify(before[g.key]) !== JSON.stringify(clean[g.key])).map((g) => g.label.toLowerCase());
        return { message: `Update ${parts.join(', ') || 'the content'}`, files: [[CONTENT, asFile(clean)], ...used.map(([url, file]): Files[number] => [`data${url}`, file]), ...(mine.length ? [[LOOKS, asFile(joinLooks(await looks(head), mine))] as Files[number]] : [])] };
      });
      for (const [url] of used) waiting.delete(url);
      localStorage.removeItem(DEMO_LOOKS);
      if (!localStorage.getItem(DEMO_OLD)) localStorage.removeItem(DEMO_MEDIA);
      return { content: clean, tag: names.get(CONTENT) };
    },
    'POST /api/check': async (data) => ({ content: cleanContent(data) }),
    'POST /api/media': async (file: Blob, query) => {
      const url = `/media/${await mediaName(new Uint8Array(await file.arrayBuffer()), query.get('name') ?? '')}`;
      if (token === '') {
        try {
          const kept = readJsonStorage<Record<string, string>>(DEMO_MEDIA) ?? {};
          kept[url] = `data:${file.type || 'application/octet-stream'};base64,${await base64(file)}`;
          localStorage.setItem(DEMO_MEDIA, JSON.stringify(kept));
        } catch {
          throw new ApiError('This file is too big to keep in this browser. Connect GitHub under Account first.', 413);
        }
      }
      waiting.set(url, file);
      return { url };
    },

    'GET /api/looks': async () => ({ kept: token !== '' ? await looks() : localLooks() }),
    'POST /api/looks': ({ look }) =>
      token !== '' ? changeLooks('Keep a look', (kept) => keepLook(kept, look)) : Promise.resolve(saveLocalLooks(keepLook(localLooks(), look))),
    'DELETE /api/looks': (_data, query) =>
      token !== ''
        ? changeLooks('Remove a kept look', (kept) => dropLook(kept, query.get('name')))
        : Promise.resolve(saveLocalLooks(dropLook(localLooks(), query.get('name')))),

    // The token of the visitor counter for all browsers, locked, see vault.ts.
    'GET /api/counter': async () => {
      if (token !== '') return (await read(COUNTER).catch(() => ({ data: {} }))).data;
      const res = await fetch('/counter.json', { cache: 'no-store', signal: AbortSignal.timeout(4_000) }).catch(() => null);
      return res?.ok ? res.json().catch(() => ({})) : {};
    },
    'PUT /api/counter': async ({ counter, box }) => {
      if (token === '') throw new ApiError('Connect GitHub under Account first.', 400);
      await commit(async () => ({ message: 'Connect the visitor numbers in every browser', files: [[COUNTER, asFile({ counter, box })]] }));
      return { ok: true };
    },

    'GET /api/github': async (_data, query) => ({ repos: await listRepos(query.get('user') ?? '', token ? { Authorization: `Bearer ${token}` } : {}) }),
  };

  return async (method, url, data) => {
    const { pathname, searchParams } = new URL(url, 'http://local');
    try {
      return (await routes[`${method} ${pathname}`](data, searchParams)) as any;
    } catch (err) {
      throw err instanceof ContentError ? new ApiError(err.message, 422, err.path) : err;
    }
  };
}
