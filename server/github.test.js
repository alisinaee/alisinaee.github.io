// The admin panel on GitHub Pages, tried against a pretend GitHub.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { repository } from '../src/admin/github.ts';
import { DEFAULT_LOOK } from '../src/shared/settings.js';
import { fakeGitHub, nameOf } from './fake-github.js';
import { PNG, sample } from './sample.js';

const REPO = 'sam/sam.github.io';
const storage = () => {
  const all = new Map();
  return { getItem: (k) => all.get(k) ?? null, setItem: (k, v) => all.set(k, v), removeItem: (k) => all.delete(k), all };
};
const text = (data) => `${JSON.stringify(data, null, 2)}\n`;
const refused = (status, message) => (err) => err.status === status && message.test(err.message);

describe('the admin panel on GitHub', () => {
  const real = globalThis.fetch;
  let git, api;
  beforeEach(async () => {
    git = fakeGitHub({ repo: REPO, files: { 'README.md': 'Hello', 'data/content.json': text(sample) } });
    globalThis.fetch = git.fetch;
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    api = repository(REPO, 'main');
    await api('POST', '/api/github-token', { token: ' may-write\n', stay: false });
    git.log.length = 0;
  });
  afterEach(() => (globalThis.fetch = real));

  test('username and password opens browser mode without calling GitHub', async () => {
    globalThis.sessionStorage = storage();
    globalThis.localStorage = storage();
    const calls = [];
    let published = text(sample);
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url) === '/content.json') return new Response(published, { status: 200, headers: { 'Content-Type': 'application/json' } });
      throw new Error(`Unexpected fetch: ${url}`);
    };
    const panel = repository(REPO, 'main');
    assert.deepEqual(await panel('GET', '/api/session'), { signedIn: false, needsSetup: false, github: false });
    await assert.rejects(panel('POST', '/api/login', { username: 'admin', password: 'wrong' }), refused(401, /Wrong username/));
    await assert.rejects(panel('POST', '/api/login', { username: 'other', password: 'Aa@123456' }), refused(401, /Wrong username/));
    assert.deepEqual(await panel('POST', '/api/login', { username: 'admin', password: 'Aa@123456', stay: false }), { ok: true, github: false });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [1, 0]);
    assert.deepEqual(await panel('GET', '/api/session'), { signedIn: true, needsSetup: false, github: false });

    const loaded = await panel('GET', '/api/content');
    assert.deepEqual(loaded.content, sample);
    assert.equal(loaded.local, false);
    assert.deepEqual(calls, ['/content.json']);

    loaded.content.profile.role = 'Edited locally';
    const saved = await panel('PUT', '/api/content', { content: loaded.content, tag: loaded.tag });
    assert.equal(saved.local, true);
    assert.equal(saved.tag, 'local');
    assert.ok(localStorage.getItem('demo-base'));
    assert.equal((await panel('GET', '/api/content')).content.profile.role, 'Edited locally');

    // A newer deployed version expires stale browser-mode edits automatically.
    published = text({ ...sample, profile: { ...sample.profile, role: 'Freshly deployed' } });
    const afterDeploy = await panel('GET', '/api/content');
    assert.equal(afterDeploy.local, false);
    assert.equal(afterDeploy.content.profile.role, 'Freshly deployed');
    assert.equal(localStorage.getItem('demo-content'), null);
    assert.equal(localStorage.getItem('demo-base'), null);

    const kept = await panel('POST', '/api/looks', { look: { ...DEFAULT_LOOK, bulge: 4 } });
    assert.equal(kept.kept.length, 1);
    assert.equal((await panel('DELETE', '/api/looks?name=Mine%201')).kept.length, 0);

    await panel('DELETE', '/api/local', {});
    assert.equal((await panel('GET', '/api/content')).local, false);

    await panel('POST', '/api/login', { username: 'admin', password: 'Aa@123456', stay: true });
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 1]);
    await panel('POST', '/api/logout', {});
    assert.deepEqual([sessionStorage.all.size, localStorage.all.size], [0, 0]);
  });

  test('only a token that may write connects GitHub, and disconnecting returns to browser mode', async () => {
    const fresh = repository(REPO, 'main');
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
    assert.deepEqual(await api('GET', '/api/content'), saved);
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
    await assert.rejects(repository(REPO, 'main')('GET', '/api/content'), refused(401, /does not accept/));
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
