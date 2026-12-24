// The visitor numbers: who the site may talk to, and how the panel reads what was counted.
import assert from 'node:assert/strict';
import { after, before, describe, mock, test } from 'node:test';
import { setImmediate as breath } from 'node:timers/promises';
import { hourReader, readCounts, readReport } from '../src/admin/stats.ts';
import { counterAt, shortUrl } from '../src/shared/counter.js';
import { carry } from '../src/shared/edits.js';
import { renderHead } from '../src/shared/head.js';
import { cleanContent, ContentError } from '../src/shared/schema.js';
import { fillPage, fillPaper, policy } from './page.js';
import { sample } from './sample.js';

const withSite = (site) => cleanContent({ ...structuredClone(sample), site: { ...sample.site, ...site } });
const CODE = 'rXOxyZounnZasA8Z7oaD3c14JdjS9aKSWvsR1EbUSIQ';

describe('the name of the counter and the code from Google', () => {
  test('every way to paste them gives the part that is needed', () => {
    for (const typed of ['my-name', ' my-name ', 'my-name.goatcounter.com', 'https://my-name.goatcounter.com', 'https://my-name.goatcounter.com/user/api']) assert.equal(withSite({ counter: typed }).site.counter, 'my-name', typed);
    for (const typed of [CODE, `<meta name="google-site-verification" content="${CODE}" />`, `<meta name='google-site-verification' content='${CODE}'>`, `<meta content="${CODE}" name="google-site-verification">`]) assert.equal(withSite({ google: typed }).site.google, CODE, typed);
    for (const typed of ['G-ABC12345', ' g-abc12345 ']) assert.equal(withSite({ ga: typed }).site.ga.toUpperCase(), 'G-ABC12345', typed);
    assert.deepEqual([withSite({ counter: '', google: '', ga: '' }).site.counter, withSite({}).site.google, withSite({}).site.ga], ['', '', '']);
  });

  test('anything else is refused, because it goes into the rules of the pages', () => {
    for (const counter of ['two words', "x; script-src *", 'evil.com/', 'https://evil.com', 'my-name.goatcounter.com.evil.com', '*', 'a.b', '-x', 'x"y']) assert.throws(() => withSite({ counter }), (e) => e instanceof ContentError && e.path === 'site.counter', counter);
    for (const google of ['short', `${CODE}"><script>`, `<script>${CODE}</script>`, 'two words of text here and more']) assert.throws(() => withSite({ google }), (e) => e instanceof ContentError && e.path === 'site.google', google);
    for (const ga of ['UA-12345-1', 'G-1', 'G-ABC;script-src *', 'https://evil.com']) assert.throws(() => withSite({ ga }), (e) => e instanceof ContentError && e.path === 'site.ga', ga);
  });

  test('edits from a panel that did not know them keep the ones online', () => {
    const older = structuredClone(sample);
    for (const key of ['counter', 'google', 'ga']) delete older.site[key];
    const mine = structuredClone(older);
    mine.profile.role = 'Mine';
    const online = withSite({ counter: 'my-name', google: CODE, ga: 'G-ABC12345' });
    const out = cleanContent(carry(older, mine, online));
    assert.deepEqual([out.profile.role, out.site.counter, out.site.google, out.site.ga], ['Mine', 'my-name', CODE, 'G-ABC12345']);
  });
});

