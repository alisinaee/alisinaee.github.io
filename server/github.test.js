// The admin panel on GitHub Pages, tried against a pretend GitHub.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { repository } from '../src/admin/github.ts';
import { keyOf, lock, panelKey, unlock } from '../src/admin/vault.ts';
import { contentHash } from '../src/shared/look.js';
import { settled } from '../src/shared/own.ts';
import { cleanContent } from '../src/shared/schema.js';
import { DEFAULT_LOOK } from '../src/shared/settings.js';
import { fakeGitHub, nameOf } from './fake-github.js';
import { PNG, sample } from './sample.js';

const REPO = 'sam/sam.github.io';
/** Only for these tests. */
const USER = { username: 'sam', password: 'only for tests' };
const ACCOUNT = createHash('sha256').update(`${USER.username}:${USER.password}`).digest('hex');
const open = () => repository(REPO, 'main', ACCOUNT);
const storage = () => {
  const all = new Map();
  return { getItem: (k) => all.get(k) ?? null, setItem: (k, v) => all.set(k, v), removeItem: (k) => all.delete(k), all };
};
const text = (data) => `${JSON.stringify(data, null, 2)}\n`;
const refused = (status, message) => (err) => err.status === status && message.test(err.message);

describe('the token of the visitor counter in every browser', () => {
  const real = globalThis.fetch;
  afterEach(() => (globalThis.fetch = real));

  test('only the same name and password open the box', async () => {
    const [key, other, sam] = await Promise.all([keyOf('sam', 'secret one'), keyOf('sam', 'secret two'), keyOf('max', 'secret one')]);
    assert.equal(await keyOf('sam', 'secret one'), key);
    const [one, two] = await Promise.all([lock('a-token', key), lock('a-token', key)]);
    assert.notEqual(one, two);
    assert.doesNotMatch(atob(one), /token/);
    assert.equal(await unlock(one, key), 'a-token');
    for (const [box, k] of [[one, other], [one, sam], [`${one.slice(0, -6)}AAAA==`, key], ['', key], [undefined, key], ['???', key]]) assert.equal(await unlock(box, k), '');
  });

  test('one browser puts it online, and another one takes it from there', async () => {
    const git = fakeGitHub({ repo: REPO, files: { 'README.md': 'Hello', 'data/content.json': text(sample) } });
    globalThis.fetch = git.fetch;
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    const first = open();
    await first('POST', '/api/login', { ...USER, stay: true });
    const key = panelKey();
    assert.ok(key.length > 40 && ![...localStorage.all.values()].some((v) => v.includes(USER.password)));
    await assert.rejects(first('PUT', '/api/counter', { counter: 'sam', box: 'x' }), refused(400, /Connect GitHub/));
    await first('POST', '/api/github-token', { token: 'may-write', stay: true });
    assert.deepEqual(await first('GET', '/api/counter'), {});
    await first('PUT', '/api/counter', { counter: 'sam', box: await lock('a-token', key) });
    assert.equal((await first('GET', '/api/counter')).counter, 'sam');
    assert.deepEqual(JSON.parse(git.file('data/content.json')), sample, 'the content stays as it is');

    const file = String(git.file('data/counter.json'));
    assert.doesNotMatch(file, /a-token/);
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    const asked = [];
    globalThis.fetch = async (url) => (asked.push(String(url)), new Response(file));
    const second = open();
    await second('POST', '/api/login', { ...USER });
    const { box } = await second('GET', '/api/counter');
    assert.equal(await unlock(box, panelKey()), 'a-token');
    assert.deepEqual(asked, ['/counter.json']);
    globalThis.fetch = async () => new Response('', { status: 404 });
    assert.deepEqual(await second('GET', '/api/counter'), {});
  });

  test('a browser that was signed in before has no key', () => {
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    assert.equal(panelKey(), '');
    localStorage.setItem('admin-session', '1');
    assert.equal(panelKey(), '');
  });
});

