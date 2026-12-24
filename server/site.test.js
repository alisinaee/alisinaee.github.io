import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { pageOf, pathsOf, renderHead, robots, short, sitemap } from '../src/shared/head.js';
import { logoOf } from '../src/shared/logos.js';
import { FACES, familyOf, fontFile } from '../src/shared/look.js';
import { paperHead, renderPaper } from '../src/shared/paper.js';
import { formatDownloads, json, parseDownloads, pdfPath, renderApp, safeUrl, slug, slugs, whole, brief } from '../src/shared/render.js';
import { AREAS, DEFAULT_LOOK, LOOK, PRESETS, SETTINGS, withPreset } from '../src/shared/settings.js';
import { thisTime, WAYS } from '../src/site/dynamic.ts';
import { cleanContent, cleanLook, ContentError } from '../src/shared/schema.js';
import { exportSite } from './export.js';
import { createLab } from './lab.js';
import { Looks } from './looks.js';
import { describe as withWords } from './pdf.js';
import { DRAWN } from './share.js';
import { PNG, sample } from './sample.js';
import { createSite } from './site.js';
import { rootDir, Store } from './store.js';

const copy = () => structuredClone(sample);
const secret = () => randomBytes(12).toString('hex');
/** The built pages, as far as the server fills them. */
const PAGES = ['index', 'admin', 'simple', 'print'];

/** The picture that the pretend browser takes: the address and the size of the page, and what the page was told before it opened. */
const CAMERA = `
import { createReadStream, createWriteStream } from 'node:fs';
const answers = createWriteStream('', { fd: 4 });
const seen = {};
const does = {
  'Target.createTarget': () => ({ targetId: 'page' }),
  'Target.attachToTarget': ({ targetId }) => ({ sessionId: targetId + '-1' }),
  'Emulation.setDeviceMetricsOverride': ({ width, height }) => void (seen.size = [width, height]),
  'Page.addScriptToEvaluateOnNewDocument': ({ source }) => void (seen.source = source),
  'Page.navigate': ({ url }) => ((seen.url = url), {}),
  'Runtime.evaluate': () => ({ result: { value: ++seen.asked > 1 } }),
  'Page.captureScreenshot': () => ({ data: Buffer.from(JSON.stringify(seen)).toString('base64') }),
};
seen.asked = 0;
let rest = '';
createReadStream('', { fd: 3, encoding: 'utf8' }).on('data', (part) => {
  const orders = (rest + part).split('\\0');
  rest = orders.pop();
  for (const { id, method, params, sessionId } of orders.map((o) => JSON.parse(o))) {
    const lost = !method.startsWith('Target.') && sessionId !== 'page-1';
    answers.write(JSON.stringify(lost ? { id, error: { message: 'no such page' } } : { id, result: does[method]?.(params) ?? {} }) + '\\0');
  }
});
`;

/** In the place of Chrome: it "prints" the address of the page, and notes every time it is asked. */
let browser;
before(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'resume-browser-'));
  const path = join(dir, 'browser');
  const notes = join(dir, 'notes');
  await writeFile(join(dir, 'camera.mjs'), CAMERA);
  await writeFile(path, `#!/bin/sh\n[ -f "${dir}/broken" ] && exit 1\nfor a in "$@"; do case "$a" in --print-to-pdf=*) file="\${a#*=}";; --remote-debugging-pipe) exec "${process.execPath}" "${dir}/camera.mjs";; esac; done\necho "$a" >> "${notes}"\nprintf '%%PDF-1.4 %s' "$a" > "$file"\n`);
  await chmod(path, 0o755);
  process.env.CHROME_PATH = path;
  browser = {
    printed: async () => (await readFile(notes, 'utf8').catch(() => '')).split('\n').filter(Boolean),
    breaks: (yes) => (yes ? writeFile(join(dir, 'broken'), '') : rm(join(dir, 'broken'), { force: true })),
    dir,
  };
});
after(() => rm(browser.dir, { recursive: true, force: true }));

