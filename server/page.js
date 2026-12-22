import { createHash } from 'node:crypto';
import { lookCss } from '../src/shared/look.js';
import { json, renderApp, renderHead, sceneOf } from '../src/shared/render.js';

/** Puts the content into the built page: head, readable HTML and the data for the script. */
export const fillPage = (template, content, origin, path = '/') =>
  template
    .replace('<!--head-->', () => renderHead(content, origin))
    .replace('<!--app-->', () => renderApp(content, sceneOf(path)))
    .replace('<!--content-->', () => `<script id="content" type="application/json">${json(content)}</script>`);

/** What a page may load. @param {{ look?: object, connect?: string }} [o] the look for the one style element in a page, and another address it may talk to */
export const policy = ({ look, connect = '' } = {}) => {
  const style = look ? ` 'sha256-${createHash('sha256').update(lookCss(look)).digest('base64')}'` : '';
  return `default-src 'none'; script-src 'self'; style-src 'self'${style}; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'${connect && ` ${connect}`}; frame-src 'self'; base-uri 'none'; form-action 'self'`;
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
