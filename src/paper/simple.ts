import '../shared/again';
import '../shared/fonts.css';
import './simple.css';
import type { Look } from '../shared/look.js';
import { chosenPaper, isDark, paperColour } from '../shared/night';
import { renderPaper, simpleVars } from '../shared/paper.js';
import { app, inside, live, preview, root } from './live';

/** What a visitor chose on this device goes before the setting of the site. */
let chosen = preview ? null : chosenPaper();
let setting = root.dataset.paper!;
/** Tells the site around this page something, see site/sheet.ts */
const tell = (message: object) => inside && window.parent.postMessage(message, location.origin);

function colour() {
  const paper = chosen ?? setting;
  const dark = isDark(paper);
  root.dataset.paper = paper;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = paperColour(dark);
  tell({ type: 'colour', dark });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colour);

const menu = () => app.querySelector<HTMLDetailsElement>('.bar-menu')!;
app.addEventListener('click', (e) => {
  const at = e.target as Element;
  if (at.closest('.bar-menu li')) menu().open = false;
  if (!at.closest('[data-dock="paper"]')) return;
  chosen = isDark(chosen ?? setting) ? 'light' : 'dark';
  try {
    if (!preview) localStorage.setItem('paper', chosen);
  } catch {
    // The choice holds until the page is closed.
  }
  colour();
});
document.addEventListener('pointerdown', (e) => {
  if (!menu().contains(e.target as Node)) menu().open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!menu().open) return tell({ type: 'leave', to: '/', keys: true });
  menu().open = false;
  menu().querySelector('summary')!.focus();
});

if (inside) {
  // The site has the address and the history, so one step back always leads out of here.
  app.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    const to = a?.getAttribute('href') ?? '';
    if (!/^[#/]/.test(to) || a!.target || a!.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (to.startsWith('/')) return tell({ type: 'leave', to, keys: e.detail === 0 });
    location.replace(to);
    tell({ type: 'part', part: to === '#top' ? '' : to.slice(1) });
  });
  // The browser would print the site around it.
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'p') return;
    e.preventDefault();
    print();
  });
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'come') return;
    menu().open = false;
    location.replace(`#${e.data.part || 'top'}`);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // What can be seen comes up a little, one part after the other.
    const seen = [...app.querySelectorAll('.paper > *')].filter((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return bottom > 0 && top < innerHeight;
    });
    seen.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(22px)', offset: 0 }], { duration: 480, delay: i * 60, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' }));
  });
}

live('/simple', renderPaper, simpleVars, (look: Look, fresh: boolean) => {
  setting = look.simplePaper;
  colour();
  app.querySelector('.bar')!.classList.toggle('is-short', look.barWords === 'icons');
  if (fresh && preview) app.querySelector('[data-dock="home"]')!.setAttribute('href', '/?preview');
});