/** A site with its own copy of the data, on a free port. */
async function launch() {
  const dir = await mkdtemp(join(tmpdir(), 'resume-test-'));
  const dist = join(dir, 'dist');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await Promise.all([
    ...PAGES.map((name) => cp(join(rootDir, `${name}.html`), join(dist, `${name}.html`))),
    writeFile(join(dist, 'assets', 'index-abc.js'), `// ${'x'.repeat(2000)}`),
    mkdir(join(dir, 'data', 'media'), { recursive: true }),
  ]);
  await writeFile(join(dir, 'data', 'content.json'), JSON.stringify(sample));
  const site = await createSite({ store: new Store(join(dir, 'data')), dist });
  await new Promise((ok) => site.server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${site.server.address().port}`;
  let cookie = '';
  const call = async (method, path, data, headers = {}) => {
    const raw = Buffer.isBuffer(data);
    const res = await fetch(base + path, {
      method,
      headers: { ...(data === undefined ? {} : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: data === undefined ? undefined : raw ? data : JSON.stringify(data),
    });
    return { status: res.status, headers: res.headers, data: await (res.headers.get('content-type')?.includes('json') ? res.json() : res.text()) };
  };
  return {
    ...site,
    dir,
    base,
    call,
    use: (c) => (cookie = c),
    cookie: () => cookie,
    signIn: async (password) => {
      const res = await call('POST', '/api/setup', { code: site.auth.setupCode, password });
      assert.equal(res.status, 200);
      cookie = res.headers.get('set-cookie').split(';')[0];
    },
    stop: async () => {
      site.server.closeAllConnections();
      await new Promise((ok) => site.server.close(ok));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

describe('content', () => {
  test('the saved content is valid and stays the same when it is checked again', async () => {
    const real = JSON.parse(await readFile(join(rootDir, 'data', 'content.json'), 'utf8'));
    const once = cleanContent(real);
    assert.deepEqual(cleanContent(once), once);
    assert.equal(once.experience.length, real.experience.length);
  });

  test('unknown keys are dropped and missing parts are filled in', () => {
    const out = cleanContent({ profile: { name: 'A', extra: 1 }, site: { title: 'T' }, other: true });
    assert.equal('other' in out, false);
    assert.equal('extra' in out.profile, false);
    assert.deepEqual(out.experience, []);
    assert.equal(out.menu.about, 'About');
    assert.deepEqual(out.look, DEFAULT_LOOK);
  });

  test('a mistake names its place', () => {
    const wrong = (edit, path) => {
      const c = copy();
      edit(c);
      assert.throws(
        () => cleanContent(c),
        (err) => err instanceof ContentError && err.path === path,
        path,
      );
    };
    wrong((c) => (c.profile.name = '  '), 'profile.name');
    wrong((c) => (c.contact.email = 'nobody'), 'contact.email');
    wrong((c) => (c.experience[2].start = '2024-13'), 'experience.2.start');
    wrong((c) => (c.experience[0].links = [{ label: 'x', url: 'javascript:alert(1)' }]), 'experience.0.links.0.url');
    wrong((c) => (c.experience[0].markets = [{ store: 'Myket', downloads: '500K+', url: 'javascript:alert(1)' }]), 'experience.0.markets.0.url');
    wrong((c) => (c.projects[1].icon = 'https://example.com/a.png'), 'projects.1.icon');
    wrong((c) => (c.profile.photo = '/media/../.auth.json'), 'profile.photo');
  });

  test('values are tidied up', () => {
    const c = copy();
    c.contact.links[0].url = 'github.com/someone';
    c.look = { angle: 900, speed: '', blur: '12.4', font: 'nothing', rimBlur: 1e99, extra: 1 };
    c.profile.skills = 'One, Two\n Three ,';
    const out = cleanContent(c);
    assert.equal(out.contact.links[0].url, 'https://github.com/someone');
    assert.deepEqual(out.look, { ...DEFAULT_LOOK, angle: 75, blur: 12.4, rimBlur: 50 });
    assert.deepEqual(out.profile.skills, ['One', 'Two', 'Three']);
  });
});

describe('the look', () => {
  test('every setting has its own name and a default value inside its range', () => {
    assert.equal(new Set(SETTINGS.map((f) => f.key)).size, SETTINGS.length);
    assert.equal(LOOK.flatMap((p) => p.fields).length, SETTINGS.length);
    for (const f of SETTINGS) {
      if (f.type === 'choice') assert.ok(f.options.some(([key]) => key === f.fallback), f.key);
      else assert.ok(f.min <= f.fallback && f.fallback <= f.max && f.step > 0, f.key);
    }
  });

  test('every place to start from can be saved as it is, and only changes its own settings', () => {
    const mine = { ...DEFAULT_LOOK, ...Object.fromEntries(SETTINGS.map((f) => [f.key, f.type === 'choice' ? f.options.at(-1)[0] : f.max])) };
    for (const [area, { keys, list }] of Object.entries(PRESETS)) {
      assert.ok(AREAS.includes(area), area);
      assert.equal(new Set(list.map(([name]) => name)).size, list.length, area);
      for (const [name, values] of list) {
        const look = withPreset(mine, area, values);
        assert.deepEqual(cleanLook(look), look, name);
        assert.deepEqual(Object.keys(values).filter((key) => !keys.includes(key)), [], name);
        for (const { key } of SETTINGS) assert.equal(look[key], keys.includes(key) ? (values[key] ?? DEFAULT_LOOK[key]) : mine[key], `${name}, ${key}`);
      }
    }
  });

  test('a dynamic motion is another one each time, and always one that can be chosen', () => {
    const keys = SETTINGS.filter((f) => f.options?.some(([value]) => value === 'dynamic')).map((f) => f.key);
    assert.deepEqual(Object.keys(WAYS).sort(), keys.sort());
    const [, dynamic] = PRESETS.Motion.list.find(([name]) => name === 'Dynamic');
    const mine = withPreset(DEFAULT_LOOK, 'Motion', dynamic);
    assert.deepEqual(keys.filter((key) => mine[key] !== 'dynamic'), []);
    for (const key of keys) {
      const options = SETTINGS.find((f) => f.key === key).options.map(([value]) => value);
      const shown = Array.from({ length: 60 }, () => {
        const look = thisTime(mine, key);
        assert.deepEqual({ ...look, [key]: 'dynamic' }, mine, 'everything else stays');
        return look[key];
      });
      assert.deepEqual([...new Set(shown)].sort(), [...WAYS[key]].sort(), key);
      assert.ok(shown.every((way, i) => options.includes(way) && way !== 'dynamic' && way !== shown[i - 1]), key);
    }
    assert.deepEqual(thisTime(DEFAULT_LOOK, ...keys), DEFAULT_LOOK, 'what is chosen stays');
  });

  test('a look from before the settings were split up stays as it was', () => {
    const look = cleanLook({ font: 'syne', cardWidth: 720, fill: 84, blur: 9, hoverShift: 4 });
    assert.deepEqual([look.font, look.headFont, look.menuFont, look.heroWidth, look.boxWidth, look.boxHeight, look.blur, look.hoverShift], ['syne', 'syne', 'syne', 50, 84, 84, 9, 4]);
    assert.deepEqual(Object.keys(look), SETTINGS.map((f) => f.key));
    assert.deepEqual(cleanLook(look), look);
    assert.deepEqual(cleanLook(null), DEFAULT_LOOK);
  });

  test('every font is there with its name, and no other one', async () => {
    const css = await readFile(join(rootDir, 'src', 'shared', 'fonts.css'), 'utf8');
    const files = (await readdir(join(rootDir, 'public', 'fonts'))).filter((name) => name.endsWith('.woff2'));
    assert.deepEqual(files.map((name) => `/fonts/${name}`).sort(), Object.keys(FACES).map(fontFile).sort());
    for (const key of Object.keys(FACES)) assert.ok(css.includes(`font-family: '${familyOf(key)}';\n  src: url('${fontFile(key)}')`), key);
    assert.deepEqual([familyOf('nothing'), fontFile('nothing')], [familyOf('geist'), fontFile('geist')]);
  });
});

describe('the test page', () => {
  let dir, store, lab;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'resume-lab-'));
    await writeFile(join(dir, 'content.json'), JSON.stringify(sample));
    store = new Store(dir);
    lab = createLab({ store });
  });
  after(() => rm(dir, { recursive: true, force: true }));

  /** Asks the test page without a server around it. */
  async function ask(method, url, data, headers = {}) {
    const req = Object.assign(Readable.from(data === undefined ? [] : [Buffer.from(JSON.stringify(data))]), {
      method,
      url,
      headers: { host: 'localhost:5173', ...(data === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      socket: {},
    });
    const out = { status: 0, text: '' };
    const res = { writeHead: (status) => ((out.status = status), res), setHeader() {}, end: (text) => (out.text = String(text ?? '')) };
    out.done = await lab(req, res);
    return { ...out, data: out.text ? JSON.parse(out.text) : null };
  }

  test('a draft is kept without changing the site', async () => {
    const look = { ...DEFAULT_LOOK, bulge: 61 };
    assert.equal((await ask('GET', '/lab/look')).data.draft, null);
    assert.equal((await ask('PUT', '/lab/draft', { look })).status, 200);
    assert.equal((await ask('GET', '/lab/look')).data.draft.bulge, 61);
    assert.deepEqual((await store.read()).content.look, cleanContent(sample).look);
  });

  test('looks are kept and removed without touching the draft', async () => {
    assert.deepEqual((await ask('POST', '/lab/kept', { look: { ...DEFAULT_LOOK, blur: 7 } })).data.kept.map((k) => [k.name, k.look.blur]), [['Mine 1', 7]]);
    assert.equal((await ask('GET', '/lab/look')).data.kept.length, 1);
    assert.deepEqual((await ask('DELETE', '/lab/kept?name=Mine%201')).data.kept, []);
    assert.equal((await ask('GET', '/lab/look')).data.draft.bulge, 61);
  });

  test('saving puts the look on the site, changes nothing else, and keeps the version before', async () => {
    const res = await ask('PUT', '/lab/look', { look: { ...DEFAULT_LOOK, blur: 999, bulge: 61 } });
    assert.equal(res.data.saved.blur, 50);
    const { content } = await store.read();
    assert.equal(content.look.bulge, 61);
    assert.deepEqual({ ...content, look: null }, { ...cleanContent(sample), look: null });
    assert.equal((await readdir(join(dir, 'backups'))).length, 1);
  });

  test('a draft from before the last save no longer counts', async () => {
    assert.equal((await ask('PUT', '/lab/draft', { look: { ...DEFAULT_LOOK, bulge: 12 } })).status, 200);
    assert.equal((await ask('GET', '/lab/look')).data.draft.bulge, 12);
    const { content } = await store.read();
    await store.write({ ...content, look: { ...content.look, bulge: 61, blur: 9 } });
    const { data } = await ask('GET', '/lab/look');
    assert.deepEqual([data.draft, data.saved.blur], [null, 9]);
  });

  test('only this computer can use it', async () => {
    for (const headers of [{ host: 'example.com' }, { host: '192.168.1.5:5173' }, { host: 'localhost.example.com' }, { origin: 'https://evil.example' }]) {
      for (const [method, url] of [['GET', '/lab/look'], ['PUT', '/lab/draft'], ['PUT', '/lab/look'], ['POST', '/lab/kept'], ['DELETE', '/lab/kept?name=x']]) {
        assert.equal((await ask(method, url, method === 'GET' ? undefined : { look: {} }, headers)).status, 403, `${url} ${JSON.stringify(headers)}`);
      }
    }
    assert.equal((await store.read()).content.look.bulge, 61);
  });

  test('other addresses are left alone', async () => {
    for (const url of ['/lab', '/labs/look', '/', '/lab/other']) assert.equal((await ask('GET', url)).done, false, url);
  });
});

describe('titles and texts for search engines', () => {
  test('a long text ends with a sentence, or with a whole word', () => {
    assert.equal(short('  Two  words. '), 'Two words.');
    assert.equal(short('It is a sentence. And one more that is too long for it.', 26), 'It is a sentence.');
    assert.equal(short('Short. Then a sentence, which does not end in time', 26), 'Short. Then a sentence…');
    assert.equal(short('Since 2017 there were 2.3M+ installs in total here', 34), 'Since 2017 there were 2.3M+…');
    assert.equal(short('x'.repeat(200)).length, 159);
  });

  test('they say what is on the page and who it is about', () => {
    const of = (path, c = sample) => { const { title, text } = pageOf(c, path); return [title, text]; };
    assert.deepEqual(of('/'), ['Sam Sample, Developer', 'A sample.']);
    assert.deepEqual(of('/nothing'), of('/'));
    assert.deepEqual(of('/about'), ['About | Sam Sample, Developer', 'First. Second.']);
    assert.deepEqual(of('/skills/mobile'), ['Mobile: Dart, Swift | Sam Sample', 'Mobile (expert): Dart, Swift.']);
    assert.deepEqual(of('/experience'), ['Work and portfolio | Sam Sample, Developer', 'Portfolio of Sam Sample, Developer: 3 products and 2 open-source projects, such as First Job, Second Job and Third Job.']);
    assert.deepEqual(of('/projects'), of('/experience'));
    assert.deepEqual(of('/experience/second-job/'), ['Second Job | Sam Sample, Developer', 'What Second Job is.']);
    assert.deepEqual(of('/experience/two'), ['two, open source | Sam Sample, Developer', 'What two does.']);
    const bare = { ...sample, experience: [{ ...sample.experience[1], summary: '' }], projects: [] };
    assert.deepEqual(of('/experience/second-job', bare)[1], 'Developer at Second Job Ltd, Jun 2021 to Sep 2024. Sam Sample, Developer.');
    assert.equal(of('/experience', bare)[1], 'Portfolio of Sam Sample, Developer: .'.replace(': .', '.'));
    // What the owner does for others says more about them than the beginning of a long text.
    const three = [{ title: 'Apps' }, { title: 'Rescue' }, { title: 'Agents' }];
    assert.equal(of('/about', { ...sample, about: { ...sample.about, services: three } })[1], 'Sam Sample, Developer in Here: Apps, Rescue, Agents.');
    // A long title only keeps the name.
    assert.equal(of('/experience/x', { ...sample, experience: [{ ...sample.experience[0], name: 'X', role: 'Developer of everything that anybody here can ever need' }] })[0], 'X | Sam Sample');
  });

  test('the owner can choose the words that people search for', () => {
    const c = structuredClone(sample);
    Object.assign(c.site, { aboutTitle: 'Freelance developer for apps', contactTitle: 'Hire Sam Sample', experienceTitle: 'A title that is so long that there is no room for a name behind it' });
    c.experience[0].what = 'banking app in Dart';
    c.projects[0].what = 'logs for Swift';
    const of = (path) => pageOf(cleanContent(c), path).title;
    assert.equal(of('/about'), 'Freelance developer for apps | Sam Sample');
    assert.equal(of('/contact'), 'Hire Sam Sample');
    assert.equal(of('/experience'), c.site.experienceTitle);
    assert.equal(of('/skills'), pageOf(sample, '/skills').title);
    assert.equal(of('/experience/first-job'), 'First Job: banking app in Dart | Sam Sample');
    assert.equal(of('/experience/one'), 'one: logs for Swift | Sam Sample');
    assert.equal(of('/'), sample.site.title);
    const graph = (path) => JSON.parse(/<script type="application\/ld\+json">([^<]*)</.exec(renderHead(cleanContent(c), 'https://sam.example', { path }))[1])['@graph'];
    assert.equal(graph('/experience/first-job')[0].mainEntity.alternativeHeadline, 'banking app in Dart');
    // The pages about the person say what they offer, and the others do not repeat it.
    assert.deepEqual(graph('/about')[0].mainEntity.makesOffer.map((o) => o.itemOffered), [{ '@type': 'Service', name: 'Apps', description: 'From start to end.' }]);
    assert.ok(graph('/skills').every((n) => !n.makesOffer));
  });

  test('addresses in other scripts are written the way that browsers send them', () => {
    const c = { ...sample, experience: [{ ...sample.experience[0], name: 'توبانک' }] };
    const path = `/experience/${encodeURIComponent('توبانک')}/`;
    assert.equal(pageOf(c, '/experience/توبانک').path, path);
    assert.equal(pageOf(c, path).entry.name, 'توبانک');
    assert.ok(sitemap(c, 'https://a.example').includes(`<loc>https://a.example${path}</loc>`));
    assert.match(renderApp(c, path), new RegExp(`<a class="row" href="${path}"`));
    assert.match(robots(''), /^User-agent: \*\nAllow: \/\n$/);
  });
});

