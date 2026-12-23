import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { factLink, linksOf, mapLink, storeLink } from '../src/shared/links.js';
import { renderPaper } from '../src/shared/paper.js';
import { linker, projectLink, renderApp, rowInstalls, SECTIONS, slugs, workItems } from '../src/shared/render.js';
import { sample } from './sample.js';

const app = (name, stack, markets = [], more = {}) => ({ ...sample.experience[0], name, stack, markets, ...more });
/** A résumé in which things belong together. */
const c = {
  ...sample,
  profile: { ...sample.profile, role2: 'AI engineer', skills: ['Flutter', 'Agents'] },
  about: {
    ...sample.about,
    summary: 'I built Bank SDUI after Bank, and I like Bank. Find me on GitHub.',
    facts: [{ label: 'Location', value: 'Oslo, Norway, working remotely' }, { label: 'Experience', value: '9 years' }, { label: 'Languages', value: 'English' }],
    services: [{ title: 'Agents for your team', text: 'MCP servers and prompts.' }, { title: 'Something else', text: 'Ask me.' }],
  },
  skills: [
    { name: 'Mobile', note: '', items: ['Flutter', 'Flutter Web', 'Bluetooth Low Energy', 'Push'] },
    { name: 'AI engineer', note: '', items: ['Agents', 'MCP servers'] },
    { name: 'State', note: '', items: ['BLoC and Cubit', 'Riverpod', 'Unused'] },
    { name: 'Flutter packages', note: '', items: ['Logs (my own)', 'go_router', 'Dio'] },
  ],
  experience: [
    app('Bank SDUI', ['Flutter', 'BLoC'], [], { summary: 'Newer than Bank.' }),
    app('Bank', ['Flutter', 'Riverpod with hooks', 'BLE'], [{ store: 'Google Play', downloads: '1M+', url: 'https://play.google.com/store/apps/details?id=a' }, { store: 'Myket', downloads: '10K+', url: '' }]),
    app('School', ['Flutter Web'], [{ store: 'Google Play', downloads: '5K+', url: '' }]),
  ],
  projects: [{ ...sample.projects[0], name: 'Logs', repo: 'sam/logs', url: 'https://pub.dev/packages/logs', stars: 3, stack: ['Dart', 'MCP'], points: ['Used in Bank.'] }],
};
const links = linksOf(c);
const group = (name) => c.skills.find((g) => g.name === name);

