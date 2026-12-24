import { createHash } from 'node:crypto';
import { counterAt, GA_CONNECT, GA_IMG, GA_SCRIPT } from '../src/shared/counter.js';
import { lookCss } from '../src/shared/look.js';
import { renderHead } from '../src/shared/head.js';
import { PAPER, paperHead, renderPaper } from '../src/shared/paper.js';
import { packages, PUB } from '../src/shared/pub.js';
import { json, renderApp } from '../src/shared/render.js';

/** Pages besides the site itself, by their address: the one to read, and the one that the PDF is made of. */
export const PAPERS = { '/simple': 'simple', '/print': 'print' };

/** Puts the content into a built page: head, readable HTML and the data for the script. `css` is what its style element has inside, and `connect` where it counts visits and where it gets downloads from. */
const fill = (template, content, head, app, css) => {
  const ga = content.site.ga ? content.site.ga.toUpperCase() : '';
  return {
    html: template
      .replace('<!--head-->', () => head)
      .replace('<!--app-->', () => app)
      .replace('<!--content-->', () => `<script id="content" type="application/json">${json(content)}</script>`),
    css,
    script: ga ? GA_SCRIPT : '',
    img: ga ? GA_IMG : '',
    connect: [content.site.counter && counterAt(content.site.counter), packages(content).length && PUB, ga && GA_CONNECT].filter(Boolean).join(' '),
  };
};
/** The site at one of its addresses. @param {string} template @param {any} content @param {string} origin @param {string} [path] @param {import('../src/shared/head.js').HeadOptions} [o] */
export const fillPage = (template, content, origin, path = '/', o = {}) => fill(template, content, renderHead(content, origin, { path, ...o }), renderApp(content, path), lookCss(content.look));
/** @param {string} template @param {'simple'|'print'} kind */
export const fillPaper = (template, kind, content, origin, share = '') => {
  // The colours that a visitor chose are there from the first moment on, so the script goes first.
  const page = template.replace(/ data-(?:paper|top)="\w+"/, () => ` ${PAPER[kind].mark(content)}`).replace('<script type="module"', '<script type="module" blocking="render"');
  return fill(page, content, paperHead(kind, content, origin, share), renderPaper(content, { paper: kind === 'print', home: content.site.url || origin }), PAPER[kind].css(content));
};

/** What a page may load. @param {{ css?: string, connect?: string, script?: string, img?: string }} [o] the rules in the one style element of a page, and other addresses it may talk to */
export const policy = ({ css, connect = '', script = '', img = '' } = {}) => {
  const style = css ? ` 'sha256-${createHash('sha256').update(css).digest('base64')}'` : '';
  return `default-src 'none'; script-src 'self'${script && ` ${script}`}; style-src 'self'${style}; img-src 'self' blob: data:${img && ` ${img}`}; font-src 'self'; connect-src 'self'${connect && ` ${connect}`}; frame-src 'self'; base-uri 'none'; form-action 'self'`;
};

/** Address the visitor used, for canonical and share links. */
export const originOf = (req) => {
  const host = req.headers.host ?? '';
  if (!/^[\w.:[\]-]+$/.test(host)) return '';
  const https = req.socket.encrypted || (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] === 'https');
  return `${https ? 'https' : 'http'}://${host}`;
};

/** Tells the owner where to choose the first password. */
export async function announce(auth, base) {
  if (!(await auth.needsSetup())) return;
  if (process.env.ADMIN_PASSWORD) {
    await auth.setPassword(process.env.ADMIN_PASSWORD);
    console.log('  Admin password taken from ADMIN_PASSWORD.');
    return;
  }
  console.log(`\n  Choose your admin password here (the link works once):\n  ${base}/admin#setup=${auth.setupCode}\n`);
}