describe('what the pages may talk to', () => {
  const page = '<!--head--><!--app--><!--content-->';

  test('only the counter with the name that the owner chose, and nothing without a name', () => {
    const rules = (content) => [fillPage(page, content, 'https://sam.example'), fillPaper(page, 'simple', content, 'https://sam.example')].map(policy);
    for (const r of rules(withSite({ counter: 'my-name' }))) assert.match(r, /connect-src 'self' https:\/\/my-name\.goatcounter\.com;/);
    for (const r of rules(withSite({ counter: 'my-name', ga: 'G-ABC12345' }))) {
      assert.match(r, /script-src 'self' https:\/\/www\.googletagmanager\.com;/);
      assert.match(r, /img-src 'self' blob: data: https:\/\/\*\.google-analytics\.com https:\/\/\*\.googletagmanager\.com;/);
      assert.match(r, /connect-src 'self' https:\/\/my-name\.goatcounter\.com https:\/\/\*\.google-analytics\.com https:\/\/\*\.analytics\.google\.com https:\/\/\*\.googletagmanager\.com;/);
      assert.doesNotMatch(r, /unsafe/);
    }
    for (const r of rules(sample)) assert.match(r, /connect-src 'self';/);
  });

  test('the line for Google is on the start page, where Google looks for it', () => {
    const content = withSite({ google: CODE });
    const line = `<meta name="google-site-verification" content="${CODE}">`;
    assert.ok(renderHead(content, 'https://sam.example', { path: '/' }).includes(line));
    assert.ok(!renderHead(content, 'https://sam.example', { path: '/about' }).includes('google-site'));
    assert.ok(!renderHead(sample, 'https://sam.example', { path: '/' }).includes('google-site'));
  });

  test('a link has one name, however it is written', () => {
    for (const url of ['https://www.linkedin.com/in/sam/', 'https://linkedin.com/in/sam', 'http://linkedin.com/in/sam/']) assert.equal(shortUrl(url), 'linkedin.com/in/sam');
    assert.equal(shortUrl('https://play.google.com/store/apps/details?id=one'), 'play.google.com/store/apps/details?id=one');
  });
});