describe('templates', () => {
  test('text from the content never becomes markup', () => {
    const bad = '"><img src=x onerror=alert(1)></script><script>';
    const c = copy();
    const fill = (v) => (typeof v === 'string' ? bad : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
    const all = fill(c);
    for (const html of [renderApp(all, '/'), renderHead(all, 'https://example.com'), renderHead(all, 'https://example.com', { path: '/experience' }), sitemap(all, 'https://example.com'), renderPaper(all), renderPaper(all, { paper: true, home: bad }), paperHead('print', all, 'https://example.com'), json(all)]) {
      assert.doesNotMatch(html, /<img src=x/);
      assert.doesNotMatch(html, /<script>(?!\{)/);
    }
  });

  test('only safe links are linked', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', '//evil.example', 'vbscript:x']) assert.equal(safeUrl(bad), '', bad);
    for (const good of ['https://a.example/x', 'mailto:a@b.example', 'tel:+1', '/media/a.png', '#tobank']) assert.equal(safeUrl(good), good);
  });

  test('addresses are readable in any script', () => {
    assert.equal(slug('ToBank SDUI (v2)'), 'tobank-sdui-v2');
    assert.equal(slug('علی سینایی'), 'علی-سینایی');
    assert.equal(slug('***'), 'item');
  });

  test('entries with the same name get their own address', () => {
    const names = ['Freelance', 'ToBank', 'freelance!', 'Freelance 2', 'Freelance'];
    assert.deepEqual(slugs(names.map((name) => ({ name }))), ['freelance', 'tobank', 'freelance-2', 'freelance-2-2', 'freelance-3']);
    const page = renderApp({ ...sample, experience: [sample.experience[0], { ...sample.experience[0], summary: 'The other one' }] });
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, id] of page.matchAll(/aria-controls="([^"]+)"/g)) assert.ok(ids.includes(id), id);
  });

  test('the first page has the whole site in it, and the box that opens is there at once', () => {
    const html = renderApp(sample, '/');
    for (const id of ['about', 'skills', 'experience', 'contact']) assert.match(html, new RegExp(`<section class="section[^>]* id="${id}"`));
    assert.equal(html.match(/<article class="detail/g).length, 6);
    assert.equal(html.match(/is-first/g).length, 1);
    assert.match(html, /<section class="hero is-first" id="home"/);
    // The script starts from the same page, without a box that is there before it.
    assert.equal(renderApp(sample), html.replace('hero is-first', 'hero'));
  });

  test('every other page only has what it is about, and a real link to every entry', () => {
    const parts = (html) => [...html.matchAll(/<section class="section[^>]* id="(\w+)"/g)].map((m) => m[1]);
    const open = (html) => [...html.matchAll(/<article class="detail is-on" id="([\w-]+)"/g)].map((m) => m[1]);
    for (const id of ['about', 'skills', 'experience', 'contact']) {
      const html = renderApp(sample, `/${id}`);
      assert.deepEqual(parts(html), [id]);
      assert.match(html, new RegExp(`is-first" id="${id}"`));
      assert.match(html, /<h1 id="hero-name">/);
    }
    const html = renderApp(sample, '/experience/second-job');
    assert.deepEqual(parts(html), ['experience']);
    assert.match(html, /is-list is-first" data-view="detail" id="experience"/);
    assert.deepEqual(open(html), ['experience-second-job']);
    assert.equal(html.match(/<article/g).length, 1);
    assert.match(html, /data-item="second-job"[^>]* aria-current="true"/);
    assert.equal(html.match(/aria-current="true"/g).length, 1);
    assert.doesNotMatch(html, /What First Job is/);
    for (const key of ['first-job', 'second-job', 'third-job', 'one', 'two']) assert.match(html, new RegExp(`<a class="row" href="/experience/${key}/"`));
    // Without an entry, and with one that is not there, it is the first one.
    for (const path of ['/experience', '/experience/nobody']) assert.deepEqual(open(renderApp(sample, path)), ['experience-first-job']);
  });

  test('the list of work can be filtered', () => {
    const html = renderApp(sample, '/experience');
    assert.match(html, /data-filter="all"/);
    assert.match(html, /data-filter="experience"/);
    assert.match(html, /data-filter="project"/);
    assert.match(html, /First Job/);
    assert.match(html, /data-item="two"/);
  });

  test('installs are counted store by store in the first box, in About and in Work', () => {
    const [first, second, third] = sample.experience;
    const html = renderApp({
      ...sample,
      experience: [
        { ...first, markets: [{ store: 'Café Bazaar', downloads: '1.1M+', url: 'https://cafebazaar.ir/app/a' }, { store: 'Myket', downloads: '500K+', url: 'https://myket.ir/app/a' }] },
        { ...second, markets: [{ store: 'Café Bazaar', downloads: '260K+', url: '' }, { store: 'Sibche', downloads: 'iOS', url: '' }] },
        third,
      ],
    });
    const part = (id) => html.split(`<section class="${id === 'home' ? 'hero' : 'section'}`).find((s) => s.includes(`id="${id}"`));
    const texts = (id, list) => [...part(id).split(`class="${list}"`)[1].split('</ul>')[0].matchAll(/<strong>([^<]*)<\/strong><span>(?:<svg.*?<\/svg>)?([^<]*)/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual(texts('home', 'installs'), ['1.8M+ installs', '1.3M+ Café Bazaar', '500K+ Myket']);
    assert.deepEqual(texts('about', 'stores'), ['1.3M+ Café Bazaar', '500K+ Myket', '1 app Sibche']);
    assert.match(part('experience'), /class="row-installs">.*?1\.6M\+<\/span>/);
    assert.match(part('experience'), /<a class="tap" href="https:\/\/myket\.ir\/app\/a"[^>]*><svg class="logo"[^>]*><use href="#logo-myket"\/>/);
    assert.doesNotMatch(renderApp(sample), /class="(installs|stores)"/, 'nothing is shown without stores');
  });

  test('stores without a number and without a mark are only named, below the others', () => {
    const markets = [{ store: 'Myket', downloads: '', url: '' }, { store: 'Somewhere', downloads: '5K+', url: '' }, { store: 'One <b>', downloads: '', url: 'https://one.example/a' }, { store: 'Two', downloads: '', url: '' }];
    const html = renderApp({ ...sample, experience: [{ ...sample.experience[0], markets }] });
    const box = /<article class="detail[\s\S]*?<\/article>/.exec(html.slice(html.indexOf('id="experience"')))[0];
    assert.equal(box.match(/<li><(?:a|div)[^>]*><svg class="logo"/g).length, 2);
    assert.match(box, /<p class="also">Also on <a href="https:\/\/one\.example\/a"[^>]*>One &lt;b&gt;<\/a> and Two<\/p>/);
    const about = html.slice(html.indexOf('id="about"'), html.indexOf('id="skills"'));
    assert.match(about, /Somewhere/);
    assert.doesNotMatch(about, /class="also"/);
  });

  test('the parts of the second box of About take turns, and services alone have no buttons', () => {
    const about = (a) => ((html) => html.slice(html.indexOf('id="about"'), html.indexOf('id="skills"')))(renderApp({ ...sample, about: { ...sample.about, ...a } }));
    assert.match(about({}), /<h3 class="lead">How I can help<\/h3><ul class="services" data-part="0"/);
    assert.doesNotMatch(about({}), /class="filter"/);
    const more = about({ more: [{ title: 'Right now', items: [{ title: 'First Job', text: 'Goes on.' }] }, { title: 'Empty', items: [] }] });
    assert.deepEqual([...more.matchAll(/class="filter" data-part="(\d)" aria-pressed="(\w+)"/g)].map((m) => m.slice(1)), [['0', 'true'], ['1', 'false']]);
    assert.match(more, /data-part="1" aria-label="Right now" hidden><li><a [^>]*href="\/experience\/first-job\/"/);
    assert.doesNotMatch(more, /Empty/);
  });

  test('only a number of installs is counted', () => {
    for (const [text, number] of [['1.1M+', 1_100_000], ['500K', 500_000], ['5,000+', 5000], ['12,500 installs', 12_500], ['iOS', 0], ['5.0★ · Live', 0], ['', 0], [undefined, 0]]) assert.equal(parseDownloads(text), number, String(text));
    assert.deepEqual([0, 950, 5000, 959_999, 1_000_000, 2_310_000].map(formatDownloads), ['', '950+', '5K+', '959K+', '1M+', '2.3M+']);
  });

  test('stores and sites show their own mark, drawn once in the page', () => {
    const marks = { 'Café Bazaar': 'bazaar', Bazaar: 'bazaar', Myket: 'myket', 'Google Play': 'google-play', 'App Store': 'app-store', SibApp: 'sibapp', Sibche: 'sibche', 'https://www.linkedin.com/in/a': 'linkedin', 'https://github.com/a': 'github', 'https://pub.dev/packages/a': 'pub', 'tel:+1555': 'phone', 'https://t.me/a': 'telegram', Telegram: 'telegram', 'mailto:a@b.c': 'mail', Résumé: 'pdf', '/media/a.pdf': 'pdf', 'https://example.com/': '', '': '' };
    const html = renderApp(sample);
    for (const [name, mark] of Object.entries(marks)) {
      assert.equal(logoOf(name), mark, name);
      if (mark) assert.equal(html.split(`id="logo-${mark}"`).length, 2, `${mark} is there once`);
    }
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'every id is used once');
    for (const [, used] of html.matchAll(/(?:href="|url\()#([\w-]+)/g)) assert.ok(ids.includes(used), used);
    assert.doesNotMatch(html, / style="/, 'the page is not allowed to have inline styles');
  });
});

describe('the simple page and the paper', () => {
  const ids = (html) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const words = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const at = (id, html) => new RegExp(`<section class="part" id="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? '';

  test('both have everything from the content, in the order it is read', () => {
    for (const paper of [false, true]) {
      const html = renderPaper(sample, { paper });
      const text = words(html);
      let from = 0;
      for (const part of ['Sam Sample', 'Developer', 'I build things.', 'First.', 'Second.', 'How I can help', 'From start to end.', 'Dart, Swift', 'First Job', 'What First Job is.', 'Two', 'Second Job', 'Third Job', 'What one does.']) {
        const place = text.indexOf(part, from);
        assert.ok(place >= from, `${part}, ${paper ? 'paper' : 'simple'}`);
        from = place;
      }
      assert.equal(new Set(ids(html)).size, ids(html).length, 'every id is used once');
      for (const [, used] of html.matchAll(/href="#([\w-]+)/g)) assert.ok(ids(html).includes(used), used);
      assert.doesNotMatch(html, / style="|undefined|null/);
    }
  });

  test('a link can be pressed on the screen, and on paper it says where it leads', () => {
    assert.match(at('experience', renderPaper(sample)), /<a class="link" href="https:\/\/example\.com\/"[^>]*>.*?Site/);
    const paper = renderPaper(sample, { paper: true, home: 'https://sam.example' });
    assert.match(at('experience', paper), /<a class="link" href="https:\/\/example\.com\/"[^>]*>example\.com</);
    assert.match(at('projects', paper), />github\.com\/sam\/one</);
    assert.match(words(paper), /Email sam@example\.com Phone \+1 555 0100 Website sam\.example GitHub github\.com\/sam /);
    assert.doesNotMatch(words(renderPaper(sample, { paper: true, home: 'http://localhost:1' })), /Website/);
  });

  test('only the first project is told in full on paper', () => {
    const c = { ...sample, projects: sample.projects.map((x) => ({ ...x, points: ['One', 'Two'] })) };
    const [first, second] = at('projects', renderPaper(c, { paper: true })).split('id="two"');
    assert.match(first, /<ul class="points">/);
    assert.doesNotMatch(second, /<ul class="points">/);
    assert.match(at('projects', renderPaper(c)).split('id="two"')[1], /<ul class="points">/);
  });

  test('details open on the simple page, and are not on paper', () => {
    const c = { ...sample, experience: [{ ...sample.experience[0], platforms: ['iOS', 'Android'], details: [{ title: 'Security', text: 'Encrypted <b>.' }] }], about: { ...sample.about, more: [{ title: 'Right now', items: [{ title: 'This', text: 'And that.' }] }] } };
    const page = renderPaper(c);
    assert.match(at('experience', page), /<details class="more"><summary>More about First Job<\/summary><ul class="notes"><li><h4>Security<\/h4><p>Encrypted &lt;b&gt;\.<\/p>/);
    assert.match(at('experience', page), /iOS, Android/);
    assert.match(at('right-now', page), /And that\./);
    const paper = renderPaper(c, { paper: true });
    assert.doesNotMatch(paper, /Security|And that|<details/);
    assert.match(at('help', paper), /From start to end\./);
  });

  test('a long list of skills opens on the simple page, and on paper it is counted, with all packages in one row', () => {
    const many = (word, n) => Array.from({ length: n }, (_, i) => `${word}_${i}`);
    const c = { ...sample, skills: [{ name: 'Mobile', note: '', items: many('skill', 20) }, { name: 'Flutter packages', note: '', items: many('first', 40) }, { name: 'UI packages', note: '', items: many('other', 40) }] };
    const page = at('skills', renderPaper(c));
    assert.equal(page.match(/<details class="more"><summary>22 more<\/summary>/g).length, 2);
    for (const word of ['skill_19', 'first_39', 'other_39']) assert.ok(page.includes(word), word);
    const paper = at('skills', renderPaper(c, { paper: true }));
    assert.equal(paper.match(/<dt>/g).length, 2);
    const [, shown, left] = /<dt>Flutter packages<\/dt><dd>(.*?) and (\d+) more<\/dd>/.exec(paper);
    assert.equal(shown.split(', ').length + Number(left), 80);
  });

  test('on paper a single highlight ends the text, and a small job needs one line for its head', () => {
    const c = { ...sample, experience: [{ ...sample.experience[0], points: ['One prize'] }, { ...sample.experience[1], icon: '', points: [], links: [], summary: '', stack: [] }] };
    const paper = at('experience', renderPaper(c, { paper: true }));
    assert.match(paper, /What First Job is\. One prize\.<\/p>/);
    assert.doesNotMatch(paper, /class="points"/);
    assert.match(paper, /<article class="entry is-short" id="second-job">\s*<header class="is-line"><h3>Second Job<\/h3><p class="entry-job">/);
    assert.match(at('experience', renderPaper(c)), /<ul class="points"><li>One prize<\/li>/);
  });

  test('parts without content are left out', () => {
    const html = renderPaper({ ...sample, projects: [], skills: [], about: { ...sample.about, services: [], facts: [] } }, { paper: true });
    assert.deepEqual(['about', 'help', 'skills', 'education', 'experience', 'projects', 'contact'].filter((id) => at(id, html)), ['about', 'experience']);
  });

  test('the settings of the PDF reach the paper', () => {
    const look = { ...DEFAULT_LOOK, pdfHead: 'syne', pdfFont: 'inter', pdfSize: 110, pdfMargin: 18, pdfPhoto: 'off' };
    const head = paperHead('print', { ...sample, look, profile: { ...sample.profile, name: 'Sam "x" Sample}' } });
    assert.match(head, /lane-inter\.woff2[\s\S]*lane-syne\.woff2/);
    assert.match(head, /--k:1\.1;/);
    assert.match(head, /@page\{size:A4;margin:18mm 0;@bottom-center\{content:"Sam x Sample, page " counter\(page\)/);
    assert.doesNotMatch(renderPaper({ ...sample, look }, { paper: true }), /class="photo"/);
    assert.match(renderPaper({ ...sample, look }), /class="photo"/);
  });

  test('the bar leads to the simple mode and the PDF, and works there without a script', () => {
    const bar = (html) => /<nav class="dock"[\s\S]*?<\/nav>/.exec(html)[0];
    const file = { ...sample, look: { ...DEFAULT_LOOK, pdfFrom: 'file' } };
    for (const html of [renderApp(sample), renderPaper(sample)]) {
      assert.match(bar(html), /data-dock="home" href="\/"[\s\S]*data-dock="menu"[\s\S]*data-dock="simple"[\s\S]*data-dock="pdf" href="\/Sam-Sample-Resume\.pdf" download/);
    }
    assert.match(bar(renderApp(sample)), /data-dock="simple" role="switch" aria-checked="false"[^>]* href="\/simple\/"/);
    assert.match(bar(renderPaper(sample)), /<details class="bar-menu"[\s\S]*href="#experience"[\s\S]*data-dock="simple" role="switch" aria-checked="true"[^>]* href="\/"/);
    assert.match(bar(renderApp(file)), /data-dock="pdf" href="\/media\/sam\.pdf"/);
    assert.match(bar(renderApp({ ...file, profile: { ...sample.profile, resume: '' } })), /data-dock="pdf" href="\/Sam-Sample-Resume\.pdf"/, 'without a file of their own the made one stays');
    assert.equal(pdfPath({ profile: { name: ' Ünal Çelik-Öz ' } }), '/Unal-Celik-Oz-Resume.pdf');
    assert.equal(pdfPath({ profile: { name: 'علی' } }), '/Resume.pdf');
    assert.doesNotMatch(renderPaper(sample, { paper: true }), /class="dock"/);
  });
});

describe('the PDF', () => {
  let s;
  beforeEach(async () => (s = await launch()));
  afterEach(() => s.stop());
  const get = (path = '/Sam-Sample-Resume.pdf') => s.call('GET', path);

  test('it is printed from the page of this server, once for every version of the content', async () => {
    const before = (await browser.printed()).length;
    const [one, two] = await Promise.all([get(), get()]);
    assert.deepEqual([one.status, one.headers.get('content-type')], [200, 'application/pdf']);
    assert.equal(one.data, `%PDF-1.4 ${s.base}/print/`);
    assert.equal(two.data, one.data);
    assert.equal((await browser.printed()).length, before + 1);
    const { content } = await s.store.read();
    await s.store.write({ ...content, profile: { ...content.profile, status: 'Busy' } });
    await get();
    assert.equal((await browser.printed()).length, before + 2);
    assert.equal((await get('/Someone-Else-Resume.pdf')).status, 404);
    assert.equal((await s.call('HEAD', '/Sam-Sample-Resume.pdf')).data, '');
  });

  test('when it cannot be made, the file of the owner takes its place', async () => {
    const warn = console.warn;
    console.warn = () => {};
    await browser.breaks(true);
    try {
      assert.equal((await get()).status, 404, 'there is no such file');
      const { content } = await s.store.read();
      await writeFile(join(s.dir, 'data', 'media', 'sam.pdf'), '%PDF-1.4 my own');
      await s.store.write({ ...content, profile: { ...content.profile, status: 'Busy' } });
      assert.equal((await get()).data, '%PDF-1.4 my own');
    } finally {
      await browser.breaks(false);
      console.warn = warn;
    }
  });

  test('it says who it is about, at the end of the file', () => {
    const body = '%PDF-1.4\n1 0 obj\n<</Creator (A browser \\(new\\))\n/Title (Old)>>\nendobj\n2 0 obj\n<</Type /Catalog>>\nendobj\n';
    const pdf = Buffer.from(`${body}xref\n0 3\ntrailer\n<</Size 3\n/Root 2 0 R\n/Info 1 0 R>>\nstartxref\n${body.length}\n%%EOF\n`, 'latin1');
    const out = withWords(pdf, { Title: 'Sam, résumé', Author: 'Sam' }).toString('latin1');
    assert.ok(out.startsWith(pdf.toString('latin1')), 'the file before stays as it is');
    const added = out.slice(pdf.length);
    const hex = (text) => Buffer.from(text, 'utf16le').swap16().toString('hex');
    assert.match(added, new RegExp(`/Creator \\(A browser \\\\\\(new\\\\\\)\\)[^]*/Title <feff${hex('Sam, résumé')}>[^]*/Author <feff${hex('Sam')}>`));
    assert.doesNotMatch(added, /\(Old\)/);
    const place = Number(/startxref\n(\d+)/.exec(added)[1]);
    assert.equal(out.slice(place, place + 4), 'xref');
    assert.equal(out.slice(Number(/xref\n1 1\n(\d{10})/.exec(added)[1])).slice(0, 7), '1 0 obj');
    assert.match(added, new RegExp(`/Prev ${body.length}>>`));
    const other = Buffer.from('%PDF-1.7 written in another way');
    assert.equal(withWords(other, { Title: 'x' }), other);
  });
});

describe('signing in', () => {
  let s;
  const first = secret();
  before(async () => (s = await launch()));
  after(() => s.stop());

  test('nothing of the owner is open to a visitor', async () => {
    for (const [method, path] of [
      ['GET', '/api/content'],
      ['PUT', '/api/content'],
      ['POST', '/api/check'],
      ['POST', '/api/media'],
      ['POST', '/api/password'],
      ['GET', '/api/github?user=a'],
      ['GET', '/api/looks'],
      ['POST', '/api/looks'],
      ['DELETE', '/api/looks?name=x'],
    ]) {
      const res = await s.call(method, path, method === 'GET' ? undefined : {});
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });

  test('the first password needs the code from the terminal', async () => {
    assert.deepEqual((await s.call('GET', '/api/session')).data, { signedIn: false, needsSetup: true });
    assert.equal((await s.call('POST', '/api/setup', { code: 'guess', password: first })).status, 403);
    assert.equal((await s.call('POST', '/api/setup', { password: first })).status, 403);
    assert.equal((await s.call('POST', '/api/setup', { code: s.auth.setupCode, password: 'short' })).status, 400);
    const res = await s.call('POST', '/api/setup', { code: s.auth.setupCode, password: first });
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    s.use(cookie.split(';')[0]);
    assert.deepEqual((await s.call('GET', '/api/session')).data, { signedIn: true, needsSetup: false });
    assert.equal((await s.call('POST', '/api/setup', { code: s.auth.setupCode, password: secret() })).status, 409);
  });

  test('the password is stored as a hash that only the owner can read', async () => {
    const file = join(s.dir, 'data', '.auth.json');
    assert.equal((await readFile(file, 'utf8')).includes(first), false);
    if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);
  });

  test('a changed cookie is worth nothing', async () => {
    const good = s.cookie();
    const [until, nonce, sig] = good.slice('session='.length).split('.');
    for (const bad of [`${Number(until) + 1000}.${nonce}.${sig}`, `${until}.${nonce}.`, `${until}.${nonce}`, 'x']) {
      s.use(`session=${bad}`);
      assert.equal((await s.call('GET', '/api/content')).status, 401, bad);
    }
    s.use(good);
    assert.equal((await s.call('GET', '/api/content')).status, 200);
  });

  test('a new password signs every other device out', async () => {
    const old = s.cookie();
    const next = secret();
    assert.equal((await s.call('POST', '/api/password', { current: 'wrong', next })).status, 401);
    const res = await s.call('POST', '/api/password', { current: first, next });
    assert.equal(res.status, 200);
    assert.equal((await s.call('GET', '/api/content')).status, 401);
    s.use(res.headers.get('set-cookie').split(';')[0]);
    assert.equal((await s.call('GET', '/api/content')).status, 200);
    assert.notEqual(old, s.cookie());
  });

  test('guessing gets slower', async () => {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await s.call('POST', '/api/login', { password: `guess ${i}` })).status);
    assert.deepEqual(codes, [401, 401, 401, 401, 401, 429]);
    const res = await s.call('POST', '/api/login', { password: 'again' });
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  });
});

describe('the playground in the admin panel', () => {
  let s;
  before(async () => {
    s = await launch();
    await s.signIn(secret());
  });
  after(() => s.stop());
  const file = () => join(s.dir, 'data', 'looks.json');
  const keep = (look) => s.call('POST', '/api/looks', { look });

  test('looks are kept with checked values, and the site stays as it is', async () => {
    const before = (await s.call('GET', '/api/content')).data;
    assert.deepEqual((await s.call('GET', '/api/looks')).data, { kept: [] });
    const look = { ...before.content.look, blur: 999, bulge: 12, nonsense: 1 };
    assert.equal((await keep(look)).status, 200);
    const { kept } = (await s.call('GET', '/api/looks')).data;
    assert.deepEqual(kept, [{ name: 'Mine 1', look: cleanLook({ ...look, blur: 50 }) }]);
    assert.deepEqual((await s.call('GET', '/api/content')).data, before);
  });

  test('names are never used twice, also when many are kept at the same moment', async () => {
    await Promise.all([1, 2, 3, 4].map((bulge) => keep({ ...DEFAULT_LOOK, bulge })));
    assert.equal((await s.call('DELETE', '/api/looks?name=Mine%203')).status, 200);
    const { kept } = (await keep(DEFAULT_LOOK)).data;
    assert.deepEqual(kept.map((k) => k.name), ['Mine 1', 'Mine 2', 'Mine 4', 'Mine 5', 'Mine 6']);
  });

  test('a full list says so and loses nothing', async () => {
    let status = 200;
    let n = 5;
    while ((status = (await keep({ ...DEFAULT_LOOK, twist: n })).status) === 200) n++;
    assert.deepEqual([status, n], [409, 24]);
    assert.equal((await s.call('GET', '/api/looks')).data.kept.length, 24);
  });

  test('a file that cannot be read is left alone', async () => {
    await writeFile(file(), '{ not json');
    const log = console.error;
    console.error = () => {};
    assert.equal((await keep(DEFAULT_LOOK)).status, 500);
    console.error = log;
    assert.equal(await readFile(file(), 'utf8'), '{ not json');
  });

  test('a look from an older version is filled up', async () => {
    await writeFile(file(), JSON.stringify([{ name: 'Old', look: { blur: 20 } }]));
    await writeFile(join(s.dir, 'data', 'look-draft.json'), JSON.stringify({ look: { blur: 20 } }));
    assert.deepEqual(await new Looks(s.store).kept(), [{ name: 'Old', look: { ...DEFAULT_LOOK, blur: 20 } }]);
    assert.equal(await new Looks(s.store).draft(), null);
  });
});

describe('editing', () => {
  let s;
  before(async () => {
    s = await launch();
    await s.signIn(secret());
  });
  after(() => s.stop());

  test('a save shows on the site at once and keeps the version before', async () => {
    const { content, tag } = (await s.call('GET', '/api/content')).data;
    content.profile.name = 'New Name & Co';
    const res = await s.call('PUT', '/api/content', { content, tag });
    assert.equal(res.status, 200);
    assert.notEqual(res.data.tag, tag);
    assert.match((await s.call('GET', '/')).data, /<h1 id="hero-name"><a href="\/about\/">New Name &amp; Co<\/a><\/h1>/);
    const backups = await readdir(join(s.dir, 'data', 'backups'));
    assert.equal(backups.length, 1);
    assert.equal(JSON.parse(await readFile(join(s.dir, 'data', 'backups', backups[0]), 'utf8')).profile.name, sample.profile.name);
  });

  test('an edit that started from an older version does not overwrite a newer one', async () => {
    const { content, tag } = (await s.call('GET', '/api/content')).data;
    content.profile.role = 'First';
    assert.equal((await s.call('PUT', '/api/content', { content, tag })).status, 200);
    content.profile.role = 'Second';
    assert.equal((await s.call('PUT', '/api/content', { content, tag })).status, 409);
    assert.equal((await s.call('GET', '/api/content')).data.content.profile.role, 'First');
  });

  test('a mistake is refused with its place, and nothing is saved', async () => {
    const { content, tag } = (await s.call('GET', '/api/content')).data;
    content.contact.email = 'nobody';
    const res = await s.call('PUT', '/api/content', { content, tag });
    assert.equal(res.status, 422);
    assert.equal(res.data.path, 'contact.email');
    assert.equal((await s.call('GET', '/api/content')).data.tag, tag);
  });

  test('only 20 old versions are kept', async () => {
    let { content, tag } = (await s.call('GET', '/api/content')).data;
    for (let i = 0; i < 24; i++) {
      content.profile.status = `Version ${i}`;
      ({ content, tag } = (await s.call('PUT', '/api/content', { content, tag })).data);
    }
    assert.equal((await readdir(join(s.dir, 'data', 'backups'))).length, 20);
  });

  test('another site cannot send changes', async () => {
    const { content, tag } = (await s.call('GET', '/api/content')).data;
    for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'null' }]) {
      assert.equal((await s.call('PUT', '/api/content', { content, tag }, headers)).status, 403);
    }
    assert.equal((await s.call('PUT', '/api/content', { content, tag }, { Origin: s.base })).status, 200);
    assert.equal((await s.call('PUT', '/api/content', { content, tag }, { 'Content-Type': 'text/plain' })).status, 415);
  });

  test('pictures are recognised by what they are, not by their name', async () => {
    const ok = await s.call('POST', '/api/media?name=My%20Photo%20(1).gif', PNG);
    assert.equal(ok.status, 200);
    assert.match(ok.data.url, /^\/media\/My-Photo-1-[0-9a-f]{8}\.png$/);
    const got = await s.call('GET', ok.data.url);
    assert.equal(got.headers.get('content-type'), 'image/png');
    assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await s.call('POST', '/api/media?name=photo.png', Buffer.from('<script>alert(1)</script>'))).status, 415);
    assert.equal((await s.call('POST', '/api/media?name=photo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status, 415);
  });

  test('a file that is too big gets a clear answer', async () => {
    const res = await s.call('POST', '/api/media?name=a.pdf', Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(9 * 1024 * 1024)]));
    assert.equal(res.status, 413);
    assert.match(res.data.error, /8 MB/);
  });

  test('signing out ends the session in this browser', async () => {
    const res = await s.call('POST', '/api/logout', {});
    assert.match(res.headers.get('set-cookie'), /^session=;.*Max-Age=0/);
  });
});

describe('pages', () => {
  let s;
  before(async () => (s = await launch()));
  after(() => s.stop());

  test('every section has its own address', async () => {
    for (const path of ['/', '/about', '/skills', '/experience', `/experience/${slug(sample.experience[0].name)}`, '/projects', '/contact']) {
      const res = await s.call('GET', path);
      assert.equal(res.status, 200, path);
      assert.match(res.data, /<script id="content" type="application\/json">/);
      assert.doesNotMatch(res.data, /<!--(head|app|content)-->/);
    }
    const lost = await s.call('GET', '/nothing-here');
    assert.equal(lost.status, 404);
    assert.match(lost.data, /content="noindex"/);
  });

  test('search engines get a list of the pages, with the address that a visitor uses', async () => {
    const list = await s.call('GET', '/sitemap.xml');
    assert.match(list.headers.get('content-type'), /^application\/xml/);
    const all = [...String(list.data).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]));
    assert.equal(all.length, pathsOf(sample).length);
    const rules = await s.call('GET', '/robots.txt');
    assert.match(rules.data, new RegExp(`^User-agent: \\*\nAllow: /\n\nSitemap: ${all[0].origin}/sitemap\\.xml\n$`));
    for (const { pathname, href } of all) {
      const res = await s.call('GET', pathname);
      assert.equal(res.status, 200, pathname);
      assert.ok(res.data.includes(`<link rel="canonical" href="${href}">`), pathname);
    }
  });

  test('private files are never served', async () => {
    await s.auth.setPassword(secret());
    for (const path of ['/.auth.json', '/data/.auth.json', '/media/.auth.json', '/media/..%2f.auth.json', '/media/%2e%2e/.auth.json', '/media/..%5c.auth.json', '/server/auth.js']) {
      const res = await s.call('GET', path);
      assert.equal(res.status, 404, path);
      assert.equal(String(res.data).includes('"hash"'), false, path);
    }
    assert.equal((await s.call('GET', '/%E0%A4%A')).status, 400);
  });

  test('pages carry security headers and travel compressed', async () => {
    const res = await s.call('GET', '/', undefined, { 'Accept-Encoding': 'br' });
    assert.equal(res.headers.get('content-encoding'), 'br');
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const again = await s.call('GET', '/', undefined, { 'If-None-Match': res.headers.get('etag') });
    assert.equal(again.status, 304);
    assert.match((await s.call('GET', '/assets/index-abc.js')).headers.get('cache-control'), /immutable/);
    assert.equal((await s.call('POST', '/')).status, 405);
  });

  test('the look is there for the first paint, and the policy allows exactly that style', async () => {
    const res = await s.call('GET', '/');
    const [, css] = /<style>([^<]*)<\/style>/.exec(res.data);
    assert.match(css, /--round:\d+px/);
    const hash = createHash('sha256').update(css).digest('base64');
    assert.ok(res.headers.get('content-security-policy').includes(`style-src 'self' 'sha256-${hash}'`));
    assert.doesNotMatch((await s.call('GET', '/admin')).headers.get('content-security-policy'), /sha256|unsafe/);
  });

  test('the published site has no test page', async () => {
    for (const path of ['/lab', '/lab.html', '/lab/look']) assert.equal((await s.call('GET', path)).status, 404, path);
    assert.equal((await s.call('PUT', '/lab/look', { look: {} })).status, 405);
  });

  test('search engines are told to skip the admin panel', async () => {
    const res = await s.call('GET', '/admin');
    assert.equal(res.status, 200);
    assert.match(res.data, /noindex/);
  });
});

describe('the export', () => {
  let dir, store;
  const run = (o = {}) => exportSite({ store, dist: join(dir, 'dist'), out: join(dir, 'out'), ...o });
  const read = (name) => readFile(join(dir, 'out', name), 'utf8');
  const missing = (name) => assert.rejects(read(name), { code: 'ENOENT' }, name);
  const rules = (html) => /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'resume-export-'));
    await Promise.all([mkdir(join(dir, 'dist', 'assets'), { recursive: true }), mkdir(join(dir, 'data', 'media'), { recursive: true })]);
    await Promise.all([
      ...PAGES.map((name) => cp(join(rootDir, `${name}.html`), join(dir, 'dist', `${name}.html`))),
      writeFile(join(dir, 'dist', 'assets', 'index-abc.js'), ''),
      writeFile(join(dir, 'dist', 'assets', 'admin-abc.js'), ''),
      writeFile(join(dir, 'data', 'content.json'), JSON.stringify(sample)),
      writeFile(join(dir, 'data', 'media', 'photo.png'), PNG),
    ]);
    store = new Store(join(dir, 'data'));
  });
  after(() => rm(dir, { recursive: true, force: true }));

  test('every address has its page, and the private parts stay at home', async () => {
    // Without an address no app could find the picture.
    assert.deepEqual(await run(), { pages: 13, linked: false, pdf: true, picture: false });
    for (const path of ['', 'about/', 'skills/', 'experience/', 'experience/second-job/', 'experience/two/', 'contact/']) {
      const html = await read(`${path}index.html`);
      assert.match(html, /<h1 id="hero-name"><a href="\/about\/">Sam Sample<\/a><\/h1>/, path);
      assert.doesNotMatch(html, /<!--(head|app|content)-->|name="github"/, path);
    }
    assert.match(await read('404.html'), /Sam Sample/);
    // Without an address there is nothing to list.
    assert.equal(await read('robots.txt'), 'User-agent: *\nAllow: /\n');
    await missing('sitemap.xml');
    assert.deepEqual(await readFile(join(dir, 'out', 'media', 'photo.png')), PNG);
    for (const name of ['admin.html', 'simple.html', 'print.html', 'admin/index.html', 'assets/admin-abc.js', 'content.json']) await missing(name);
  });

  test('the simple page and the PDF are part of it', async () => {
    await run({ origin: 'https://sam.example' });
    const simple = await read('simple/index.html');
    assert.match(simple, /<html lang="en" data-paper="auto">[\s\S]*<h1>Sam Sample<\/h1>/);
    assert.doesNotMatch(simple, /<!--(head|app|content)-->/);
    // The site has it in a frame, so for search engines its text would be a part of every page.
    assert.match(simple, /content="noindex"/);
    assert.match(await read('print/index.html'), /data-top="dark"[\s\S]*noindex[\s\S]*>sam\.example</);
    assert.match(await read('Sam-Sample-Resume.pdf'), /^%PDF-1\.4 http:\/\/127\.0\.0\.1:\d+\/print\/$/);
  });

  test('every page has a title, a text and one address of its own', async () => {
    await run({ origin: 'https://sam.example', changed: '2026-12-23' });
    const list = await read('sitemap.xml');
    assert.equal(await read('robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: https://sam.example/sitemap.xml\n');
    const urls = [...list.matchAll(/<url><loc>https:\/\/sam\.example(\/[^<]*)<\/loc><lastmod>2026-12-23<\/lastmod><\/url>/g)].map((m) => m[1]);
    assert.equal(urls.length, list.split('<url>').length - 1);
    assert.deepEqual(urls.slice(0, 4), ['/', '/about/', '/skills/', '/skills/mobile/']);
    const seen = { title: new Set(), text: new Set() };
    for (const path of urls) {
      const html = await read(`.${path}index.html`);
      const one = (re) => { const all = [...html.matchAll(re)]; assert.equal(all.length, 1, `${path} ${re}`); return all[0][1]; };
      seen.title.add(one(/<title>([^<]*)<\/title>/g));
      seen.text.add(one(/<meta name="description" content="([^"]*)">/g));
      assert.equal(one(/<link rel="canonical" href="([^"]*)">/g), `https://sam.example${path}`);
      assert.equal(one(/<meta property="og:url" content="([^"]*)">/g), `https://sam.example${path}`);
      const graph = JSON.parse(one(/<script type="application\/ld\+json">([^<]*)<\/script>/g))['@graph'];
      assert.equal(graph[0].url, `https://sam.example${path}`);
      assert.equal(graph[0].dateModified, '2026-12-23');
      const person = graph.find((n) => n['@type'] === 'Person') ?? graph[0].mainEntity;
      assert.deepEqual([person['@type'], person.name, person.sameAs, person.knowsLanguage], ['Person', 'Sam Sample', ['https://github.com/sam'], ['English']]);
      const trail = graph.find((n) => n['@type'] === 'BreadcrumbList')?.itemListElement ?? [];
      assert.equal(trail.at(-1)?.item, path === '/' ? undefined : `https://sam.example${path}`);
    }
    assert.deepEqual([seen.title.size, seen.text.size], [urls.length, urls.length]);
    // The old address of the projects says where they are now, and a page that is not there says nothing.
    assert.match(await read('projects/index.html'), /<link rel="canonical" href="https:\/\/sam\.example\/experience\/">/);
    const lost = await read('404.html');
    assert.match(lost, /content="noindex"/);
    assert.doesNotMatch(lost, /rel="canonical"|ld\+json/);
  });

  test('a PDF of their own is not replaced, and without any it is said', async () => {
    const own = new Store(join(dir, 'own'));
    await mkdir(own.media, { recursive: true });
    const save = (content) => writeFile(own.file, JSON.stringify(content));
    const before = (await browser.printed()).length;
    await save({ ...sample, look: { ...DEFAULT_LOOK, pdfFrom: 'file' } });
    assert.equal((await run({ store: own, out: join(dir, 'out2') })).pdf, true);
    assert.equal((await browser.printed()).length, before);
    const warn = console.warn;
    console.warn = () => {};
    await browser.breaks(true);
    try {
      await save({ ...sample, profile: { ...sample.profile, resume: '' } });
      assert.equal((await run({ store: own, out: join(dir, 'out2') })).pdf, false);
    } finally {
      await browser.breaks(false);
      console.warn = warn;
    }
  });

  test('the wide picture waits for a page that is only being opened', async () => {
    const root = { classList: new Set() };
    root.classList.contains = root.classList.has;
    for (const documentElement of [null, root]) assert.equal(await runInNewContext(DRAWN, { document: { documentElement } }), false);
  });

  test('a shared link has a wide picture of the first page, or the photo', async () => {
    const o = { origin: 'https://sam.example' };
    const head = async (name) => Object.fromEntries([...(await read(name)).matchAll(/<meta (?:property|name)="(og:image[^"]*|twitter:card)" content="([^"]*)">/g)].map((m) => m.slice(1)));
    assert.equal((await run(o)).picture, true);
    const shot = await readFile(join(dir, 'out', 'share.jpg'));
    const { url, size, source } = JSON.parse(shot);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.deepEqual(size, [1200, 630]);
    assert.match(source, /adoptedStyleSheets/);
    // Another picture gets another address, because apps keep the one they know.
    const image = `https://sam.example/share.jpg?v=${createHash('sha1').update(shot).digest('hex').slice(0, 8)}`;
    for (const name of ['index.html', 'about/index.html', 'simple/index.html'])
      assert.deepEqual(await head(name), { 'og:image': image, 'og:image:alt': sample.site.title, 'og:image:type': 'image/jpeg', 'og:image:width': '1200', 'og:image:height': '630', 'twitter:card': 'summary_large_image' }, name);
    // Search engines still get the photo of the person.
    assert.match(await read('index.html'), /"image":"https:\/\/sam\.example\/media\/photo\.png"/);

    const { warn } = console;
    const said = [];
    console.warn = (text) => said.push(text);
    await browser.breaks(true);
    try {
      assert.equal((await run(o)).picture, false);
    } finally {
      await browser.breaks(false);
      console.warn = warn;
    }
    assert.ok(said.includes('The picture for shared links was not made: the browser stopped. The photo takes its place.'), said.join());
    await missing('share.jpg');
    assert.deepEqual(await head('index.html'), { 'og:image': 'https://sam.example/media/photo.png', 'og:image:alt': sample.site.title, 'twitter:card': 'summary' });
  });

  test('for GitHub the admin panel is part of it, and it knows where to save', async () => {
    await run({ repo: 'sam/sam.github.io', branch: 'main', origin: 'https://sam.github.io' });
    const admin = await read('admin/index.html');
    assert.match(admin, /<meta name="github" content="sam\/sam\.github\.io main" \/>/);
    assert.match(admin, /noindex/);
    await read('assets/admin-abc.js');
    assert.deepEqual(JSON.parse(await read('content.json')), sample);
    // The locked token of the counter is only for the panel in other browsers.
    await missing('counter.json');
    const box = { counter: 'sam', box: 'locked' };
    await writeFile(join(dir, 'data', 'counter.json'), JSON.stringify(box));
    try {
      await run({ repo: 'sam/sam.github.io' });
      assert.deepEqual(JSON.parse(await read('counter.json')), box);
      await run();
      await missing('counter.json');
    } finally {
      await rm(join(dir, 'data', 'counter.json'));
    }
    // Neither are the visitors, which are asked while the site is made.
    await missing('numbers.json');
    const counts = async (_, { before }) => ({ at: 1, reports: {}, before });
    await run({ repo: 'sam/sam.github.io', origin: 'https://sam.github.io', counts });
    assert.deepEqual(JSON.parse(await read('numbers.json')), { at: 1, reports: {}, before: 'https://sam.github.io/numbers.json' });
    await run({ counts });
    await missing('numbers.json');
    await run({ repo: 'sam/sam.github.io', branch: 'main', origin: 'https://sam.github.io' });
    const page = await read('about/index.html');
    assert.match(page, /<link rel="canonical" href="https:\/\/sam\.github\.io\/about\/">/);
    assert.match(page, /<meta property="og:image" content="https:\/\/sam\.github\.io\/share\.jpg\?v=[0-9a-f]{8}">/);
  });

  test('pages load only what belongs to them, and only the panel talks to GitHub and the counters', async () => {
    const page = await read('index.html');
    const [, css] = /<style>([^<]*)<\/style>/.exec(page);
    assert.ok(rules(page).includes(`style-src 'self' 'sha256-${createHash('sha256').update(css).digest('base64')}'`));
    assert.match(rules(page), /default-src 'none'.*connect-src 'self';/);
    assert.match(rules(await read('admin/index.html')), /connect-src 'self' https:\/\/api\.github\.com https:\/\/\*\.goatcounter\.com;/);
    for (const html of [page, await read('admin/index.html'), await read('simple/index.html')]) assert.doesNotMatch(rules(html), /unsafe|frame-ancestors/);
    for (const name of ['simple/index.html', 'print/index.html']) {
      const html = await read(name);
      assert.ok(rules(html).includes(createHash('sha256').update(/<style>([^<]*)<\/style>/.exec(html)[1]).digest('base64')), name);
    }
  });

  test('the version is the name git gives to the content', async () => {
    assert.equal(await read('version.txt'), execFileSync('git', ['hash-object', '--no-filters', store.file], { encoding: 'utf8' }).trim());
  });

  test('nothing is left from the export before', async () => {
    await writeFile(join(dir, 'out', 'old.txt'), 'old');
    await run();
    for (const name of ['old.txt', 'admin/index.html']) await missing(name);
  });

  test('without a build it says what to do', async () => {
    await assert.rejects(run({ dist: join(dir, 'nothing') }), /npm run build/);
    assert.match(await read('index.html'), /Sam Sample/);
  });
});

test('the name of a job stays readable where space is short, and no line starts with a dash', () => {
  assert.equal(brief('Arsham - IPAAM Fintech, Tourism Bank'), 'Arsham - IPAAM Fintech');
  assert.equal(brief('Rastak Company (Hamkelasi System)'), 'Rastak Company');
  assert.equal(whole('ToBank SDUI at Arsham - IPAAM Fintech'), 'ToBank SDUI at Arsham\u00a0- IPAAM Fintech');
  assert.equal(whole('AI-Agent Engineer'), '<span class="whole">AI-Agent</span> Engineer');
});
