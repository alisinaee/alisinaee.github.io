// The motion "Dynamic": the site picks how things move by itself, and another way each time.
import type { Look } from '../shared/look.js';

/** What it picks from. Ways in which hardly anything moves are not among them. */
export const WAYS = {
  boxIn: ['condense', 'rise', 'drop', 'slide', 'zoom', 'pop', 'unfold', 'stretch'],
  textIn: ['fade', 'rise', 'slide', 'blur', 'grow'],
  turn: ['flip', 'spin', 'roll'],
  turnFrom: ['near', 'top', 'bottom', 'random'],
  flow: ['mixed', 'left', 'right'],
};
type Key = keyof typeof WAYS;

/** The latest ones, newest first. The browser tab keeps them, so a reload shows something new too. */
let lately: Partial<Record<Key, string[]>> = {};
try {
  lately = JSON.parse(sessionStorage.getItem('motion') ?? '{}');
} catch {
  // Without storage it only knows what it showed since the page was opened.
}

/** Any way that was not there lately. */
function another(key: Key): string {
  const old = lately[key] ?? [];
  const fresh = WAYS[key].filter((way) => !old.includes(way));
  const pick = fresh[Math.floor(Math.random() * fresh.length)];
  lately[key] = [pick, ...old].slice(0, WAYS[key].length >> 1);
  try {
    sessionStorage.setItem('motion', JSON.stringify(lately));
  } catch {
    // See above.
  }
  return pick;
}

/** The look for this one time: those of the named settings that are "dynamic" become something new. */
export const thisTime = (look: Look, ...keys: Key[]): Look => ({ ...look, ...Object.fromEntries(keys.filter((key) => look[key] === 'dynamic').map((key) => [key, another(key)])) });
