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
/** What happened in one hour, by the moment it began. */
export interface Hour {
  at: number;
  visitors: number;
  pages: Line[];
  clicks: Line[];
}
export interface Report {
  /** These are the numbers that everybody may read, see readCounts. Some things are not in them. */
  open?: true;
  /** the moment the first day began */
  start: number;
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
  /** `hourly` has the 24 hours of the day in the time zone that the owner chose there. */
  stats: { day: string; daily: number; hourly?: number[] }[];
}
interface Stat {
  id?: string;
  name: string;
  count: number;
}

interface Asking {
  /** With it nothing more is asked. */
  stop?: AbortSignal;
  /** These two are for the tests. */
  now?: Date;
  get?: typeof fetch;
}
type Ask = <T>(what: string, about?: Record<string, string>) => Promise<T>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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

/** The way to ask one counter, never faster than it allows. */
function asking(name: string, token: string, { stop, get = fetch }: Asking): Ask {
  const ask = async <T>(what: string, about: Record<string, string> = {}, tries = 4): Promise<T> => {
    while (next > Date.now()) {
      await new Promise((ok) => setTimeout(ok, next - Date.now()));
      stop?.throwIfAborted();
    }
    next = Date.now() + PAUSE;
    const res = await get(`${counterAt(name)}/api/v0/${what}?${new URLSearchParams(about)}`, {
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
  return ask;
}

/** Everything that was counted between two moments, by day and hour. */
async function hits(ask: Ask, start: number, end: number) {
  const found: Hit[] = [];
  for (let more = true, round = 0; more && round < 5; round++) {
    const known = found.map((h) => h.path_id).join(',');
    const out = await ask<{ hits: Hit[] | null; more: boolean }>('stats/hits', { start: hour(start), end: hour(end), limit: '100', ...(known && { exclude_paths: known }) });
    found.push(...(out.hits ?? []));
    more = out.more;
  }
  return found;
}

const isPage = (h: Hit) => !h.event;
const isAction = (h: Hit) => isClick(h) || (h.event && h.path === 'pdf');
/** The lines with the most people first. */
const ranked = (list: Hit[], is: (h: Hit) => boolean, count: (h: Hit) => number) =>
  list
    .filter(is)
    .map((h): Line => ({ key: h.path, title: h.title, count: count(h) }))
    .filter((l) => l.count)
    .sort((a, b) => b.count - a.count);

/** How many minutes the clocks in a time zone are ahead of UTC. GoatCounter writes the zone like "IR.Asia/Tehran". */
function ahead(zone: string | undefined, now: Date) {
  try {
    const there = now.toLocaleString('sv', { timeZone: zone!.slice(zone!.indexOf('.') + 1) });
    return Math.round((Date.parse(`${there.replace(' ', 'T')}Z`) - now.getTime()) / 60_000);
  } catch {
    return 0;
  }
}

/**
 * Reads the last 24 hours, the newest first, without the ones in which nothing happened. After
 * the first time it is one small question, so it can be asked again and again.
 */
export function hourReader(name: string, token: string, get?: typeof fetch) {
  let offset: number | undefined;
  return async ({ stop, now = new Date() }: Asking = {}): Promise<Hour[]> => {
    const ask = asking(name, token, { stop, get });
    offset ??= ahead((await ask<{ user?: { settings?: { timezone?: string } } }>('me')).user?.settings?.timezone, now);
    const all = await hits(ask, now.getTime() - 23 * HOUR, now.getTime());
    // The rest only measures, like how long somebody stayed.
    const visits = (h: Hit) => h.event && h.path === 'visit';
    const found = all.filter((h) => visits(h) || isPage(h) || isAction(h));
    // It counts by the full hours of UTC. In a zone like Iran they begin at half past, so there "13" is 13:30.
    const at = (day: string, h: number) => Math.ceil((Date.parse(`${day}T00:00Z`) + h * HOUR - offset! * 60_000) / HOUR) * HOUR;
    const times = new Set(found.flatMap((f) => f.stats.flatMap((s) => (s.hourly ?? []).flatMap((n, h) => (n ? [at(s.day, h)] : [])))));
    return [...times]
      .sort((a, b) => b - a)
      .map((time) => {
        const count = (f: Hit) => sum(f.stats.map((s) => (s.hourly ?? []).find((n, h) => n && at(s.day, h) === time) ?? 0));
        return { at: time, visitors: sum(found.filter(visits).map(count)), pages: ranked(found, isPage, count), clicks: ranked(found, isAction, count) };
      });
  };
}

/** The people in the last `days` days, and what they did. `old` is an earlier answer: what cannot change since then is not asked again. */
export async function readReport(name: string, token: string, days: number, { old, now = new Date(), ...more }: Asking & { old?: Report | null } = {}): Promise<Report> {
  const ask = asking(name, token, more);
  /** The days that are shown. The answer can start with a part of the day before. */
  const last = (h: Hit) => h.stats.slice(-days);
  const count = (h: Hit) => sum(last(h).map((d) => d.daily));
  const total = (list: Hit[]): Sum => {
    const of = (is: (h: Hit) => boolean) => sum(list.filter(is).map(count));
    const event = (path: string) => of((h) => h.event && h.path === path);
    return { visitors: event('visit'), pages: of(isPage), links: of(isClick), pdf: event('pdf'), stayed: event('stay/30s') };
  };

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
  /** Every visitor came once, so this one event says who all of them are. */
  const people = { start: hour(start), end: hour(now.getTime()), limit: '50', path_by_name: 'true', include_paths: 'visit' };
  const list = (what: string) => ask<{ stats: Stat[] | null }>(`stats/${what}`, people).then((out) => out.stats ?? []);
  const [seen, from, countries, sizes, systems, before] = await Promise.all([hits(ask, start, now.getTime()), list('toprefs'), list('locations'), list('sizes'), list('systems'), old?.start === start ? old.before : hits(ask, start - days * DAY, start - 1).then(total)]);

  const lines = (stats: Stat[], nameOf = (s: Stat) => s.name) => {
    const all = new Map<string, number>();
    for (const s of stats) if (s.count) all.set(nameOf(s), (all.get(nameOf(s)) ?? 0) + s.count);
    return [...all].map(([key, n]): Line => ({ key, title: key, count: n })).sort((a, b) => b.count - a.count);
  };
  const names = seen[0] ? last(seen[0]).map((d) => d.day) : Array.from({ length: days }, (_, i) => new Date(now.getTime() - (days - 1 - i) * DAY).toLocaleDateString('sv'));
  const each = (is: (h: Hit) => boolean) => names.map((_, i) => sum(seen.filter(is).map((h) => last(h)[i]?.daily ?? 0)));
  const [visitors, pages] = [each((h) => h.event && h.path === 'visit'), each(isPage)];

  return {
    start,
    days: names.map((day, i) => ({ day, visitors: visitors[i], pages: pages[i] })),
    now: total(seen),
    before,
    pages: ranked(seen, isPage, count),
    clicks: ranked(seen, isAction, count),
    from: lines(from),
    countries: lines(countries),
    devices: lines(sizes, (s) => DEVICES[s.id ?? ''] ?? ''),
    systems: lines(systems),
  };
}

/** A few questions at a time are enough for a small server. */
const FEW = 8;

/**
 * What GoatCounter tells everybody when the owner allows it there (“Allow adding visitor counts on
 * your website”): one number for every page and event. It needs no token, but a number can be some
 * hours old, and nothing says where people came from. When it is not allowed the answer is null.
 */
export async function readCounts(name: string, days: number, { pages, clicks }: { pages: string[]; clicks: string[] }, { now = new Date(), get = fetch }: Asking = {}): Promise<Report | null> {
  /** How many people since a day began, or since always. */
  const count = async (path: string, from = ''): Promise<number> => {
    const res = await get(`${counterAt(name)}/counter/${encodeURIComponent(path)}.json${from && `?start=${from}`}`, { signal: AbortSignal.timeout(30_000) });
    return Number((await res.json()).count.replace(/\D/g, ''));
  };
  /** Here the days are the ones of UTC. */
  const day = (back: number) => new Date(now.getTime() - back * DAY).toISOString().slice(0, 10);
  const ever = await count('visit').catch(() => null);
  if (ever === null) return null;

  /** Everybody since today, since yesterday and so on, until nobody is missing. */
  const since: number[] = [];
  while (since.length < days && (since.at(-1) ?? 0) < ever) {
    const next = Array.from({ length: Math.min(FEW, days - since.length) }, (_, i) => day(since.length + i));
    since.push(...(await Promise.all(next.map((from) => count('visit', from)))));
  }
  const until = (back: number) => (back < 0 ? 0 : since[Math.min(back, since.length - 1)] ?? 0);
  const visitors = until(days - 1);
  const first = day(days - 1);
  /** The days before are only asked for when somebody was there. */
  const older = visitors < ever ? day(2 * days - 1) : '';
  const both = async (path: string, is?: number) => {
    const here = is ?? (ever ? await count(path, first) : 0);
    return [here, older ? Math.max(0, (await count(path, older)) - here) : 0];
  };
  const lines = async (paths: string[]) => {
    const found: Line[] = [];
    for (let i = 0; visitors && i < paths.length; i += FEW) found.push(...(await Promise.all(paths.slice(i, i + FEW).map(async (path) => ({ key: path, title: path, count: await count(path, first) })))));
    return found.filter((l) => l.count).sort((a, b) => b.count - a.count);
  };
  const [came, pdf, stayed] = await Promise.all([both('visit', visitors), both('pdf'), both('stay/30s')]);
  const opened = await lines(pages);
  const sums = (i: number): Sum => ({ visitors: came[i], pages: i ? 0 : sum(opened.map((l) => l.count)), links: 0, pdf: pdf[i], stayed: stayed[i] });
  return {
    open: true,
    start: Date.parse(first),
    days: Array.from({ length: days }, (_, i) => days - 1 - i).map((back) => ({ day: day(back), visitors: Math.max(0, until(back) - until(back - 1)), pages: 0 })),
    now: sums(0),
    before: sums(1),
    pages: opened,
    clicks: await lines(clicks),
    from: [],
    countries: [],
    devices: [],
    systems: [],
  };
}
