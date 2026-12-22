import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, describe, test } from 'node:test';
import { DEFAULT_LOOK, LOOK, PRESETS, SETTINGS, withPreset } from '../src/shared/settings.js';
import { logoOf } from '../src/shared/logos.js';
import { formatDownloads, json, parseDownloads, renderApp, renderHead, safeUrl, slug, slugs } from '../src/shared/render.js';
import { cleanContent, cleanLook, ContentError } from '../src/shared/schema.js';
import { exportSite } from './export.js';
import { createLab } from './lab.js';
import { Looks } from './looks.js';
import { PNG, sample } from './sample.js';
import { createSite } from './site.js';
import { rootDir, Store } from './store.js';

const copy = () => structuredClone(sample);
const secret = () => randomBytes(12).toString('hex');

/** A site with its own copy of the data, on a free port. */
async function launch() {
  const dir = await mkdtemp(join(tmpdir(), 'resume-test-'));
  const dist = join(dir, 'dist');
  await mkdir(join(dist, 'assets'), { recursive: true });
  await Promise.all([
    cp(join(rootDir, 'index.html'), join(dist, 'index.html')),
    cp(join(rootDir, 'admin.html'), join(dist, 'admin.html')),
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

  test('every look to start from can be saved as it is', () => {
    for (const [name, values] of PRESETS) {
      const look = { ...DEFAULT_LOOK, ...values };
      assert.deepEqual(cleanContent({ ...copy(), look }).look, look, name);
    }
  });

  test('a look to start from leaves the rows and boxes alone', () => {
    const mine = { ...DEFAULT_LOOK, font: 'syne', rows: 7, angle: 10, radius: 90, cardWidth: 600, blur: 1, tint: 5 };
    for (const [name, values] of PRESETS) {
      const { font, rows, angle, radius, cardWidth, blur, tint } = withPreset(mine, values);
      assert.deepEqual([font, rows, angle, radius, cardWidth], ['syne', 7, 10, 90, 600], name);
      assert.notDeepEqual([blur, tint], [1, 5], name);
    }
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

describe('templates', () => {
  test('text from the content never becomes markup', () => {
    const bad = '"><img src=x onerror=alert(1)></script><script>';
    const c = copy();
    const fill = (v) => (typeof v === 'string' ? bad : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);
    const all = fill(c);
    for (const html of [renderApp(all, 'home'), renderHead(all, 'https://example.com'), json(all)]) {
      assert.doesNotMatch(html, /<img src=x/);
      assert.doesNotMatch(html, /<script>(?!\{)/);
    }
  });

  test('only safe links are linked', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', '//evil.example', 'vbscript:x']) assert.equal(safeUrl(bad), '', bad);
    for (const good of ['https://a.example/x', 'mailto:a@b.example', 'tel:+1', '/media/a.png']) assert.equal(safeUrl(good), good);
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

  test('every section is in the page, with the opened one first in view', () => {
    const html = renderApp(sample, 'experience');
    for (const id of ['about', 'skills', 'experience', 'contact']) assert.match(html, new RegExp(`id="${id}"`));
    assert.equal(html.match(/is-first/g).length, 1);
    assert.match(html, /is-list is-first" id="experience"/);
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
    assert.match(part('experience'), /<a href="https:\/\/myket\.ir\/app\/a"[^>]*><svg class="logo"[^>]*><use href="#logo-myket"\/>/);
    assert.doesNotMatch(renderApp(sample), /class="(installs|stores)"/, 'nothing is shown without stores');
  });

  test('only a number of installs is counted', () => {
    for (const [text, number] of [['1.1M+', 1_100_000], ['500K', 500_000], ['5,000+', 5000], ['12,500 installs', 12_500], ['iOS', 0], ['5.0★ · Live', 0], ['', 0], [undefined, 0]]) assert.equal(parseDownloads(text), number, String(text));
    assert.deepEqual([0, 950, 5000, 959_999, 1_000_000, 2_310_000].map(formatDownloads), ['', '950+', '5K+', '959K+', '1M+', '2.3M+']);
  });

  test('stores and sites show their own mark, drawn once in the page', () => {
    const marks = { 'Café Bazaar': 'bazaar', Bazaar: 'bazaar', Myket: 'myket', 'Google Play': 'google-play', 'App Store': 'app-store', SibApp: 'sibapp', Sibche: 'sibche', 'https://www.linkedin.com/in/a': 'linkedin', 'https://github.com/a': 'github', 'https://pub.dev/packages/a': 'pub', 'tel:+1555': 'phone', 'mailto:a@b.c': 'mail', Résumé: 'pdf', '/media/a.pdf': 'pdf', 'https://example.com/': '', '': '' };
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
    assert.match((await s.call('GET', '/')).data, /<h1 id="hero-name">New Name &amp; Co<\/h1>/);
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
    assert.equal((await s.call('GET', '/nothing-here')).status, 404);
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
      cp(join(rootDir, 'index.html'), join(dir, 'dist', 'index.html')),
      cp(join(rootDir, 'admin.html'), join(dir, 'dist', 'admin.html')),
      writeFile(join(dir, 'dist', 'assets', 'index-abc.js'), ''),
      writeFile(join(dir, 'dist', 'assets', 'admin-abc.js'), ''),
      writeFile(join(dir, 'data', 'content.json'), JSON.stringify(sample)),
      writeFile(join(dir, 'data', 'media', 'photo.png'), PNG),
    ]);
    store = new Store(join(dir, 'data'));
  });
  after(() => rm(dir, { recursive: true, force: true }));

  test('every address has its page, and the private parts stay at home', async () => {
    assert.deepEqual(await run(), { pages: 11, linked: false });
    for (const path of ['', 'about/', 'skills/', 'experience/', 'experience/second-job/', 'experience/two/', 'contact/']) {
      const html = await read(`${path}index.html`);
      assert.match(html, /<h1 id="hero-name">Sam Sample<\/h1>/, path);
      assert.doesNotMatch(html, /<!--(head|app|content)-->|name="github"/, path);
    }
    assert.match(await read('404.html'), /Sam Sample/);
    assert.deepEqual(await readFile(join(dir, 'out', 'media', 'photo.png')), PNG);
    for (const name of ['admin.html', 'admin/index.html', 'assets/admin-abc.js', 'content.json']) await missing(name);
  });

  test('for GitHub the admin panel is part of it, and it knows where to save', async () => {
    await run({ repo: 'sam/sam.github.io', branch: 'main', origin: 'https://sam.github.io' });
    const admin = await read('admin/index.html');
    assert.match(admin, /<meta name="github" content="sam\/sam\.github\.io main" \/>/);
    assert.match(admin, /noindex/);
    await read('assets/admin-abc.js');
    assert.deepEqual(JSON.parse(await read('content.json')), sample);
    const page = await read('about/index.html');
    assert.match(page, /<link rel="canonical" href="https:\/\/sam\.github\.io\/">/);
    assert.match(page, /<meta property="og:image" content="https:\/\/sam\.github\.io\/media\/photo\.png">/);
  });

  test('pages load only what belongs to them, and only the panel talks to GitHub', async () => {
    const page = await read('index.html');
    const [, css] = /<style>([^<]*)<\/style>/.exec(page);
    assert.ok(rules(page).includes(`style-src 'self' 'sha256-${createHash('sha256').update(css).digest('base64')}'`));
    assert.match(rules(page), /default-src 'none'.*connect-src 'self';/);
    assert.match(rules(await read('admin/index.html')), /connect-src 'self' https:\/\/api\.github\.com;/);
    for (const html of [page, await read('admin/index.html')]) assert.doesNotMatch(rules(html), /unsafe|frame-ancestors/);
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
