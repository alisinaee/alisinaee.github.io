import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { ANY_COUNTER } from '../src/shared/counter.js';
import { baseOf, pageOf, robots, sitemap } from '../src/shared/head.js';
import { pdfPath, sceneOf } from '../src/shared/render.js';
import { createApi } from './api.js';
import { Auth } from './auth.js';
import { numbersOf } from './numbers.js';
import { fillPage, fillPaper, originOf, PAPERS, policy } from './page.js';
import { pdfOf } from './pdf.js';
import { rootDir, Store } from './store.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
/** Only as a header can a page also say who may show it in a frame. */
const rules = (page) => `${policy(page)}; frame-ancestors 'self'`;
const SECURITY = {
  'Content-Security-Policy': rules(),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const brotli = promisify(brotliCompress);
const zip = promisify(gzip);

/** Loads a built file once, compressed ahead of time. */
async function pack(body, type) {
  const text = !/font|image\/(?!svg)/.test(type);
  const [br, gz] = text ? await Promise.all([brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }), zip(body, { level: 9 })]) : [];
  return { body, br, gz, type, etag: `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"` };
}

function send(req, res, file, cache, status = 200) {
  const headers = { ...SECURITY, ...(file.policy ? { 'Content-Security-Policy': file.policy } : {}), 'Content-Type': file.type, 'Cache-Control': cache, ETag: file.etag, Vary: 'Accept-Encoding' };
  if (req.headers['if-none-match'] === file.etag && status === 200) {
    res.writeHead(304, headers);
    return res.end();
  }
  const accepts = String(req.headers['accept-encoding'] ?? '');
  const [body, encoding] = file.br && /\bbr\b/.test(accepts) ? [file.br, 'br'] : file.gz && /\bgzip\b/.test(accepts) ? [file.gz, 'gzip'] : [file.body, null];
  res.writeHead(status, { ...headers, 'Content-Length': body.length, ...(encoding ? { 'Content-Encoding': encoding } : {}) });
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** Answers for the address of the PDF, for this server and the one in development. The browser that prints it asks the same server. */
export const sendPdf = (store, pdf) => async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
  if (!path.endsWith('.pdf') || (req.method !== 'GET' && req.method !== 'HEAD') || path !== pdfPath((await store.read()).content)) return false;
  const { localAddress, localPort } = req.socket;
  const here = localAddress.replace(/^::ffff:/, '');
  const file = await pdf(`http://${here.includes(':') ? `[${here}]` : here}:${localPort}/print/`);
  if (!file) return false;
  res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': file.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : file);
  return true;
};

/** @param {{ store?: Store, dist?: string, home?: string }} [o] `home` is the address of the site, when it is not the one that visitors use here */
export async function createSite({ store = new Store(), dist = join(rootDir, 'dist'), home } = {}) {
  const auth = new Auth(store.dir);
  const api = createApi({ store, auth });
  const files = new Map();
  const names = await readdir(dist, { recursive: true, withFileTypes: true }).catch(() => {
    throw new Error('The site is not built yet. Run "npm run build" first.');
  });
  await Promise.all(
    names
      .filter((f) => f.isFile() && TYPES[extname(f.name)])
      .map(async (f) => {
        const full = join(f.parentPath ?? f.path, f.name);
        const url = `/${full.slice(dist.length + 1).split(/[\\/]/).join('/')}`;
        files.set(url, await pack(await readFile(full), TYPES[extname(f.name)]));
      }),
  );
  const pdf = sendPdf(store, pdfOf(store));
  const template = (name) => files.get(`/${name}.html`).body.toString('utf8');
  const pages = new Map();

  async function page(req, path, hidden = false) {
    const { content, tag } = await store.read();
    const origin = home ?? originOf(req);
    const kind = PAPERS[path];
    const key = `${tag}|${origin}|${kind ?? pageOf(content, path).path}|${hidden}`;
    if (!pages.has(key)) {
      if (pages.size > 60) pages.clear();
      const { html, ...may } = kind ? fillPaper(template(kind), kind, content, origin) : fillPage(template('index'), content, origin, path, { hidden });
      pages.set(key, { ...(await pack(Buffer.from(html), TYPES['.html'])), policy: rules(may) });
    }
    return pages.get(key);
  }

  /** How many people came, asked again after a quarter of an hour. */
  let visitors = { at: 0, all: /** @type {ReturnType<typeof numbersOf> | null} */ (null) };

  const server = createServer(async (req, res) => {
    try {
      if ((await api(req, res)) || (await pdf(req, res))) return;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end();
      }
      const path = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/(?<=.)\/$/, '');
      if (path === '/admin') return send(req, res, { ...files.get('/admin.html'), policy: rules({ connect: ANY_COUNTER }) }, 'no-cache');
      if (path === '/numbers.json') {
        if (visitors.at < Date.now() - 900_000) visitors = { at: Date.now(), all: numbersOf((await store.read()).content) };
        return send(req, res, await pack(Buffer.from(JSON.stringify(await visitors.all)), TYPES['.json']), 'no-cache');
      }
      if (path === '/robots.txt' || path === '/sitemap.xml') {
        const { content } = await store.read();
        const base = baseOf(content, home ?? originOf(req));
        const text = path === '/robots.txt' ? robots(base) : sitemap(content, base);
        return send(req, res, await pack(Buffer.from(text), TYPES[extname(path)]), 'no-cache');
      }
      const file = files.get(path);
      if (file && extname(path) !== '.html') return send(req, res, file, path.startsWith('/assets/') || path.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
      const known = path === '/' || path === '/index.html' || PAPERS[path] || sceneOf(path) !== 'home';
      return send(req, res, await page(req, known ? path : '/', !known), 'no-cache', known ? 200 : 404);
    } catch (err) {
      const bad = err instanceof URIError;
      if (!bad) console.error(err);
      if (!res.headersSent) res.writeHead(bad ? 400 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(bad ? 'Bad address' : 'Something went wrong.');
    }
  });
  server.headersTimeout = 15_000;
  server.requestTimeout = 60_000;
  return { server, auth, store };
}
