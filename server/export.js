// Writes the site as plain files to out/, for hosts without Node such as GitHub Pages.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, SECTIONS, slugs, workItems } from '../src/shared/render.js';
import { fillPage, policy } from './page.js';
import { rootDir, Store } from './store.js';

/**
 * @param {{ store?: Store, dist?: string, out?: string, origin?: string, repo?: string, branch?: string }} o
 * `origin` is the address the site will have. With `repo` ("owner/name") the admin panel is
 * part of it, and saves to that repository on GitHub.
 */
export async function exportSite({ store = new Store(), dist = join(rootDir, 'dist'), out = join(rootDir, 'out'), origin = '', repo = '', branch = 'main' }) {
  const [template, admin] = await Promise.all(['index.html', 'admin.html'].map((name) => readFile(join(dist, name), 'utf8'))).catch(() => {
    throw new Error('The site is not built yet. Run "npm run build" first.');
  });
  const { content } = await store.read();
  const source = await readFile(store.file);

  await rm(out, { recursive: true, force: true });
  await cp(dist, out, { recursive: true, filter: (from) => !/[\\/]admin\.html$/.test(from) && (repo !== '' || !/[\\/]assets[\\/]admin-[^\\/]*$/.test(from)) });
  await cp(store.media, join(out, 'media'), { recursive: true });

  /** A plain file cannot have headers, so the page says itself what it may load. */
  const guard = (html, rules, more = '') => html.replace('<head>', () => `<head>\n    <meta http-equiv="Content-Security-Policy" content="${rules}" />${more}`);
  const page = (path) => guard(fillPage(template, content, origin, path), policy({ look: content.look }));
  const put = async (name, text) => {
    const file = join(out, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  const paths = ['/', ...SECTIONS.flatMap((id) => [`/${id}`, ...(id === 'experience' ? slugs(workItems(content)) : Array.isArray(content[id]) ? slugs(content[id]) : []).map((key) => `/${id}/${key}`)])];
  await Promise.all([
    ...paths.map((path) => put(join(path, 'index.html'), page(path))),
    put('projects/index.html', page('/experience')),
    put('404.html', page('/')),
    // The name git gives to this content. The admin panel looks here to see when a save is online.
    put('version.txt', createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex')),
    ...(repo ? [put('admin/index.html', guard(admin, policy({ connect: 'https://api.github.com' }), `\n    <meta name="github" content="${esc(`${repo} ${branch}`)}" />`)), put('content.json', source)] : []),
  ]);
  return { pages: paths.length, linked: Boolean(content.site.url || origin) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // GitHub sets these two while it builds the site.
  const { GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch, SITE_URL: origin } = process.env;
  try {
    const { pages, linked } = await exportSite({ repo, branch, origin });
    console.log(`${pages} pages${repo ? ' and the admin panel' : ''} are in out/.${linked ? '' : ' Set the address of the site in the admin panel first if you want link previews to work.'}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
