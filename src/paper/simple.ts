import '../shared/again';
import '../shared/fonts.css';
import './simple.css';
import { counter } from '../shared/count';
import { newest } from '../shared/newest';
import { onSite } from '../shared/links.js';
import type { Look } from '../shared/look.js';
import { chosenPaper, isDark, paperColour } from '../shared/night';
import { renderPaper, simpleVars } from '../shared/paper.js';
import { bindSwitch, setSwitch } from '../shared/switch';
import { app, inside, live, online, preview, root } from './live';

counter(online.site, inside).page('/simple');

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

/** Switched off, the site takes over from here. It is around this page, or it is the next one. */
const off = () => app.querySelector<HTMLAnchorElement>('[data-dock="simple"]')!;
function leave(keys: boolean) {
  setSwitch(off(), false);
  if (inside) return tell({ type: 'off', keys });
  off().setAttribute('href', onSite(decodeURIComponent(location.hash.slice(1))) + (preview ? '?preview' : ''));
  return false;
}
// Whoever comes back to this page with the browser finds it as it was.
window.addEventListener('pageshow', (e) => e.persisted && setSwitch(off(), true, true));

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
  if (!menu().open) return inside ? void leave(true) : undefined;
  menu().open = false;
  menu().querySelector('summary')!.focus();
});

if (inside) {
  // The site has the address and the history, so one step back always leads out of here.
  app.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a:not([role="switch"])');
    const to = a?.getAttribute('href') ?? '';
    if (!/^[#/]/.test(to) || (a as HTMLAnchorElement).target || a!.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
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
    setSwitch(off(), true, true);
    location.replace(`#${e.data.part || 'top'}`);
    // A new part of the page takes the focus away, so this comes after it.
    if (e.data.keys) off().focus({ preventScroll: true });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // What can be seen comes up a little, one part after the other.
    const seen = [...app.querySelectorAll('.paper > *')].filter((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return bottom > 0 && top < innerHeight;
    });
    seen.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(22px)', offset: 0 }], { duration: 480, delay: i * 60, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' }));
  });
}

/** Asks for the newest numbers when somebody comes near them. */
const near = new IntersectionObserver((list) => {
  if (!list.some((e) => e.isIntersecting)) return;
  near.disconnect();
  newest(app);
}, { rootMargin: '500px' });

live('/simple', renderPaper, simpleVars, (look: Look, fresh: boolean) => {
  setting = look.simplePaper;
  colour();
  app.querySelector('.bar')!.classList.toggle('is-short', look.barWords === 'icons');
  if (fresh) {
    bindSwitch(off(), leave);
    for (const el of app.querySelectorAll('[data-pub]')) near.observe(el);
  }
  if (fresh && preview) app.querySelector('[data-dock="home"]')!.setAttribute('href', '/?preview');
});
