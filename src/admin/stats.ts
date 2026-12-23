import { counterAt } from '../shared/counter.js';
import { ApiError } from './api.ts';

// Reads from GoatCounter what the site counted, see shared/count.ts. One person counts once for
// every page and for everything that happens, so all numbers here are people.

export interface Line {
  /** What it is called there: the address of a page, "link/…", or the name of a country. */
  key: string;
  title: string;
  count: number;
}
export interface Day {
  day: string;
  visitors: number;
  pages: number;
}
export interface Sum {
  visitors: number;
  pages: number;
  links: number;
  pdf: number;
  stayed: number;
}
export interface Report {
  days: Day[];
  now: Sum;
  before: Sum;
  pages: Line[];
  clicks: Line[];
  from: Line[];
  countries: Line[];
  devices: Line[];
  systems: Line[];
}

interface Hit {
  path: string;
  path_id: number;
  title: string;
  event: boolean;
  stats: { day: string; daily: number }[];
}
interface Stat {
  id?: string;
  name: string;
  count: number;
}

const DAY = 86_400_000;
/** GoatCounter answers four questions in a second, so all of them wait in one line. */
const PAUSE = 270;
let next = 0;
const hour = (time: number) => `${new Date(time).toISOString().slice(0, 13)}:00:00Z`;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
const isClick = (h: Hit) => h.event && /^(?:link\/|email$|phone$)/.test(h.path);
const DEVICES: Record<string, string> = { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer', desktophd: 'Computer' };

const WHY: Record<number, string> = {
  401: 'GoatCounter does not know this token. Check that you copied all of it, and that the name is right.',
  403: 'This token may not read your numbers. Make a new one and tick “Read statistics”.',
  404: 'GoatCounter does not know this name. Check how it is written.',
};

/** The people in the last `days` days, and what they did. With `stop` it asks no more. `now` and `get` are for the tests. */
export async function readReport(name: string, token: string, days: number, { stop, now = new Date(), get = fetch }: { stop?: AbortSignal; now?: Date; get?: typeof fetch } = {}): Promise<Report> {
  const ask = async <T>(what: string, about: Record<string, string>, tries = 4): Promise<T> => {
    while (next > Date.now()) {
      await new Promise((ok) => setTimeout(ok, next - Date.now()));
      stop?.throwIfAborted();
    }
    next = Date.now() + PAUSE;
    const res = await get(`${counterAt(name)}/api/v0/stats/${what}?${new URLSearchParams(about)}`, {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new ApiError('GoatCounter did not answer. Check the name and your connection. An ad blocker can be the reason too: switch it off for this page.', 0);
    });
    if (res.status === 429 && tries) {
      next = Date.now() + 1000;
      return ask(what, about, tries - 1);
    }
    if (!res.ok) throw new ApiError(WHY[res.status] ?? `GoatCounter could not answer now (${res.status}). Try again in a minute.`, res.status);
    return res.json();
  };

  /** Everything that was counted between two moments, by day. */
  const hits = async (start: number, end: number) => {
    const found: Hit[] = [];
    for (let more = true, round = 0; more && round < 5; round++) {
      const known = found.map((h) => h.path_id).join(',');
      const out = await ask<{ hits: Hit[] | null; more: boolean }>('hits', { start: hour(start), end: hour(end), limit: '100', ...(known && { exclude_paths: known }) });
      found.push(...(out.hits ?? []));
      more = out.more;
    }
    return found;
  };
  /** The days that are shown. The answer can start with a part of the day before. */
  const last = (h: Hit) => h.stats.slice(-days);
  const count = (h: Hit) => sum(last(h).map((d) => d.daily));
  const total = (list: Hit[]): Sum => {
    const of = (is: (h: Hit) => boolean) => sum(list.filter(is).map(count));
    const event = (path: string) => of((h) => h.event && h.path === path);
    return { visitors: event('visit'), pages: of((h) => !h.event), links: of(isClick), pdf: event('pdf'), stayed: event('stay/30s') };
  };

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
  /** Every visitor came once, so this one event says who all of them are. */
  const people = { start: hour(start), end: hour(now.getTime()), limit: '50', path_by_name: 'true', include_paths: 'visit' };
  const list = (what: string) => ask<{ stats: Stat[] | null }>(what, people).then((out) => out.stats ?? []);
  const [seen, from, countries, sizes, systems, older] = await Promise.all([hits(start, now.getTime()), list('toprefs'), list('locations'), list('sizes'), list('systems'), hits(start - days * DAY, start - 1)]);

  const lines = (stats: Stat[], nameOf = (s: Stat) => s.name) => {
    const all = new Map<string, number>();
    for (const s of stats) if (s.count) all.set(nameOf(s), (all.get(nameOf(s)) ?? 0) + s.count);
    return [...all].map(([key, n]): Line => ({ key, title: key, count: n })).sort((a, b) => b.count - a.count);
  };
  const top = (is: (h: Hit) => boolean) =>
    seen
      .filter(is)
      .map((h): Line => ({ key: h.path, title: h.title, count: count(h) }))
      .filter((l) => l.count)
      .sort((a, b) => b.count - a.count);
  const names = seen[0] ? last(seen[0]).map((d) => d.day) : Array.from({ length: days }, (_, i) => new Date(now.getTime() - (days - 1 - i) * DAY).toLocaleDateString('sv'));
  const each = (is: (h: Hit) => boolean) => names.map((_, i) => sum(seen.filter(is).map((h) => last(h)[i]?.daily ?? 0)));
  const [visitors, pages] = [each((h) => h.event && h.path === 'visit'), each((h) => !h.event)];

  return {
    days: names.map((day, i) => ({ day, visitors: visitors[i], pages: pages[i] })),
    now: total(seen),
    before: total(older),
    pages: top((h) => !h.event),
    clicks: top((h) => isClick(h) || (h.event && h.path === 'pdf')),
    from: lines(from),
    countries: lines(countries),
    devices: lines(sizes, (s) => DEVICES[s.id ?? ''] ?? ''),
    systems: lines(systems),
  };
}
