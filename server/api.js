import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaType } from '../src/shared/media.js';
import { listRepos } from '../src/shared/repos.js';
import { cleanContent, ContentError } from '../src/shared/schema.js';
import { endCookie } from './auth.js';
import { Looks } from './looks.js';

const MAX_JSON = 1024 * 1024;
const MAX_MEDIA = 8 * 1024 * 1024;

const error = (status, message) => Object.assign(new Error(message), { status });

async function body(req, limit) {
  const tooBig = () => error(413, `That is too big. The limit is ${Math.round(limit / 1024 / 1024)} MB.`);
  if (Number(req.headers['content-length']) > limit) throw tooBig();
  const chunks = [];
  let size = 0;
  // The connection stays open on an error, so the answer still gets through.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooBig();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function json(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw error(415, 'Send JSON.');
  try {
    return JSON.parse((await body(req, MAX_JSON)).toString('utf8'));
  } catch (err) {
    throw err.status ? err : error(400, 'The request is not valid JSON.');
  }
}

export const reply = (res, status, data, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(data));
};

/** Only this site may send changes; a form or script on another site is refused. */
export function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] === undefined || req.headers['sec-fetch-site'] === 'same-origin';
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * Handles /api and /media for the dev server and the production server alike.
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<boolean>} false when the request is not for us
 */
export function createApi({ store, auth, looks = new Looks(store) }) {
  const proxy = process.env.TRUST_PROXY === '1';
  const ipOf = (req) => (proxy && String(req.headers['x-forwarded-for'] ?? '').split(',').pop()?.trim()) || req.socket.remoteAddress || '';
  const secure = (req) => Boolean(req.socket.encrypted) || (proxy && req.headers['x-forwarded-proto'] === 'https');

  const open = {
    'GET /api/session': async (req) => ({ signedIn: await auth.signedIn(req), needsSetup: await auth.needsSetup() }),
    'POST /api/setup': async (req, res) => {
      const { code, password } = await json(req);
      await auth.setup(code, password, ipOf(req));
      res.setHeader('Set-Cookie', auth.cookie(secure(req)));
      return { ok: true };
    },
    'POST /api/login': async (req, res) => {
      const { password } = await json(req);
      await auth.check(password, ipOf(req));
      res.setHeader('Set-Cookie', auth.cookie(secure(req)));
      return { ok: true };
    },
    'POST /api/logout': async (_req, res) => {
      res.setHeader('Set-Cookie', endCookie);
      return { ok: true };
    },
  };

  const owner = {
    'GET /api/content': async () => {
      const { content, tag } = await store.read();
      return { content, tag };
    },
    'PUT /api/content': async (req) => {
      const { content, tag } = await json(req);
      const saved = await store.write(content, tag);
      return { content: saved.content, tag: saved.tag };
    },
    /** Checks a backup file before the admin loads it as a draft. */
    'POST /api/check': async (req) => ({ content: cleanContent(await json(req)) }),
    /** The looks that were kept in the playground. */
    'GET /api/looks': async () => ({ kept: await looks.kept() }),
    'POST /api/looks': async (req) => ({ kept: await looks.keep((await json(req)).look) }),
    'DELETE /api/looks': async (_req, _res, url) => ({ kept: await looks.drop(url.searchParams.get('name')) }),
    'POST /api/media': async (req, _res, url) => ({ url: await store.addMedia(await body(req, MAX_MEDIA), url.searchParams.get('name') ?? '') }),
    'POST /api/password': async (req, res) => {
      const { current, next } = await json(req);
      await auth.check(current, ipOf(req));
      await auth.setPassword(next);
      res.setHeader('Set-Cookie', auth.cookie(secure(req)));
      return { ok: true };
    },
    'GET /api/github': async (_req, _res, url) => ({ repos: await listRepos(url.searchParams.get('user') ?? '', { 'User-Agent': 'resume-site' }) }),
  };

  return async (req, res) => {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/media/')) return media(req, res, url.pathname);
    if (!url.pathname.startsWith('/api/')) return false;
    const key = `${req.method} ${url.pathname}`;
    try {
      if (req.method !== 'GET' && !sameSite(req)) throw error(403, 'This request came from another site.');
      let run = open[key];
      if (!run && owner[key]) {
        if (!(await auth.signedIn(req))) throw error(401, 'Sign in first.');
        run = owner[key];
      }
      if (!run) throw error(404, 'There is nothing here.');
      reply(res, 200, await run(req, res, url));
    } catch (err) {
      const status = err instanceof ContentError ? 422 : (err.status ?? 500);
      if (status === 500) console.error(err);
      reply(res, status, { error: status === 500 ? 'Something went wrong on the server. Its log has the details.' : err.message, path: err.path }, err.retry ? { 'Retry-After': String(err.retry) } : {});
      if (!req.complete) req.resume();
    }
    return true;
  };

  async function media(req, res, pathname) {
    const name = decodeURIComponent(pathname.slice('/media/'.length));
    const type = mediaType(name);
    const file = join(store.media, name);
    const info = /^[\w][\w.-]*$/.test(name) && type ? await stat(file).catch(() => null) : null;
    if (!info?.isFile() || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return true;
    }
    const etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
    const headers = {
      'Content-Type': type,
      'Cache-Control': 'public, max-age=604800',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
      ...(type === 'application/pdf' ? { 'Content-Disposition': `inline; filename="${name}"` } : {}),
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    res.writeHead(200, { ...headers, 'Content-Length': info.size });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
    return true;
  }
}
