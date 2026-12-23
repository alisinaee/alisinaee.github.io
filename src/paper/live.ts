import type { Look } from '../shared/look.js';
import { lend, ownEdits, ownFiles } from '../shared/own';

// The simple page and the paper are complete when they arrive. This only keeps them in step
// with the panel next to them, and shows edits that are in this browser alone.

export const root = document.documentElement;
export const app = document.getElementById('app')!;
/** The content that is online. */
export const online = JSON.parse(document.getElementById('content')!.textContent!);
/** In a frame of the admin panel or the test page. */
export const preview = new URLSearchParams(location.search).has('preview') && window.parent !== window;
/** In the frame that the site has for the simple page. */
export const inside = window.frameElement?.id === 'simple-page';

/** `painted` runs after the first showing, and after every change of the text or the settings. */
export async function live(page: string, render: (content: any) => string, vars: (look: Look) => Record<string, string>, painted: (look: Look, fresh: boolean) => void) {
  let content = online;
  let files: Record<string, string> = {};
  let shown = '';
  const paint = () => {
    for (const [key, value] of Object.entries(vars(content.look))) root.style.setProperty(key, value);
    const html = lend(render(content), files);
    const fresh = html !== shown;
    if (fresh) app.innerHTML = shown = html;
    painted(content.look, fresh);
  };
  const own = preview ? null : await ownEdits(content);
  if (own) {
    content = own;
    files = ownFiles();
  }
  if (own || !app.firstElementChild) paint();
  else painted(content.look, true);

  if (preview) window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const { type } = e.data ?? {};
    if (type === 'look') content = { ...content, look: e.data.look };
    else if (type === 'draft') ({ content, files = {} } = e.data);
    else return;
    paint();
  });
  if (preview || inside) window.parent.postMessage({ type: 'ready', page }, location.origin);
}
