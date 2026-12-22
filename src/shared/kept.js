// The looks somebody kept in the playground, in data/looks.json. The site itself never reads them.
import { cleanLook } from './schema.js';

const LIMIT = 24;

/** @typedef {{ name: string, look: any }} Kept */

/** Fills up looks from an older version. @param {any} list @returns {Kept[]} */
export const readKept = (list) => (Array.isArray(list) ? list : []).map((k) => ({ name: String(k.name).slice(0, 40), look: cleanLook(k.look) }));

/** One more look, under the next free name. @param {Kept[]} kept @param {any} look @returns {Kept[]} */
export function keepLook(kept, look) {
  if (kept.length >= LIMIT) throw Object.assign(new Error(`You can keep ${LIMIT} looks. Remove one first.`), { status: 409 });
  const last = Math.max(0, ...kept.map((k) => Number(/^Mine (\d+)$/.exec(k.name)?.[1] ?? 0)));
  return [...kept, { name: `Mine ${last + 1}`, look: cleanLook(look) }];
}

/** Puts looks from somewhere else behind the ones that are there, as many as there is room for. @param {Kept[]} kept @param {Kept[]} more @returns {Kept[]} */
export const joinLooks = (kept, more) =>
  more.reduce((all, { look }) => (all.length >= LIMIT || all.some((k) => JSON.stringify(k.look) === JSON.stringify(look)) ? all : keepLook(all, look)), kept);

/** @param {Kept[]} kept @param {string | null} name @returns {Kept[]} */
export const dropLook = (kept, name) => kept.filter((k) => k.name !== name);
