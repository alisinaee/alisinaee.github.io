// Somebody can use the online panel without a GitHub token. Then the edits are only in this
// browser, and the site shows them here, also after an update.
import { contentHash } from './look.js';

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

/** The content with the edits of this browser, or nothing when there are none. */
export async function ownEdits(content: any): Promise<any | null> {
  const { style } = document.documentElement;
  try {
    const kept = ['demo-content', 'demo-from', 'demo-base'].map((key) => localStorage.getItem(key));
    const [edits, from, base] = kept;
    if (!edits) return null;
    const online = JSON.stringify(content);
    if (from === online && !base) return JSON.parse(edits);
    // The site is newer than the edits. How both fit together only has to be worked out once.
    const print = contentHash([...kept, online]);
    const last = stored('demo-shown');
    if (last?.print === print) return last.content;
    // Only the owner needs this part, so the page does not come with it. Until it is there, the version that is online must not flash up.
    style.visibility = 'hidden';
    const { onTop } = await import('./edits.js');
    const own = onTop({ edits: JSON.parse(edits), from: stored('demo-from'), base }, content);
    localStorage.setItem('demo-shown', JSON.stringify({ print, content: own }));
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
