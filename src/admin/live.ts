import type { ApiError } from './api.ts';
import { hourReader, type Hour } from './stats.ts';

// Keeps the last 24 hours fresh. GoatCounter cannot call the panel, so the panel asks it again
// and again: often while the visitors are on screen, seldom on another page of the panel, and
// never while the panel is in the background. It allows 500 questions in an hour.

const TOKEN = 'goatcounter-token';
const NEAR = 20_000;
const FAR = 60_000;

/** The token of the counter stays in this browser and never becomes a part of the site. */
export const readToken = () => {
  try {
    return localStorage.getItem(TOKEN) ?? '';
  } catch {
    return '';
  }
};

export interface Live {
  /** nothing until the first answer */
  hours: Hour[] | null;
  /** why there was no answer the last time */
  error: ApiError | null;
  /** Calls back after every answer, as long as the element is on the page, and once for every element. `news` says that something new was counted. */
  on: (el: Node, tell: (news: boolean) => void) => void;
  /** Asks at once, for example because the visitors are on screen now. */
  go: () => void;
  /** Keeps or forgets the token. */
  token: (key: string | null) => void;
}

/** @param counter the name of the counter that the site uses  @param near if the visitors are on screen */
export function follow(counter: () => string, near: () => boolean): Live {
  let listeners: [Node, (news: boolean) => void][] = [];
  let who = '';
  let read: ReturnType<typeof hourReader> | null = null;
  let timer = 0;
  let missed = 0;
  let last = 0;

  const say = (news: boolean) => {
    listeners = listeners.filter(([el]) => el.isConnected);
    for (const [, tell] of listeners) tell(news);
  };
  /** Everything that was counted, so it is clear if there is more now. Hours that are over by a day do not matter. */
  const counted = (hours: Hour[]) => new Map(hours.flatMap((h) => [[`${h.at}`, h.visitors] as const, ...[...h.pages, ...h.clicks].map((l) => [`${h.at} ${l.key}`, l.count] as const)]));

  async function turn() {
    clearTimeout(timer);
    const [name, key] = [counter(), readToken()];
    if (`${name} ${key}` !== who) {
      who = `${name} ${key}`;
      read = name && key ? hourReader(name, key) : null;
      live.hours = live.error = null;
      missed = 0;
      say(false);
    }
    if (!read || document.hidden) return;
    last = Date.now();
    const asked = who;
    const before = live.hours && counted(live.hours);
    try {
      const hours = await read();
      if (asked !== who) return;
      live.hours = hours;
      live.error = null;
      missed = 0;
      say(!!before && [...counted(hours)].some(([k, n]) => n > (before.get(k) ?? 0)));
    } catch (err) {
      if (asked !== who) return;
      live.error = err as ApiError;
      missed++;
      say(false);
      // A token that is refused stays refused.
      if (live.error.status === 401 || live.error.status === 403) return;
    }
    clearTimeout(timer);
    timer = window.setTimeout(turn, (near() ? NEAR : FAR) * 2 ** Math.min(missed, 4));
  }
  const go = () => {
    clearTimeout(timer);
    timer = window.setTimeout(turn, Math.max(0, last + 5_000 - Date.now()));
  };
  document.addEventListener('visibilitychange', () => document.hidden || go());

  const live: Live = {
    hours: null,
    error: null,
    on: (el, tell) => void (listeners = [...listeners.filter(([other]) => other !== el), [el, tell]]),
    go,
    token: (key) => {
      key === null ? localStorage.removeItem(TOKEN) : localStorage.setItem(TOKEN, key);
      last = 0;
      go();
    },
  };
  return live;
}