describe('the admin panel on GitHub', () => {
  const real = globalThis.fetch;
  let git, api;
  beforeEach(async () => {
    git = fakeGitHub({ repo: REPO, files: { 'README.md': 'Hello', 'data/content.json': text(sample) } });
    globalThis.fetch = git.fetch;
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    api = open();
    await api('POST', '/api/github-token', { token: ' may-write\n', stay: false });
    git.log.length = 0;
  });
  afterEach(() => (globalThis.fetch = real));

  /** A browser without a token, and a site whose content can change. */
  function browser(content = sample) {
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    const site = { online: content, calls: [], earlier: null };
    globalThis.fetch = async (url, init) => {
      if (String(url) === '/earlier.bin') return site.earlier ? new Response(gzipSync(JSON.stringify(site.earlier))) : new Response('', { status: 404 });
      if (String(url) !== '/content.json') return site.github ? git.fetch(url, init) : assert.fail(`Nothing should be asked: ${url}`);
      site.calls.push(url);
      return new Response(text(site.online), { headers: { 'Content-Type': 'application/json' } });
    };
    return site;
  }

  test('name and password open the panel without GitHub, and a save stays in this browser', async () => {
    const site = browser();
    const panel = open();
    assert.deepEqual(await panel('GET', '/api/session'), { signedIn: false, needsSetup: false, github: false });
    await assert.rejects(panel('POST', '/api/login', { ...USER, password: 'wrong' }), refused(401, /Wrong username/));
    await assert.rejects(panel('POST', '/api/login', { ...USER, username: 'other' }), refused(401, /Wrong username/));
    assert.deepEqual(await panel('POST', '/api/login', { ...USER, stay: false }), { ok: true, github: false });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [1, 0]);
    assert.deepEqual(await panel('GET', '/api/session'), { signedIn: true, needsSetup: false, github: false });

    const loaded = await panel('GET', '/api/content');
    assert.deepEqual(loaded, { content: sample, tag: 'published', local: false, online: sample, base: contentHash(sample), old: null, back: false });
    assert.deepEqual(site.calls, ['/content.json']);

    loaded.content.profile.role = 'Edited here';
    assert.deepEqual(await panel('PUT', '/api/content', { content: loaded.content, tag: loaded.tag }), { content: loaded.content, tag: 'local', local: true });
    const again = await open()('GET', '/api/content');
    assert.deepEqual([again.content.profile.role, again.local, again.old], ['Edited here', true, null]);

    await panel('DELETE', '/api/local');
    assert.deepEqual((await panel('GET', '/api/content')).content, sample);

    await panel('POST', '/api/login', { ...USER, stay: true });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 1]);
    await panel('POST', '/api/logout', {});
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 0]);
  });

  test('an update of the site never touches the edits of this browser', async () => {
    const site = browser();
    const { content } = await open()('GET', '/api/content');
    content.profile.role = 'Edited here';
    content.look = { ...content.look, white: 72, grow: 200 };
    await open()('PUT', '/api/content', { content });
    await open()('POST', '/api/looks', { look: { ...DEFAULT_LOOK, bulge: 4 } });
    const kept = new Map(localStorage.all);

    site.online = cleanContent({ ...sample, profile: { ...sample.profile, role: 'Newer', status: 'Newer' }, look: { ...sample.look, white: 50, blur: 40 } });
    for (const turn of ['first', 'second']) {
      const now = await open()('GET', '/api/content');
      assert.deepEqual([now.content.profile.role, now.content.profile.status, now.local, now.old], ['Edited here', 'Newer', true, null], turn);
      assert.deepEqual([now.content.look, now.online], [content.look, site.online], turn);
      assert.deepEqual(localStorage.all, kept, turn);
    }
    // The next save starts from the version that was online then, and the next update comes on top of that.
    const next = await open()('GET', '/api/content');
    next.content.look.white = 90;
    await open()('PUT', '/api/content', { content: next.content });
    site.online = cleanContent({ ...site.online, profile: { ...site.online.profile, status: 'Newest' } });
    const now = await open()('GET', '/api/content');
    assert.deepEqual([now.content.profile.role, now.content.profile.status, now.content.look.white, now.content.look.grow], ['Edited here', 'Newest', 90, 200]);
    // Edits that cannot be read are no reason not to open.
    localStorage.setItem('demo-content', '{"profile":');
    assert.equal((await open()('GET', '/api/content')).content.profile.role, 'Newer');
  });

  /** What a panel from before the menu had its own settings would have kept. */
  const before = (content) => ({ ...content, look: Object.fromEntries(Object.entries(content.look).filter(([k]) => !/^(menuWhite|menuBlack|grow[A-Z])/.test(k))) });

  test('an update that only brings new settings leaves the edits of an older panel in use', async () => {
    browser();
    localStorage.setItem('demo-content', JSON.stringify(before({ ...sample, look: { ...sample.look, white: 72 } })));
    localStorage.setItem('demo-base', contentHash(before(sample)));
    const now = await open()('GET', '/api/content');
    assert.deepEqual([now.local, now.old, now.content], [true, null, { ...sample, look: { ...sample.look, white: 72, menuWhite: 72 } }]);
    await open()('PUT', '/api/content', { content: now.content });
    assert.deepEqual([...localStorage.all.keys()].sort(), ['demo-content', 'demo-from']);
  });

  /** Everything that is new in the texts of the site. */
  const newer = cleanContent({ ...sample, profile: { ...sample.profile, status: 'Newer' }, experience: [{ ...sample.experience[0], name: 'New job' }, ...sample.experience] });
  /** What an older panel kept: the edits, and only a name for the version they started from. */
  const older = (white, base = contentHash(before(sample))) => {
    localStorage.setItem('demo-content', JSON.stringify(before({ ...sample, profile: { ...sample.profile, role: 'Mine' }, look: { ...sample.look, white } })));
    if (base) localStorage.setItem('demo-base', base);
  };
  const mine = ({ content: c }) => [c.look.white, c.profile.role, c.profile.status, c.experience.length];
  const both = [72, 'Mine', 'Newer', newer.experience.length];

  test('edits of an older panel stay in use when an update changes the texts of the site', async () => {
    const site = browser(newer);
    site.earlier = [{ base: 'other', content: { ...sample, skills: [] } }, { base: contentHash(before(sample)), content: before(sample) }];
    older(72);
    const now = await open()('GET', '/api/content');
    assert.deepEqual([now.local, now.old, now.back, mine(now)], [true, null, false, both]);
    // From now on this browser knows what they started from.
    assert.deepEqual([...localStorage.all.keys()].sort(), ['demo-content', 'demo-from']);
    site.earlier = null;
    site.online = cleanContent({ ...newer, profile: { ...newer.profile, status: 'Newest' } });
    assert.deepEqual(mine(await open()('GET', '/api/content')), [72, 'Mine', 'Newest', newer.experience.length]);
  });

  test('edits stay in use when nothing says what they started from', async () => {
    for (const base of ['unknown', null]) {
      const site = browser(newer);
      site.earlier = [{ base: 'other', content: { ...sample, skills: [], about: { ...sample.about, summary: 'Other' } } }, { base: 'one', content: before(sample) }];
      older(72, base);
      assert.deepEqual(mine(await open()('GET', '/api/content')), both, base);
      // Without the earlier versions what was saved wins, and the next visit tries again.
      browser(newer);
      older(72, base);
      const kept = new Map(localStorage.all);
      const now = await open()('GET', '/api/content');
      assert.deepEqual([now.local, ...mine(now).slice(0, 2)], [true, 72, 'Mine'], base);
      assert.deepEqual(localStorage.all, kept, base);
    }
  });

  test('edits that an update had put aside are in use again', async () => {
    for (const from of [null, sample]) {
      const site = browser(newer);
      site.earlier = [{ base: 'one', content: before(sample) }];
      older(72, null);
      localStorage.setItem('demo-old', localStorage.getItem('demo-content'));
      localStorage.removeItem('demo-content');
      if (from) localStorage.setItem('demo-old-from', JSON.stringify(from));
      const now = await open()('GET', '/api/content');
      assert.deepEqual([now.local, now.old, now.back, mine(now)], [true, null, true, both]);
      const again = await open()('GET', '/api/content');
      assert.deepEqual([again.back, mine(again), [...localStorage.all.keys()].sort()], [false, both, ['demo-content', 'demo-from']]);
    }
  });

  test('newer edits do not touch the ones that were put aside, and those can still be loaded', async () => {
    const site = browser(newer);
    localStorage.setItem('demo-old', JSON.stringify(before({ ...sample, look: { ...sample.look, white: 60 } })));
    localStorage.setItem('demo-content', JSON.stringify({ ...sample, look: { ...sample.look, white: 90 } }));
    localStorage.setItem('demo-from', JSON.stringify(sample));
    const now = await open()('GET', '/api/content');
    assert.deepEqual([now.content.look.white, now.content.profile.status, now.old.look.white, now.back], [90, 'Newer', 60, false]);
    assert.equal(site.calls.length, 1);
    await open()('DELETE', '/api/old');
    assert.equal((await open()('GET', '/api/content')).old, null);
  });

  test('while GitHub is connected the edits of this browser wait, and after that they are in use again', async () => {
    const site = browser();
    older(72);
    site.github = true;
    const panel = open();
    await panel('POST', '/api/github-token', { token: 'may-write' });
    const remote = await panel('GET', '/api/content');
    assert.deepEqual([remote.content.look.white, remote.old.look.white], [sample.look.white, 72]);
    assert.equal(await settled(sample), null);
    await panel('DELETE', '/api/github-token');
    site.earlier = [];
    const now = await panel('GET', '/api/content');
    assert.deepEqual([now.content.look.white, now.old, now.back], [72, null, true]);
    // When others have to wait, the look of the first ones is among the kept looks.
    for (const white of [60, 50]) {
      older(white);
      await panel('POST', '/api/github-token', { token: 'may-write' });
    }
    assert.deepEqual(JSON.parse(localStorage.getItem('demo-looks')).map((k) => [k.name, k.look.white]), [['Mine 1', 60]]);
  });

  test('a save that this browser has no room for leaves the last one as it was', async () => {
    browser();
    const { content } = await open()('GET', '/api/content');
    await open()('PUT', '/api/content', { content: { ...content, look: { ...content.look, white: 72 } } });
    const kept = new Map(localStorage.all);
    const { setItem } = localStorage;
    localStorage.setItem = (k, v) => {
      if (k === 'demo-from' && v !== kept.get(k)) throw new Error('QuotaExceededError');
      setItem(k, v);
    };
    const panel = open();
    globalThis.fetch = async () => new Response(text({ ...sample, profile: { ...sample.profile, role: 'Newer' } }));
    await assert.rejects(panel('PUT', '/api/content', { content }), refused(413, /storage is full/));
    assert.deepEqual(localStorage.all, kept);
  });

  test('edits, pictures and looks of this browser go online with the first save after GitHub is connected', async () => {
    const site = browser();
    const { content } = await open()('GET', '/api/content');
    const { url } = await open()('POST', '/api/media?name=me.png', new Blob([PNG], { type: 'image/png' }));
    content.profile.photo = url;
    await open()('PUT', '/api/content', { content });
    await open()('POST', '/api/looks', { look: { ...DEFAULT_LOOK, bulge: 4 } });

    // Another visit, so nothing is left in memory. GitHub already has something newer.
    git.push({ 'data/content.json': text({ ...sample, profile: { ...sample.profile, role: 'Newer' } }) });
    site.github = true;
    const panel = open();
    await panel('POST', '/api/github-token', { token: 'may-write' });
    const remote = await panel('GET', '/api/content');
    assert.deepEqual([remote.content.profile.photo, remote.content.profile.role, remote.old.profile.photo, remote.old.profile.role], [sample.profile.photo, 'Newer', url, 'Newer']);
    await panel('PUT', '/api/content', { content: remote.old, tag: remote.tag });
    assert.equal(git.history().length, 3);
    assert.deepEqual(git.file(`data${url}`), PNG);
    assert.equal(JSON.parse(git.file('data/content.json')).profile.photo, url);
    assert.deepEqual(JSON.parse(git.file('data/looks.json')).map((k) => [k.name, k.look.bulge]), [['Mine 1', 4]]);
    await panel('DELETE', '/api/old');
    assert.deepEqual([...localStorage.all.keys()].filter((k) => k.startsWith('demo-')), []);
  });

  test('a file that this browser has no room for is refused, not lost later', async () => {
    browser();
    localStorage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    await assert.rejects(open()('POST', '/api/media?name=me.png', new Blob([PNG])), refused(413, /Connect GitHub/));
  });

  test('only a token that may write connects GitHub, and disconnecting returns to browser mode', async () => {
    const fresh = open();
    await assert.rejects(fresh('POST', '/api/github-token', { token: 'wrong' }), refused(401, /does not accept/));
    await assert.rejects(fresh('POST', '/api/github-token', { token: 'may-read' }), refused(403, /Read and write/));
    assert.equal(sessionStorage.getItem('github-token'), 'may-write');
    assert.equal(git.history().length, 1);
    assert.deepEqual(await api('DELETE', '/api/github-token'), { ok: true, github: false });
    assert.equal(sessionStorage.getItem('github-token'), null);
    assert.deepEqual(await api('GET', '/api/session'), { signedIn: true, needsSetup: false, github: false });
  });

  test('the token stays on this device only when asked, and signing out forgets it', async () => {
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [1, 0]);
    assert.deepEqual(await api('GET', '/api/session'), { signedIn: true, needsSetup: false, github: true });
    await api('POST', '/api/github-token', { token: 'may-write', stay: true });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 1]);
    // Connecting again after the token ran out keeps that choice.
    await api('POST', '/api/github-token', { token: 'may-write' });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 1]);
    await api('POST', '/api/logout', {});
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 0]);
    assert.deepEqual(await api('GET', '/api/session'), { signedIn: false, needsSetup: false, github: false });
  });

  test('a save is one commit with the content and the new files', async () => {
    const { content, tag } = await api('GET', '/api/content');
    assert.deepEqual(content, sample);
    const used = await api('POST', '/api/media?name=My%20Photo.gif', new Blob([PNG]));
    const unused = await api('POST', '/api/media?name=other.png', new Blob([PNG, 'x']));
    assert.match(used.url, /^\/media\/My-Photo-[0-9a-f]{8}\.png$/);
    assert.equal(git.history().length, 1);

    content.profile.photo = used.url;
    content.projects[0].name = 'نام تازه';
    const saved = await api('PUT', '/api/content', { content, tag });
    assert.deepEqual(saved.content, content);
    const [last, first] = git.history();
    assert.equal(git.history().length, 2);
    assert.equal(last.message, 'Update profile, projects');
    assert.deepEqual(last.parents, [first.sha]);
    assert.deepEqual(git.paths(), ['README.md', 'data/content.json', `data${used.url}`]);
    assert.equal(git.file('data/content.json').toString(), text(content));
    assert.deepEqual(git.file(`data${used.url}`), PNG);
    assert.equal(git.paths().includes(`data${unused.url}`), false);
    assert.equal(saved.tag, nameOf(text(content)));
    assert.deepEqual(await api('GET', '/api/content'), { ...saved, base: contentHash(content), old: null });
  });

  test('settings that came with an update are not named as a change', async () => {
    git.push({ 'data/content.json': text(before(sample)) });
    const { content, tag } = await api('GET', '/api/content');
    content.profile.role = 'Something new';
    await api('PUT', '/api/content', { content, tag });
    assert.equal(git.history()[0].message, 'Update profile');
    assert.equal(JSON.parse(git.file('data/content.json')).look.menuWhite, content.look.white);
  });

  test('the private address of the account never gets into a commit', async () => {
    const { content, tag } = await api('GET', '/api/content');
    content.profile.role = 'Something new';
    await api('PUT', '/api/content', { content, tag });
    const who = { name: 'Sam Sample', email: '7+sam@users.noreply.github.com' };
    assert.deepEqual([git.history()[0].author, git.history()[0].committer], [who, who]);
    assert.equal(JSON.stringify(git.log).includes(git.user.email), false);
  });

  test('a mistake names its place, and nothing is sent', async () => {
    const { content, tag } = await api('GET', '/api/content');
    content.contact.email = 'nobody';
    git.log.length = 0;
    await assert.rejects(api('PUT', '/api/content', { content, tag }), (err) => err.status === 422 && err.path === 'contact.email');
    await assert.rejects(api('POST', '/api/check', { ...content }), refused(422, /not an email/));
    await assert.rejects(api('POST', '/api/media?name=a.png', new Blob(['<script>'])), refused(415, /PNG/));
    assert.equal(git.log.length, 0);
  });

  test('an edit that started from an older version does not overwrite a newer one', async () => {
    const { content, tag } = await api('GET', '/api/content');
    git.push({ 'data/content.json': text({ ...sample, profile: { ...sample.profile, role: 'From another device' } }) });
    content.profile.role = 'Mine';
    await assert.rejects(api('PUT', '/api/content', { content, tag }), refused(409, /somewhere else/));
    assert.match(git.file('data/content.json').toString(), /From another device/);
    // The panel then asks for the new version, and the next save replaces it.
    const now = await api('GET', '/api/content');
    await api('PUT', '/api/content', { content, tag: now.tag });
    assert.match(git.file('data/content.json').toString(), /"Mine"/);
    assert.equal(git.history().length, 3);
  });

  test('when somebody is faster, both changes are kept', async () => {
    const { content, tag } = await api('GET', '/api/content');
    let times = 2;
    git.before = async (method) => {
      if (method === 'PATCH' && times-- > 0) git.push({ 'README.md': `Hello ${times}` });
    };
    content.profile.role = 'Mine';
    await api('PUT', '/api/content', { content, tag });
    assert.equal(git.file('README.md').toString(), 'Hello 0');
    assert.match(git.file('data/content.json').toString(), /"Mine"/);
    assert.deepEqual(git.history().map((c) => c.message), ['Update profile', 'By hand', 'By hand', 'First']);
    assert.equal(git.log.some((r) => r.data?.force), false);
  });

  test('a save without a change makes no commit', async () => {
    const { content, tag } = await api('GET', '/api/content');
    assert.equal((await api('PUT', '/api/content', { content, tag })).tag, tag);
    assert.equal(git.history().length, 1);
  });

  test('looks are kept without building the site again, and names are never used twice', async () => {
    assert.deepEqual((await api('GET', '/api/looks')).kept, []);
    await Promise.all([1, 2, 3].map((bulge) => api('POST', '/api/looks', { look: { ...DEFAULT_LOOK, bulge, nonsense: 1 } })));
    const { kept } = await api('GET', '/api/looks');
    assert.deepEqual(kept.map((k) => k.name), ['Mine 1', 'Mine 2', 'Mine 3']);
    assert.deepEqual(kept.map((k) => k.look.bulge).sort(), [1, 2, 3]);
    assert.equal('nonsense' in kept[0].look, false);
    assert.deepEqual((await api('DELETE', '/api/looks?name=Mine%202')).kept.map((k) => k.name), ['Mine 1', 'Mine 3']);
    assert.equal(git.history().length, 5);
    for (const { message } of git.history().slice(0, 4)) assert.match(message, /\[skip ci\]$/);
    assert.equal(git.file('data/content.json').toString(), text(sample));
  });

  test('trouble is explained', async () => {
    sessionStorage.setItem('github-token', 'ran-out');
    await assert.rejects(open()('GET', '/api/content'), refused(401, /does not accept/));
    globalThis.fetch = async () => new Response('{}', { status: 403, headers: { 'retry-after': '60' } });
    await assert.rejects(api('GET', '/api/content'), refused(429, /short break/));
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(api('GET', '/api/content'), refused(0, /did not answer/));
  });

  test('projects come from the public list of the account', async () => {
    assert.deepEqual((await api('GET', '/api/github?user=sam')).repos, [{ repo: 'sam/tool', name: 'my tool', url: 'https://github.com/sam/tool', stars: 5, summary: '', stack: ['Dart'] }]);
  });
});
