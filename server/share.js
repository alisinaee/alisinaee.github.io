// The wide picture that apps show with a link to the site: its first page, taken by the browser that is installed here.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SHARE } from '../src/shared/head.js';
import { findBrowser } from './pdf.js';

/** Such a picture is seen small, and nobody can press anything in it. So it has less in it, and what is left is bigger. */
const CSS = `
.bar, .reach, .brief, .hero-skills { display: none !important }
:root { --dock-h: 0px; --dock-gap: 0px }
.hero { --hero-w: .8; --hero-h: .84 }
.hero .hero-in { grid-template: 'who' auto 'intro' 1fr 'installs' auto / minmax(0, 1fr) }
.hero .role { font-size: 34px }
.hero .intro { font-size: calc(30px * var(--fit, 1)) }
.hero .installs span { font-size: calc(17px * var(--fit, 1)) }`;

/** Runs in the page. The rules are there before the page measures anything. */
const DRESS = `{ const css = new CSSStyleSheet(); css.replaceSync(${JSON.stringify(CSS)}); document.adoptedStyleSheets = [css]; }`;
/** Runs in the page. True when everything is drawn, false while it is not, and at the very start there is not even an element. The logos in the rows come a moment after the rest. */
export const DRAWN = `(async () => {
  const { classList } = document.documentElement ?? {};
  if (!classList?.contains('is-ready') && !classList?.contains('no-gl')) return false;
  await document.fonts.ready;
  await new Promise((ok) => setTimeout(ok, 1000));
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return classList.contains('no-gl') ? 'no-gl' : 'gl';
})()`;

/** @param {string} url the first page of the site @returns {Promise<Buffer>} a JPEG */
export async function sharePicture(url) {
  const browser = await findBrowser();
  // Try software WebGL first for the refracting glass; fall back to CSS rows if GPU init fails on headless Linux.
  const angle = process.platform === 'linux' ? 'swiftshader-webgl' : 'swiftshader';
  try {
    return await capture(browser, url, ['--use-gl=angle', `--use-angle=${angle}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']);
  } catch (err) {
    if (String(err?.message) === 'the browser stopped') throw err;
    console.warn(`sharePicture WebGL attempt failed (${String(err?.message).split('\n')[0]}), retrying with --disable-gpu`);
    return await capture(browser, url, ['--disable-gpu']);
  }
}

async function capture(browser, url, gpu) {
  const dir = await mkdtemp(join(tmpdir(), 'resume-'));
  // It gets its orders over two pipes, so nobody else can talk to it.
  const args = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-dev-shm-usage', '--hide-scrollbars', ...gpu, `--user-data-dir=${dir}`];
  const child = spawn(browser, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const gone = new Promise((ok) => child.once('error', ok).once('close', ok));
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    if (stderr.length < 1000) stderr += chunk;
  });
  let late;
  const trouble = new Promise((_, no) => {
    child.once('error', no).once('exit', () => no(new Error(stderr.trim() ? `the browser stopped: ${stderr.trim().split('\n')[0]}` : 'the browser stopped')));
    late = setTimeout(() => no(new Error('the browser took too long')), 60_000);
  });
  try {
    return await Promise.race([take(orders(child), url), trouble]);
  } finally {
    clearTimeout(late);
    child.kill();
    await gone;
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

/** Gives orders to a browser, and its answers back. */
function orders({ stdio: [, , , to, from] }) {
  const open = new Map();
  let last = 0;
  let rest = '';
  // When it is gone, there is nobody to talk to. Its end is noticed anyway.
  for (const pipe of [to, from]) pipe.on('error', () => {});
  from.setEncoding('utf8').on('data', (part) => {
    const answers = (rest + part).split('\0');
    rest = answers.pop();
    for (const { id, result, error } of answers.map((text) => JSON.parse(text))) {
      if (error) open.get(id)?.no(new Error(error.message));
      else open.get(id)?.ok(result);
      open.delete(id);
    }
  });
  return (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      open.set(++last, { ok, no });
      to.write(`${JSON.stringify({ id: last, method, params, sessionId })}\0`);
    });
}

async function take(order, url) {
  const { targetId } = await order('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await order('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => order(method, params, sessionId);
  await page('Page.enable');
  await page('Emulation.setDeviceMetricsOverride', { ...SHARE, deviceScaleFactor: 1, mobile: false });
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page('Page.addScriptToEvaluateOnNewDocument', { source: DRESS });
  const { errorText } = await page('Page.navigate', { url });
  if (errorText) throw new Error(errorText);
  for (;;) {
    // While the page is still being opened there is nobody to answer. Then it is asked again.
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression: DRAWN, awaitPromise: true, returnByValue: true }).catch(() => ({}));
    if (exceptionDetails) throw new Error(String(exceptionDetails.exception?.value ?? exceptionDetails.text));
    if (result?.value) break;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  const { data } = await page('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  return Buffer.from(data, 'base64');
}
