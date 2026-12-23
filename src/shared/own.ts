// Somebody can use the online panel without a GitHub token. Then the edits are only in this
// browser, and the site shows them here, also after an update.
import { contentHash } from './look.js';

const kept = (key: string) => localStorage.getItem(key);
const stored = (key: string) => JSON.parse(kept(key) ?? 'null');

/** The versions that were online while the panel kept only the name of the one that the edits started from. They are packed, as hardly any browser needs them. */
async function earlier(): Promise<{ base: string; content: any }[] | null> {
  try {
    const res = await fetch('/earlier.bin');
    return res.ok ? await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).json() : null;
  } catch {
    return null;
  }
}

/** With GitHub connected, edits of this browser wait until they are loaded and published. */
const waits = () => kept('demo-wait') !== null || kept('github-token') !== null || sessionStorage.getItem('github-token') !== null;

/**
 * The edits of this browser, and the version that they started from. Older panels kept only the
 * name of that version, and put the edits aside as soon as a text of the site was new. What
 * the owner saved has to stay in use, whatever an update brings, so both are put right here.
 * `back` says that the edits had been put aside.
 */
export async function settled(content: any): Promise<{ edits: any; from: any; back: boolean } | null> {
  const back = !kept('demo-content') && !waits();
  const [edits, from, base] = back ? [kept('demo-old'), kept('demo-old-from'), null] : ['demo-content', 'demo-from', 'demo-base'].map(kept);
  if (!edits) return null;
  const mine = { edits: JSON.parse(edits), from: JSON.parse(from ?? 'null') };
  const known = Boolean(from) && !base;
  const versions = known ? [] : await earlier();
  if (!known) mine.from = (await import('./edits.js')).startOf({ ...mine, base }, content, versions ?? []);
  // Without the versions it is a guess, and the next visit tries again.
  if (versions && (back || !known)) {
    localStorage.setItem('demo-from', JSON.stringify(mine.from));
    localStorage.setItem('demo-content', edits);
    for (const key of ['demo-base', 'demo-shown', ...(back ? ['demo-old', 'demo-old-from'] : [])]) localStorage.removeItem(key);
  }
  return { ...mine, back };
}

/** The content with the edits of this browser, or nothing when there are none. */
export async function ownEdits(content: any): Promise<any | null> {
  const { style } = document.documentElement;
  try {
    if (!kept('demo-content') && (!kept('demo-old') || waits())) return null;
    const online = JSON.stringify(content);
    if (kept('demo-from') === online && !kept('demo-base')) return stored('demo-content');
    // The site is newer than the edits. How both fit together only has to be worked out once.
    const print = () => contentHash([...['demo-content', 'demo-from', 'demo-base'].map(kept), online]);
    const last = stored('demo-shown');
    if (last?.content && last.print === print()) return last.content;
    // Only the owner needs this part, so the page does not come with it. Until it is there, the version that is online must not flash up.
    style.visibility = 'hidden';
    const mine = await settled(content);
    if (!mine) return null;
    const own = (await import('./edits.js')).onTop(mine, content);
    localStorage.setItem('demo-shown', JSON.stringify({ print: print(), content: own }));
    return own;
  } catch {
    // Not readable, or this browser has no storage: the version that is online stays.
    return null;
  } finally {
    style.visibility = '';
  }
}
/** Files that were chosen in this browser and are not online yet. */
export const ownFiles = (): Record<string, string> => stored('demo-media') ?? {};

/** Puts those files in the place of their address. */
export function lend(html: string, files: Record<string, string>) {
  for (const [url, copy] of Object.entries(files)) if (/^(blob|data):/.test(String(copy))) html = html.replaceAll(`"${url}"`, `"${copy}"`);
  return html;
}