describe('the numbers in the panel', () => {
  // The pauses between the questions are real ones, so here the clock runs fast.
  before(() => mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() }));
  after(() => mock.timers.reset());
  const soon = async (reading) => {
    let done = false;
    const end = () => void (done = true);
    reading.then(end, end);
    while (!done) {
      await breath();
      mock.timers.tick(10);
    }
    return reading;
  };

  const now = new Date(2026, 11, 23, 15, 30);
  const dayOf = (back) => new Date(2026, 11, 23 - back, 12).toLocaleDateString('sv');
  /** A counter that answers with one more day at the start, like the real one does for some time zones. */
  const stage = ({ status = 200, busy = 0, hits = {}, lists = {}, pages = 1 } = {}) => {
    const asked = [];
    const get = async (url, o) => {
      const u = new URL(url);
      const q = Object.fromEntries(u.searchParams);
      asked.push({ at: Date.now(), host: u.host, what: u.pathname.split('/').pop(), q, key: o.headers.Authorization });
      if (busy-- > 0) return new Response('{}', { status: 429 });
      if (status !== 200) return new Response('{}', { status });
      const what = u.pathname.split('/').pop();
      if (what !== 'hits') return Response.json({ stats: lists[what] ?? null, more: false });
      const old = Date.parse(q.end) < now.getTime() - 6 * 86_400_000;
      const round = q.exclude_paths ? 1 : 0;
      const days = Array.from({ length: 8 }, (_, i) => dayOf((old ? 7 : 0) + 7 - i));
      const all = Object.entries(hits).map(([path, [event, is, was]], i) => ({ path, path_id: i + 1, title: `Title ${path}`, event, count: 999, stats: days.map((day, d) => ({ day, daily: (old ? was : is)[d] ?? 0 })) }));
      return Response.json({ hits: pages === 1 ? all : all.slice(round * 2, round * 2 + 2), total: 1, more: pages > 1 && !round });
    };
    return { asked, read: (o = {}) => soon(readReport('my-name', 'secret', 7, { now, get, ...o })) };
  };
  const HITS = {
    visit: [true, [50, 1, 2, 3, 4, 5, 6, 7], [50, 1, 1, 1, 1, 1, 1, 1]],
    '/': [false, [9, 0, 0, 0, 0, 0, 0, 5], [0, 2]],
    '/about': [false, [0, 0, 0, 0, 0, 0, 0, 6], []],
    'link/github.com/sam': [true, [0, 0, 0, 0, 0, 0, 3, 1], [0, 4]],
    email: [true, [0, 0, 0, 0, 0, 0, 0, 2], []],
    pdf: [true, [0, 0, 0, 0, 0, 0, 0, 3], [0, 1]],
    menu: [true, [0, 9], []],
    'stay/30s': [true, [0, 0, 0, 0, 0, 0, 7, 7], [0, 1]],
  };

  test('people, pages, links and time add up, for these days and the ones before', async () => {
    const s = stage({ hits: HITS });
    const r = await s.read();
    assert.deepEqual(r.now, { visitors: 28, pages: 11, links: 6, pdf: 3, stayed: 14 });
    assert.deepEqual(r.before, { visitors: 7, pages: 2, links: 4, pdf: 1, stayed: 1 });
    assert.deepEqual(r.days.map((d) => d.day), [6, 5, 4, 3, 2, 1, 0].map(dayOf));
    assert.deepEqual(r.days.map((d) => d.visitors), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(r.days.at(-1).pages, 11);
    assert.deepEqual(r.pages.map((l) => [l.key, l.count]), [['/about', 6], ['/', 5]]);
    assert.deepEqual(r.clicks.map((l) => [l.key, l.count]), [['link/github.com/sam', 4], ['pdf', 3], ['email', 2]]);
    assert.ok(s.asked.every((a) => a.host === 'my-name.goatcounter.com' && a.key === 'Bearer secret'));
  });

  test('where people come from and what they use is asked about visitors only', async () => {
    const s = stage({ hits: HITS, lists: { sizes: [['phone', 5], ['tablet', 0], ['desktop', 2], ['desktophd', 4], ['unknown', 1]].map(([id, count]) => ({ id, name: '', count })), toprefs: [{ name: '', count: 3 }, { name: 'Google', count: 4 }] } });
    const r = await s.read();
    assert.deepEqual(r.devices.map((l) => [l.key, l.count]), [['Computer', 6], ['Phone', 5], ['', 1]]);
    assert.deepEqual(r.from.map((l) => l.key), ['Google', '']);
    assert.deepEqual(r.countries, []);
    for (const a of s.asked) if (a.what !== 'hits') assert.deepEqual([a.q.include_paths, a.q.path_by_name], ['visit', 'true'], a.what);
  });

  test('many pages come in parts, and a site without visitors has all of its days', async () => {
    const s = stage({ hits: HITS, pages: 2 });
    await s.read();
    assert.ok(s.asked.some((a) => a.q.exclude_paths === '1,2'));
    const none = await stage().read();
    assert.deepEqual([none.days.length, none.days.at(-1).day, none.now.visitors, none.pages], [7, dayOf(0), 0, []]);
  });

  test('what cannot change since the last answer is not asked again', async () => {
    const s = stage({ hits: HITS });
    const old = await s.read();
    const asked = s.asked.length;
    const again = await s.read({ old });
    assert.deepEqual(again, old);
    assert.equal(s.asked.length - asked, asked - 1);
    // On the next day the days before are other ones.
    const next = s.asked.length;
    await s.read({ old, now: new Date(2026, 11, 24, 1) });
    assert.equal(s.asked.length - next, asked);
  });

  describe('the last 24 hours', () => {
    /** A counter that answers with hours of the owner's time zone, like the real one: it adds the offset to every full hour of UTC and takes the hour of that. */
    const counter = (zone, offset, visits) => {
      const asked = [];
      const get = async (url) => {
        const u = new URL(url);
        asked.push(`${u.pathname}?${u.searchParams.get('start') ?? ''}`);
        if (u.pathname === '/api/v0/me') return Response.json({ user: { settings: { timezone: zone } } });
        const [start, end] = ['start', 'end'].map((k) => Date.parse(u.searchParams.get(k)));
        const slot = (time) => new Date(Math.floor(time / 3_600_000) * 3_600_000 + offset * 60_000).toISOString();
        const days = [...new Set(Array.from({ length: (end - start) / 3_600_000 + 1 }, (_, i) => slot(start + i * 3_600_000).slice(0, 10)))];
        const hits = Object.entries(visits).map(([path, times], i) => {
          const mine = times.map((t) => Date.parse(t)).filter((t) => t >= start && t < end + 3_600_000).map(slot);
          return { path, path_id: i + 1, title: path, event: !path.startsWith('/'), stats: days.map((day) => { const hourly = Array.from({ length: 24 }, (_, h) => mine.filter((m) => m.startsWith(`${day}T${String(h).padStart(2, '0')}`)).length); return { day, hourly, daily: hourly.reduce((a, b) => a + b) }; }) };
        });
        return Response.json({ hits, more: false });
      };
      return { asked, read: hourReader('my-name', 'secret', get) };
    };
    const at = new Date('2026-12-24T06:40:00Z');
    const VISITS = { visit: ['2026-12-24T06:05Z', '2026-12-24T06:31Z', '2026-12-23T20:45Z', '2026-12-22T09:00Z'], '/': ['2026-12-24T06:05Z', '2026-12-23T20:45Z'], '/about': ['2026-12-24T06:32Z'], pdf: ['2026-12-23T20:59Z'], menu: ['2026-12-24T01:10Z'], 'stay/30s': ['2026-12-24T06:33Z'] };

    test('every hour has its right moment, whatever the time zone of the owner is', async () => {
      for (const [zone, offset] of [['IR.Asia/Tehran', 210], ['.UTC', 0], ['US.America/New_York', -300], ['NP.Asia/Kathmandu', 345], ['NZ.Pacific/Auckland', 780]]) {
        const found = await soon(counter(zone, offset, VISITS).read({ now: at }));
        assert.deepEqual(found.map((h) => [new Date(h.at).toISOString(), h.visitors]), [['2026-12-24T06:00:00.000Z', 2], ['2026-12-23T20:00:00.000Z', 1]], zone);
      }
    });

    test('it says what was opened, and leaves out what only measures', async () => {
      const [now, before] = await soon(counter('IR.Asia/Tehran', 210, VISITS).read({ now: at }));
      assert.deepEqual([now.pages.map((l) => l.key), now.clicks], [['/', '/about'], []]);
      assert.deepEqual([before.pages.map((l) => l.key), before.clicks.map((l) => l.key)], [['/'], ['pdf']]);
    });

    test('after the first time it is one question', async () => {
      const c = counter('IR.Asia/Tehran', 210, VISITS);
      for (let i = 0; i < 3; i++) await soon(c.read({ now: at }));
      assert.deepEqual(c.asked.map((a) => a.split('?')[0].split('/').pop()), ['me', 'hits', 'hits', 'hits']);
      assert.equal(c.asked.at(-1).split('?')[1], '2026-12-23T07:00:00Z');
    });

    test('without a time zone it counts in UTC, and nobody is no hour', async () => {
      assert.deepEqual(await soon(counter(undefined, 0, {}).read({ now: at })), []);
      assert.equal((await soon(counter(undefined, 0, VISITS).read({ now: at }))).length, 2);
    });
  });

  test('it never asks faster than GoatCounter allows, and waits when that says so', async () => {
    const s = stage({ hits: HITS, busy: 1 });
    await Promise.all([s.read(), s.read()]);
    const times = s.asked.map((a) => a.at);
    for (let i = 4; i < times.length; i++) assert.ok(times[i] - times[i - 4] >= 1000, `${times[i] - times[i - 4]} ms for five questions`);
  });

  test('it says what is wrong, and stops when nobody waits for the answer', async () => {
    for (const [status, words] of [[401, /does not know this token/], [403, /Read statistics/], [404, /does not know this name/], [500, /\(500\)/]]) await assert.rejects(stage({ status }).read(), (e) => e.status === status && words.test(e.message));
    await assert.rejects(stage().read({ get: async () => { throw new TypeError('Failed to fetch'); } }), (e) => e.status === 0 && /ad blocker/.test(e.message));
    const s = stage({ hits: HITS });
    const stop = new AbortController();
    const reading = s.read({ stop: stop.signal });
    stop.abort();
    await assert.rejects(reading, { name: 'AbortError' });
    assert.ok(s.asked.length <= 1);
  });

  test('the address is always the one of GoatCounter', () => assert.equal(counterAt('my-name'), 'https://my-name.goatcounter.com'));
});

