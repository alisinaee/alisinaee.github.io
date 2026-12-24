// The numbers that the site brings along for the page Visitors of the panel.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { RANGES } from '../src/shared/counter.js';
import { numbersOf } from './numbers.js';
import { sample } from './sample.js';

const now = new Date('2026-12-24T10:00Z');
const content = { ...sample, site: { ...sample.site, counter: 'my-name' }, contact: { ...sample.contact, links: [{ label: 'GitHub', url: 'https://github.com/sam' }] } };

/** A counter that knows on which days people came, like { visit: { '2026-12-24': 3 } }. With `says: 403` it tells nothing. */
const stage = (hits, { says = 200, old = null } = {}) => {
  const asked = [];
  const get = async (url) => {
    const u = new URL(url);
    if (u.pathname === '/numbers.json') return old ? Response.json(old) : new Response('Not found', { status: 404 });
    assert.equal(u.host, 'my-name.goatcounter.com');
    const path = decodeURIComponent(u.pathname.slice('/counter/'.length)).replace(/\.json$/, '');
    const from = u.searchParams.get('start') ?? '';
    asked.push(`${path} ${from}`.trim());
    if (says !== 200) return new Response('<p>Need to enable the setting</p>', { status: says });
    const count = Object.entries(hits[path] ?? {}).reduce((n, [day, m]) => (day >= from ? n + m : n), 0);
    return Response.json({ count: count.toLocaleString('en').replace(',', '\u202f') }, { status: hits[path] ? 200 : 404 });
  };
  return { asked, read: (o = {}) => numbersOf(content, { now, get, before: 'https://sam.github.io/numbers.json', ...o }) };
};

describe('the visitors that the site brings along', () => {
  test('people for every day, pages and clicks, and the days before', async () => {
    const s = stage({
      visit: { '2026-12-24': 3, '2026-12-22': 1200, '2026-12-18': 4, '2026-12-17': 5, '2026-12-11': 6, '2026-12-10': 100 },
      pdf: { '2026-12-22': 2, '2026-12-12': 1 },
      'stay/30s': { '2026-12-24': 1 },
      '/': { '2026-12-24': 3, '2026-12-10': 50 },
      '/about': { '2026-12-22': 7 },
      'link/github.com/sam': { '2026-12-24': 1 },
    });
    const all = await s.read();
    assert.equal(all.at, now.getTime());
    assert.deepEqual(Object.keys(all.reports).map(Number), RANGES);
    const week = all.reports[7];
    assert.equal(week.open, true);
    assert.deepEqual(week.days.map((d) => [d.day.slice(8), d.visitors]), [['18', 4], ['19', 0], ['20', 0], ['21', 0], ['22', 1200], ['23', 0], ['24', 3]]);
    assert.deepEqual(week.now, { visitors: 1207, pages: 10, links: 0, pdf: 2, stayed: 1 });
    assert.deepEqual(week.before, { visitors: 11, pages: 0, links: 0, pdf: 1, stayed: 0 });
    assert.deepEqual(week.pages.map((l) => [l.key, l.count]), [['/about', 7], ['/', 3]]);
    assert.deepEqual(week.clicks.map((l) => [l.key, l.count]), [['pdf', 2], ['link/github.com/sam', 1]]);
    const month = all.reports[30];
    assert.equal(month.days.length, 30);
    assert.deepEqual(month.now, { visitors: 1318, pages: 60, links: 0, pdf: 3, stayed: 1 });
    assert.equal(month.before.visitors, 0);
  });

  test('a young counter is asked every question only once, and not about all days', async () => {
    const s = stage({ visit: { '2026-12-24': 2, '2026-12-23': 1 }, '/': { '2026-12-24': 2 } });
    const all = await s.read();
    assert.deepEqual(RANGES.map((n) => [all.reports[n].days.length, all.reports[n].now.visitors, all.reports[n].pages.length]), RANGES.map((n) => [n, 3, 1]));
    assert.equal(new Set(s.asked).size, s.asked.length);
    assert.ok(s.asked.length < 45, `${s.asked.length} questions`);
  });

  test('nobody was there yet', async () => {
    const s = stage({});
    const { reports } = await s.read();
    assert.deepEqual([reports[7].now.visitors, reports[7].now.pages, reports[90].days.length], [0, 0, 90]);
    assert.deepEqual(s.asked, ['visit']);
  });

  test('when the counter does not tell, the numbers from before stay', async () => {
    const old = { at: 1, reports: {} };
    assert.deepEqual(await stage({}, { says: 403, old }).read(), old);
    assert.deepEqual(await stage({}, { says: 500, old }).read(), old);
    assert.equal(await stage({}, { says: 403 }).read(), null);
    assert.equal(await stage({}, { says: 403, old }).read({ before: '' }), null);
  });

  test('a site without a counter asks nobody', async () => {
    const s = stage({});
    assert.equal(await numbersOf(sample, { now, get: () => assert.fail('asked') }), null);
    assert.deepEqual(s.asked, []);
  });
});
