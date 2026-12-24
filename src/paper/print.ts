import '../shared/fonts.css';
import './print.css';
import type { Look } from '../shared/look.js';
import { printVars, renderPaper } from '../shared/paper.js';
import { app, live, root } from './live';

// This page is what the PDF is made of. On the screen it shows the same sheets, for the panel:
// the text runs through columns that are as high as a page, and every sheet shows one of them.

const sheets = document.createElement('div');
sheets.className = 'sheets';
document.body.append(sheets);

/** A last page with a few lines looks like a mistake. So the text may be a little smaller, if that saves a page. */
const FITS = [1, 0.985, 0.97];

function pages(gap: number) {
  const counts = FITS.map((fit) => {
    root.style.setProperty('--fit', String(fit));
    return Math.round((app.scrollWidth + gap) / (app.offsetWidth + gap));
  });
  const count = Math.min(...counts);
  root.style.setProperty('--fit', String(FITS[counts.indexOf(count)]));
  return count;
}

function lay() {
  // On paper there are no columns to count, and the size is found already.
  if (matchMedia('print').matches) return;
  root.style.setProperty('--zoom', String(Math.min((innerWidth - Math.min(48, innerWidth * 0.06)) / app.offsetWidth, 1.5)));
  const gap = parseFloat(getComputedStyle(app).columnGap);
  const count = pages(gap);
  const name = app.querySelector('h1')!.textContent;
  sheets.replaceChildren(
    ...Array.from({ length: count }, (_, i) => {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      const flow = document.createElement('div');
      flow.className = 'flow';
      flow.style.translate = `${-i * (app.offsetWidth + gap)}px 0`;
      flow.append(app.querySelector('main')!.cloneNode(true));
      const foot = document.createElement('p');
      foot.textContent = `${name}, page ${i + 1} of ${count}`;
      sheet.append(flow, i ? foot : '');
      return sheet;
    }),
  );
}

live('/print', (c) => renderPaper(c, { paper: true, home: c.site.url || location.origin }), printVars, (look: Look) => {
  root.dataset.top = look.pdfTop;
  lay();
  document.fonts.ready.then(lay);
});
window.addEventListener('resize', lay);