describe('numbers without a token', () => {
  const now = new Date('2026-12-24T10:00Z');
  const PAGES = { pages: ['/', '/about', '/nobody'], clicks: ['pdf', 'link/github.com/sam'] };
  /** A counter that knows on which days people came, like { visit: { '2026-12-24': 3 } }. */
  const stage = (hits, { allowed = true } = {}) => {
    const asked = [];
    const get = async (url) => {
      const u = new URL(url);
      // The real one says no without the header that lets a page read it, and the browser throws.
      if (!allowed) throw new TypeError('Failed to fetch');
      const path = decodeURIComponent(u.pathname.slice('/counter/'.length)).replace(/\.json$/, '');
      const from = u.searchParams.get('start') ?? '';
      asked.push(`${path} ${from}`.trim());
      const count = Object.entries(hits[path] ?? {}).reduce((n, [day, m]) => (day >= from ? n + m : n), 0);
      return Response.json({ count: count.toLocaleString('en').replace(',', '\u202f') }, { status: hits[path] ? 200 : 404 });
    };
    return { asked, read: (days = 7) => readCounts('my-name', days, PAGES, { now, get }) };
  };

  test('people for every day, pages and clicks, and the days before', async () => {
    const s = stage({
      visit: { '2026-12-24': 3, '2026-12-22': 1200, '2026-12-18': 4, '2026-12-17': 5, '2026-12-11': 6, '2026-12-10': 100 },
      pdf: { '2026-12-22': 2, '2026-12-12': 1 },
      'stay/30s': { '2026-12-24': 1 },
      '/': { '2026-12-24': 3, '2026-12-01': 50 },
      '/about': { '2026-12-22': 7 },
    });
    const r = await s.read();
    assert.equal(r.open, true);
    assert.deepEqual(r.days.map((d) => [d.day.slice(8), d.visitors]), [['18', 4], ['19', 0], ['20', 0], ['21', 0], ['22', 1200], ['23', 0], ['24', 3]]);
    assert.deepEqual(r.now, { visitors: 1207, pages: 10, links: 0, pdf: 2, stayed: 1 });
    assert.deepEqual(r.before, { visitors: 11, pages: 0, links: 0, pdf: 1, stayed: 0 });
    assert.deepEqual(r.pages.map((l) => [l.key, l.count]), [['/about', 7], ['/', 3]]);
    assert.deepEqual(r.clicks.map((l) => [l.key, l.count]), [['pdf', 2]]);
  });

  test('a young counter is not asked about all days', async () => {
    const s = stage({ visit: { '2026-12-24': 2, '2026-12-23': 1 }, '/': { '2026-12-24': 2 } });
    const r = await s.read(90);
    assert.equal(r.days.length, 90);
    assert.equal(r.now.visitors, 3);
    assert.deepEqual(r.before.visitors, 0);
    assert.ok(s.asked.length < 20, `${s.asked.length} questions`);
  });

  test('nobody was there yet', async () => {
    const s = stage({});
    const r = await s.read();
    assert.deepEqual([r.now.visitors, r.now.pages, r.days.length], [0, 0, 7]);
    assert.deepEqual(s.asked, ['visit']);
  });

  test('without the permission there is no report', async () => {
    assert.equal(await stage({ visit: { '2026-12-24': 2 } }, { allowed: false }).read(), null);
  });
});
