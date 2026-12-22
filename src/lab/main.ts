import '../shared/fonts.css';
import './styles.css';
import { playground, type Kept } from '../playground/playground';
import type { Look } from '../shared/look.js';

// The playground by itself. It needs no password, so it only exists while the site runs on
// your own computer. What is being tried is kept in data/look-draft.json, so it is never lost.

const call = async (method: string, url: string, data?: unknown) => {
  const res = await fetch(url, { method, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data ? JSON.stringify(data) : undefined });
  const out = await res.json().catch(() => ({ error: 'The server did not answer.' }));
  if (!res.ok) throw new Error(out.error);
  return out;
};

const start: { saved: Look; draft: Look | null; kept: Kept[] } = await call('GET', '/lab/look');
let saved = start.saved;
let look: Look = { ...saved, ...start.draft };
let timer = 0;

const play = playground({
  saved: () => saved,
  look: () => look,
  change: (next) => {
    look = next;
    clearTimeout(timer);
    timer = window.setTimeout(() => call('PUT', '/lab/draft', { look }).catch(console.error), 500);
  },
  ready: () => {
    play.paint();
    if (play.place() !== '/') play.post({ type: 'go', place: play.place() });
  },
  kept: async () => start.kept,
  keep: async (one) => (await call('POST', '/lab/kept', { look: one })).kept,
  drop: async (name) => (await call('DELETE', `/lab/kept?name=${encodeURIComponent(name)}`)).kept,
  save: async () => {
    saved = (await call('PUT', '/lab/look', { look })).saved;
    look = { ...saved };
  },
});

document.getElementById('lab')!.replaceChildren(play.panel, play.stage);
play.frame.src = '/?preview';