describe('what belongs together', () => {
  test('a name leads to its entry, and a skill to its group', () => {
    assert.equal(links.entry('Bank'), '/experience/bank');
    assert.equal(links.entry('Logs (my own)'), '/experience/logs');
    assert.equal(links.entry('Nobody'), '');
    assert.equal(links.group('Flutter'), '/skills/mobile');
    assert.equal(links.group('BLoC'), '/skills/state');
    assert.equal(links.group('MCP'), '/skills/ai-engineer');
    assert.equal(links.group('BLE'), '/skills/mobile');
    assert.equal(links.group('Cobol'), '');
  });

  test('a skill knows where it was used, and does not take a longer name for its own', () => {
    assert.deepEqual(links.usedIn('Flutter'), ['bank-sdui', 'bank']);
    assert.deepEqual(links.usedIn('Flutter Web'), ['school']);
    assert.deepEqual(links.usedIn('BLoC and Cubit'), ['bank-sdui']);
    assert.deepEqual(links.usedIn('Riverpod'), ['bank']);
    assert.deepEqual(links.usedIn('Unused'), []);
    assert.deepEqual(links.usersOf(group('Mobile')).map((u) => [u.key, u.words]), [['bank-sdui', ['Flutter']], ['bank', ['Flutter', 'BLE']], ['school', ['Flutter Web']]]);
  });

  test('a skill leads to its own entry, to its package, or to the work it was used in', () => {
    assert.deepEqual(links.skill(group('Flutter packages'), 'Logs (my own)'), { url: '/experience/logs', count: 0 });
    assert.deepEqual(links.skill(group('Flutter packages'), 'go_router'), { url: 'https://pub.dev/packages/go_router', count: 0 });
    assert.deepEqual(links.skill(group('Flutter packages'), 'Dio'), { url: 'https://pub.dev/packages/dio', count: 0 });
    assert.deepEqual(links.skill(group('Mobile'), 'Flutter'), { url: '/experience?with=flutter', count: 2 });
    assert.deepEqual(links.skill(group('State'), 'Unused'), { url: '', count: 0 });
  });

  test('a point about the owner leads to the first work it names, to the contact, or to the skills it is about', () => {
    assert.equal(links.about('Banking, I built Bank SDUI after Bank.'), '/experience/bank-sdui');
    assert.equal(links.about('Banking, first Bank and then Bank SDUI.'), '/experience/bank');
    assert.equal(links.about('Banks, bankers and Banking.'), '');
    assert.equal(links.about('Freelance work, open to projects.'), '/contact');
    assert.equal(links.about('Agents plan, a human decides'), '/skills/ai-engineer');
  });

  test('an address can ask for a part of Work, and nonsense asks for nothing', () => {
    assert.deepEqual(links.only('?store=google-play'), { kind: 'store', key: 'google-play', name: 'Google Play', entries: ['bank', 'school'] });
    assert.deepEqual(links.only('with=bluetooth-low-energy&preview'), { kind: 'with', key: 'bluetooth-low-energy', name: 'Bluetooth Low Energy', entries: ['bank'] });
    for (const nothing of ['', '?preview', '?store=nowhere', '?with=unused', '?with=%00', '?store=']) assert.equal(links.only(nothing), null, nothing);
  });

  test('an app without a page in a store leads to the others there', () => {
    const [, bank, school] = c.experience;
    assert.equal(links.market(bank.markets[0]), bank.markets[0].url);
    assert.equal(links.market(school.markets[0]), '/experience?store=google-play');
    assert.equal(links.market(bank.markets[1]), '', 'it is the only one');
    assert.equal(storeLink('Café Bazaar'), '/experience?store=cafe-bazaar');
  });

  test('a place is on the map, unless it is everywhere', () => {
    assert.match(mapLink('Location', 'Oslo, Norway, working remotely'), /query=Oslo%2C%20Norway$/);
    assert.equal(mapLink('Location', 'Remote'), '');
    assert.equal(mapLink('Languages', 'English'), '');
    assert.equal(factLink('Experience', '9 years'), '/experience');
  });

  test('names in a text are linked once, the longest first, and never to where they are', () => {
    assert.equal(linker(links.names)('Bank SDUI after Bank, <b> and Bank.'), '<a href="/experience/bank-sdui/">Bank SDUI</a> after <a href="/experience/bank/">Bank</a>, &lt;b&gt; and Bank.');
    assert.equal(linker(links.names, '/experience/bank')('Bank and Banker'), 'Bank and Banker');
  });

  test('among the apps of one store, each says what it has there', () => {
    const plain = (html) => html.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '');
    assert.equal(plain(rowInstalls(c.experience[1])), 'Installs: 1M+');
    assert.equal(plain(rowInstalls(c.experience[1], 'myket')), 'On Myket: 10K+');
    assert.equal(rowInstalls(c.experience[0]), '');
  });

  test('a link says where it goes', () => {
    assert.deepEqual(['https://github.com/a/b', 'https://pub.dev/packages/a', 'https://a.example'].map(projectLink), ['View on GitHub', 'View on pub.dev', 'Open project']);
  });
});

describe('links in the pages', () => {
  const hrefs = (html) => [...html.matchAll(/<a\b[^>]*? href="([^"]*)"([^>]*)>/g)].map((m) => [m[1].replaceAll('&amp;', '&'), m[0]]);
  const nested = (html) => /<a\b(?:(?!<\/a>)[\s\S])*<(?:a|button)\b/.test(html);
  const app1 = renderApp(c, '/');

  test('every one leads to a part that is there, and other sites open in a tab of their own', () => {
    const places = ['/', '/simple/', '/Sam-Sample-Resume.pdf', '/media/sam.pdf', ...SECTIONS.map((id) => `/${id}/`), ...slugs(workItems(c)).map((key) => `/experience/${key}/`), ...slugs(c.skills).map((key) => `/skills/${key}/`)];
    for (const [href, tag] of hrefs(app1)) {
      if (href.startsWith('/')) assert.ok(places.includes(href) || links.only(href.split('?')[1] ?? ''), href);
      else if (/^https?:/.test(href)) assert.match(tag, /target="_blank" rel="noopener"/, href);
      else assert.match(href, /^(mailto|tel):/, href);
    }
    assert.ok(!nested(app1), 'no link inside another');
  });

  test('numbers, facts, skills and names lead to what they are about', () => {
    const all = hrefs(app1).map(([href]) => href);
    for (const href of ['/experience/?store=google-play', '/experience/bank-sdui/', '/skills/ai-engineer/', '/experience/?with=riverpod', 'https://pub.dev/packages/go_router', 'https://github.com/sam', '/contact/']) assert.ok(all.includes(href), href);
  });

  test('on the simple page they lead along the page, and on paper there are only addresses', () => {
    const page = renderPaper(c);
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    const inside = hrefs(page).filter(([href]) => href.startsWith('#')).map(([href]) => href.slice(1));
    assert.ok(inside.includes('bank') && inside.includes('logs') && inside.includes('experience'));
    for (const id of inside) assert.ok(ids.includes(id), id);
    assert.deepEqual(hrefs(page).filter(([href]) => /^\/(?!$|.*\.pdf$)/.test(href)), []);
    assert.ok(!nested(page));
    for (const [href] of hrefs(renderPaper(c, { paper: true }))) assert.match(href, /^(https?|mailto|tel):/);
  });
});
