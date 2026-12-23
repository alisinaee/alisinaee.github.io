// Without a GitHub token, what the owner saves is only in their browser. It has to outlive
// every update of the site: what they changed stays theirs, and the rest is as new as the site.
import { contentHash } from './look.js';
import { cleanContent } from './schema.js';

const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The entries of a list by their name. A second one with the same name is another entry. @param {any[]} list */
function named(list) {
  /** @type {Map<string, any>} */
  const out = new Map();
  for (const x of list) {
    const name = String(x.name ?? x.title ?? x.label ?? x.store ?? '');
    let n = 1;
    while (out.has(`${n} ${name}`)) n++;
    out.set(`${n} ${name}`, x);
  }
  return out;
}

/** @param {any} was @param {any} mine @param {any} now @returns {any} */
function merge(was, mine, now) {
  if (same(was, mine)) return now;
  if (same(was, now)) return mine;
  const all = [was, mine, now];
  if (all.every(isObject)) return Object.fromEntries(Object.keys(now).map((k) => [k, merge(was[k], mine[k], now[k])]));
  if (all.every((v) => Array.isArray(v) && v.every(isObject))) return mergeList(was, mine, now);
  return mine;
}

/** @param {any[]} was @param {any[]} mine @param {any[]} now */
function mergeList(was, mine, now) {
  const [a, b, c] = [was, mine, now].map(named);
  /** @type {Map<string, any>} */
  const out = new Map();
  for (const key of new Set([...b.keys(), ...c.keys()])) {
    const [x, y, z] = [a, b, c].map((list) => list.get(key));
    if (x && y && z) out.set(key, merge(x, y, z));
    // Added here, or taken out by the update although it was edited here.
    else if (y && !same(x, y)) out.set(key, y);
    else if (z && !x) out.set(key, z);
  }
  // The order is the one online, unless something was moved here. Entries that only the other
  // side has follow the same entry as there.
  const moved = !same([...a.keys()].filter((k) => b.has(k)), [...b.keys()].filter((k) => a.has(k)));
  const [order, other] = (moved ? [b, c] : [c, b]).map((list) => [...list.keys()].filter((k) => out.has(k)));
  let at = 0;
  for (const key of other) {
    if (order.includes(key)) at = order.indexOf(key) + 1;
    else order.splice(at++, 0, key);
  }
  return order.map((key) => out.get(key));
}

/**
 * Moves edits onto a newer version. Where only one side changed something it is taken from
 * there, and where both did the edits win. A look that was changed stays as it is in all of
 * its settings, because they belong together.
 * @param {any} was what the edits started from @param {any} mine the edits @param {any} now the newer version
 */
export const carry = (was, mine, now) =>
  Object.fromEntries(Object.keys(now).map((k) => [k, k === 'look' && !same(was.look, mine.look) ? mine.look : merge(was[k], mine[k], now[k])]));

/** Every single value of a content with its place, without the look. @param {any} v @param {string} [at] @returns {Generator<string>} */
function* values(v, at = '') {
  if (Array.isArray(v) && v.every(isObject)) for (const [key, x] of named(v)) yield* values(x, `${at}/${key}`);
  else if (isObject(v)) for (const key of Object.keys(v)) yield* values(v[key], `${at}/${key}`);
  else yield `${at} ${JSON.stringify(v)}`;
}
/** In how many places two contents differ. @param {any} a @param {any} b */
const apart = (a, b) => {
  const [x, y] = [a, b].map((v) => new Set(values({ ...cleanContent(v), look: null })));
  return [...x].filter((v) => !y.has(v)).length + [...y].filter((v) => !x.has(v)).length;
};

/**
 * What a browser keeps. `from` is the version that was online when the edits were saved. Older
 * panels only kept its fingerprint, `base`.
 * @typedef {{ edits: any, from?: any, base?: string | null }} Kept
 */

/**
 * The version that edits started from. When nothing says which one it was, it is the one that they
 * differ the least from: edits are never left out because of that.
 * @param {Kept} kept @param {any} online @param {{ base: string, content: any }[]} [earlier] versions that were online before
 */
export function startOf({ edits, from, base }, online, earlier = []) {
  // Those panels did not know the settings that came later.
  const print = (/** @type {any} */ v) => contentHash({ ...v, look: Object.fromEntries(Object.keys(edits.look).map((k) => [k, v.look[k]])) });
  // With both, an older panel in another tab was the last one to save.
  if (from && (!base || print(from) === base)) return from;
  const all = [online, ...(from ? [from] : []), ...earlier.map((v) => v.content)];
  const known = base && (earlier.find((v) => v.base === base)?.content ?? all.find((v) => print(v) === base));
  return known || all.map((v) => ({ v, n: apart(v, edits) })).reduce((a, b) => (b.n < a.n ? b : a)).v;
}

/** What a browser keeps, on top of the version that is online. @param {Kept} kept @param {any} online @param {{ base: string, content: any }[]} [earlier] */
export const onTop = (kept, online, earlier) => carry(cleanContent(startOf(kept, online, earlier)), cleanContent(kept.edits), online);
