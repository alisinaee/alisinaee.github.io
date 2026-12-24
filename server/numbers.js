// How many people came, for the page Visitors of the admin panel. Many browsers block every question
// to a counter, so the panel does not ask there itself: the site brings these numbers along.
import { counterAt, RANGES, shortUrl } from '../src/shared/counter.js';
import { pathsOf } from '../src/shared/head.js';

/** @typedef {import('../src/admin/stats.ts').Numbers} Numbers */
/** @typedef {import('../src/admin/stats.ts').Report} Report */
/** @typedef {import('../src/admin/stats.ts').Line} Line */

const DAY = 86_400_000;
/** A few questions at a time are enough for a small server. */
const FEW = 8;

/**
 * GoatCounter tells everybody how many people opened a page, when the owner allows it there (“Allow
 * adding visitor counts on your website”). It needs no token, but a number can be some hours old,
 * and nothing says where people came from.
 * @param {string} name @param {any} content @param {Date} now @param {typeof fetch} get
 * @returns {Promise<Numbers>}
 */
async function ask(name, content, now, get) {
  /** @type {Map<string, Promise<number>>} */
  const asked = new Map();
  /** How many people since a day began, or since always. @param {string} path @returns {Promise<number>} */
  const count = (path, from = '') => {
    const what = `${encodeURIComponent(path)}.json${from && `?start=${from}`}`;
    const answer = async () => Number((await (await get(`${counterAt(name)}/counter/${what}`, { signal: AbortSignal.timeout(20_000) })).json()).count.replace(/\D/g, ''));
    const known = asked.get(what) ?? answer();
    asked.set(what, known);
    return known;
  };
  /** Here the days are the ones of UTC. @param {number} back */
  const day = (back) => new Date(now.getTime() - back * DAY).toISOString().slice(0, 10);

  const ever = await count('visit');
  /** Everybody since today, since yesterday and so on, until nobody is missing. @type {number[]} */
  const since = [];
  while (since.length < Math.max(...RANGES) && (since.at(-1) ?? 0) < ever) {
    const days = Array.from({ length: FEW }, (_, i) => day(since.length + i));
    since.push(...(await Promise.all(days.map((from) => count('visit', from)))));
  }
  const until = (/** @type {number} */ back) => (back < 0 ? 0 : (since[Math.min(back, since.length - 1)] ?? 0));
  /** After so many days nobody is missing, so nothing older has to be asked. */
  const reach = since.findIndex((n) => n >= ever) + 1 || Infinity;

  const links = (content.contact?.links ?? []).map((/** @type {{ url: string }} */ l) => `link/${shortUrl(l.url)}`);
  const pages = [...pathsOf(content), '/simple'];
  const clicks = [...new Set(['pdf', 'email', 'phone', ...links])];

  /** @param {number} days @returns {Promise<Report>} */
  const report = async (days) => {
    const visitors = until(days - 1);
    const first = day(Math.min(days, reach) - 1);
    /** The days before are only asked for when somebody was there. */
    const older = visitors < ever ? day(2 * days - 1) : '';
    const both = async (/** @type {string} */ path, /** @type {number} */ here) => [here, older ? Math.max(0, (await count(path, older)) - here) : 0];
    const lines = async (/** @type {string[]} */ paths) => {
      /** @type {Line[]} */
      const found = [];
      for (let i = 0; visitors && i < paths.length; i += FEW) found.push(...(await Promise.all(paths.slice(i, i + FEW).map(async (path) => ({ key: path, title: path, count: await count(path, first) })))));
      return found.filter((l) => l.count).sort((a, b) => b.count - a.count);
    };
    const came = await both('visit', visitors);
    const pdf = await both('pdf', visitors && (await count('pdf', first)));
    const stayed = await both('stay/30s', visitors && (await count('stay/30s', first)));
    const opened = await lines(pages);
    const sum = (/** @type {number} */ i) => ({ visitors: came[i], pages: i ? 0 : opened.reduce((n, l) => n + l.count, 0), links: 0, pdf: pdf[i], stayed: stayed[i] });
    return {
      open: true,
      start: Date.parse(day(days - 1)),
      days: Array.from({ length: days }, (_, i) => days - 1 - i).map((back) => ({ day: day(back), visitors: Math.max(0, until(back) - until(back - 1)), pages: 0 })),
      now: sum(0),
      before: sum(1),
      pages: opened,
      clicks: await lines(clicks),
      from: [],
      countries: [],
      devices: [],
      systems: [],
    };
  };
  /** @type {Numbers} */
  const all = { at: now.getTime(), reports: {} };
  for (const days of RANGES) all.reports[days] = await report(days);
  return all;
}

/**
 * The numbers of now. When the counter does not answer, the ones from `before` stay, which is the
 * address where the site has them already.
 * @param {any} content @param {{ before?: string, now?: Date, get?: typeof fetch }} [o]
 * @returns {Promise<Numbers | null>}
 */
export async function numbersOf(content, { before = '', now = new Date(), get = fetch } = {}) {
  const name = content.site?.counter;
  if (!name) return null;
  try {
    return await ask(name, content, now, get);
  } catch {
    const old = before ? await get(before, { signal: AbortSignal.timeout(20_000) }).catch(() => null) : null;
    return old?.ok ? old.json().catch(() => null) : null;
  }
}
