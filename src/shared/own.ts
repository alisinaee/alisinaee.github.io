import { contentHash } from './look.js';

// Somebody can use the online panel without a GitHub token. Then the edits are only in this
// browser, and the site shows them here. After an update of the site they wait in the panel.

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

/** The content with the edits of this browser, or nothing when there are none for this version. */
export function ownEdits(content: any): any | null {
  try {
    const base = localStorage.getItem('demo-base');
    if (!base || base !== contentHash(content)) return null;
    const edits = stored('demo-content');
    return edits?.profile && edits.look ? { ...edits, look: { ...content.look, ...edits.look } } : null;
  } catch {
    // Not readable, or this browser has no storage: the version that is online stays.
    return null;
  }
}
/** Files that were chosen in this browser and are not online yet. */
export const ownFiles = (): Record<string, string> => stored('demo-media') ?? {};

/** Puts those files in the place of their address. */
export function lend(html: string, files: Record<string, string>) {
  for (const [url, copy] of Object.entries(files)) if (/^(blob|data):/.test(String(copy))) html = html.replaceAll(`"${url}"`, `"${copy}"`);
  return html;
}
