// Writes the site as plain files to out/, for hosts without Node such as GitHub Pages.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ANY_COUNTER } from '../src/shared/counter.js';
import { baseOf, pathsOf, robots, sitemap } from '../src/shared/head.js';
import { downloadsOf, freshen, packages } from '../src/shared/pub.js';
import { esc, pdfPath, pdfUrl } from '../src/shared/render.js';
import { numbersOf } from './numbers.js';
import { fillPage, fillPaper, PAPERS, policy } from './page.js';
import { pdfOf } from './pdf.js';
import { sharePicture } from './share.js';
import { createSite } from './site.js';
import { rootDir, Store } from './store.js';

/**
 * @param {{ store?: Store, dist?: string, out?: string, origin?: string, repo?: string, branch?: string, changed?: string, loads?: typeof downloadsOf, counts?: typeof numbersOf }} o
 * `origin` is the address the site will have. With `repo` ("owner/name") the admin panel is
 * part of it, and saves to that repository on GitHub. `changed` is the day of the last change,
 * `loads` finds out how often a package was downloaded, and `counts` how many people came.
 */
export async function exportSite({ store = new Store(), dist = join(rootDir, 'dist'), out = join(rootDir, 'out'), origin = '', repo = '', branch = 'main', changed = '', loads = downloadsOf, counts = numbersOf }) {
  const [template, admin, simple, print] = await Promise.all(['index', 'admin', 'simple', 'print'].map((name) => readFile(join(dist, `${name}.html`), 'utf8'))).catch(() => {
    throw new Error('The site is not built yet. Run "npm run build" first.');
  });
  const { content } = await store.read();
  const source = await readFile(store.file);
  /** The token of the visitor counter, locked, for the panel in other browsers. */
  const counter = await readFile(join(dirname(store.file), 'counter.json')).catch(() => null);

  await rm(out, { recursive: true, force: true });
  await cp(dist, out, { recursive: true, filter: (from) => !/[\\/](?:admin|simple|print)\.html$/.test(from) && (repo !== '' || !/[\\/]assets[\\/]admin-[^\\/]*$/.test(from)) });
  await cp(store.media, join(out, 'media'), { recursive: true });

  /** A plain file cannot have headers, so the page says itself what it may load. */
  const guard = (html, rules, more = '') => html.replace('<head>', () => `<head>\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />${more}`);
  // Not everybody can open pub.dev, so the pages have the number of today. The content stays as it is.
  const numbers = new Map(await Promise.all(packages(content).map(async (name) => /** @type {[string, number | null]} */ ([name, await loads(name)]))));
  /** For the page Visitors of the panel. */
  const visitors = repo ? await counts(content, { before: origin && `${origin}/numbers.json` }) : null;
  const plain = ({ html, ...rules }) => guard(freshen(html, numbers), policy(rules));
  const put = async (name, text) => {
    const file = join(out, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };

  // The PDF and the picture for shared links are made from the finished site.
  const base = baseOf(content, origin);
  const linked = Boolean(base);
  // When the owner gives out a file of their own, nobody needs the PDF.
  const own = pdfUrl(content) !== pdfPath(content);
  const { server } = await createSite({ store, dist, home: origin });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${server.address().port}/`;
  const [pdf, picture] = await Promise.all([
    own ? null : pdfOf(store)(`${at}print/`),
    // An app only finds a picture by its full address.
    linked ? sharePicture(at).catch((err) => void console.warn(`The picture for shared links was not made: ${String(err.message).split('\n')[0]}. The photo takes its place.`)) : null,
  ]);
  server.close();
  server.closeAllConnections();
  if (pdf) await put(pdfPath(content), pdf);
  if (picture) await put('share.jpg', picture);
  // Apps keep a picture for long. Another one gets another address, so they take it.
  const share = picture ? `/share.jpg?v=${createHash('sha1').update(picture).digest('hex').slice(0, 8)}` : '';

  const page = (path, hidden = false) => plain(fillPage(template, content, origin, path, { share, changed, hidden }));
  const paths = pathsOf(content);
  await Promise.all([
    ...paths.map((path) => put(join(path, 'index.html'), page(path))),
    put('projects/index.html', page('/experience')),
    ...Object.entries({ simple, print }).map(([kind, html]) => put(`${kind}/index.html`, plain(fillPaper(html, kind, content, origin, share)))),
    put('404.html', page('/', true)),
    put('robots.txt', robots(base)),
    ...(linked ? [put('sitemap.xml', sitemap(content, base, changed))] : []),
    // The name git gives to this content. The admin panel looks here to see when a save is online.
    put('version.txt', createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex')),
    ...(repo ? [put('admin/index.html', guard(admin, policy({ connect: `https://api.github.com ${ANY_COUNTER}` }), `\n    <meta name="github" content="${esc(`${repo} ${branch}`)}" />`)), put('content.json', source), ...(visitors ? [put('numbers.json', JSON.stringify(visitors))] : []), ...(counter ? [put('counter.json', counter)] : [])] : []),
  ]);
  return { pages: paths.length + Object.keys(PAPERS).length, linked, pdf: own || Boolean(pdf), picture: Boolean(picture) };
}

/** The day of the last change of the content, as far as git knows it. */
const lastChange = async (/** @type {string} */ file) => {
  try {
    return (await promisify(execFile)('git', ['log', '-1', '--format=%cs', '--', file], { cwd: dirname(file) })).stdout.trim();
  } catch {
    return '';
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // GitHub sets these two while it builds the site.
  const { GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch, SITE_URL: origin } = process.env;
  try {
    const store = new Store();
    const { pages, linked, pdf } = await exportSite({ store, repo, branch, origin, changed: await lastChange(store.file) });
    console.log(`${pages} pages${repo ? ' and the admin panel' : ''} are in out/.${linked ? '' : ' Set the address of the site in the admin panel first if you want link previews to work.'}`);
    if (!pdf) throw new Error('There is no PDF for the PDF button. Upload one in the admin panel under Profile.');
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
