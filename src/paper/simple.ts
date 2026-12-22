import '../shared/fonts.css';
import './simple.css';
import type { Look } from '../shared/look.js';
import { renderPaper, simpleVars } from '../shared/paper.js';
import { app, live, preview, root } from './live';

const night = matchMedia('(prefers-color-scheme: dark)');
/** What a visitor chose on this device goes before the setting of the site. */
let chosen: string | null = null;
try {
  if (!preview) chosen = localStorage.getItem('paper');
} catch {
  // No storage in this browser: the choice holds until the page is closed.
}
let setting = root.dataset.paper!;

const isDark = () => {
  const paper = chosen ?? setting;
  return paper === 'auto' ? night.matches : paper === 'dark';
};
function colour() {
  root.dataset.paper = chosen ?? setting;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = isDark() ? '#0b0b0c' : '#ffffff';
  const button = app.querySelector('[data-dock="paper"]')!;
  button.setAttribute('aria-label', isDark() ? 'Light page' : 'Dark page');
  button.setAttribute('title', isDark() ? 'Light page' : 'Dark page');
}
night.addEventListener('change', colour);

const menu = () => app.querySelector<HTMLDetailsElement>('.bar-menu')!;
app.addEventListener('click', (e) => {
  const at = e.target as Element;
  if (at.closest('.bar-menu a')) menu().open = false;
  if (!at.closest('[data-dock="paper"]')) return;
  chosen = isDark() ? 'light' : 'dark';
  try {
    if (!preview) localStorage.setItem('paper', chosen);
  } catch {
    // See above.
  }
  colour();
});
document.addEventListener('pointerdown', (e) => {
  if (!menu().contains(e.target as Node)) menu().open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menu().open) return;
  menu().open = false;
  menu().querySelector('summary')!.focus();
});

live('/simple', renderPaper, simpleVars, (look: Look, fresh: boolean) => {
  setting = look.simplePaper;
  colour();
  app.querySelector('.bar')!.classList.toggle('is-short', look.barWords === 'icons');
  if (fresh && preview) app.querySelector('[data-dock="home"]')!.setAttribute('href', '/?preview');
});
