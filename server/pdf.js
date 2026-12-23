// The PDF résumé: the page /print, printed by the browser that is installed here.
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const { env, platform } = process;
const WINDOWS = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
/** Chrome, Edge and Chromium print the same way. CHROME_PATH names another one. */
const browsers = () => [
  env.CHROME_PATH,
  ...({
    darwin: ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`),
    win32: ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap((name) => WINDOWS.map((dir) => `${dir}\\${name}`)),
  }[platform] ?? ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].map((name) => `/usr/bin/${name}`)),
].filter(Boolean);

export async function findBrowser() {
  for (const path of browsers()) if (await access(path).then(() => true, () => false)) return path;
  throw new Error('making it needs Chrome, Edge or Chromium. Install one of them, or name yours in CHROME_PATH');
}

/** Prints a page of this site to A4. @param {string} url @param {Record<string, string>} about what the file says about itself */
export async function printPdf(url, about) {
  const browser = await findBrowser();
  const dir = await mkdtemp(join(tmpdir(), 'resume-'));
  try {
    const file = join(dir, 'resume.pdf');
    await run(
      browser,
      ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${join(dir, 'profile')}`, '--virtual-time-budget=6000', '--generate-pdf-document-outline', '--no-pdf-header-footer', `--print-to-pdf=${file}`, url],
      { timeout: 60_000 },
    );
    return describe(await readFile(file), about);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

/** Adds author, subject and keywords. A browser only writes the title and its own name, so they go to the end of the file, as an update of it. */
export function describe(pdf, about) {
  const text = pdf.toString('latin1');
  const start = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text)?.[1]);
  const trailer = text.slice(text.lastIndexOf('trailer'));
  const [size, root, info] = ['Size (\\d+)', 'Root (\\d+ \\d+ R)', 'Info (\\d+) \\d+ R'].map((what) => new RegExp(`/${what}`).exec(trailer)?.[1]);
  const old = new RegExp(`(?:^|\\s)${info} 0 obj\\s*<<([\\s\\S]*?)>>\\s*endobj`).exec(text)?.[1];
  // Another browser may write its files in another way. The PDF is fine without these words.
  if (!start || !size || !root || !old) return pdf;
  const words = Object.entries(about).map(([key, value]) => `/${key} <feff${Buffer.from(String(value), 'utf16le').swap16().toString('hex')}>`);
  const kept = Object.keys(about).reduce((rest, key) => rest.replace(new RegExp(`/${key}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[^>]*>)`), ''), old);
  const update = `\n${info} 0 obj\n<<${kept}\n${words.join('\n')}>>\nendobj\n`;
  const table = `xref\n${info} 1\n${String(pdf.length + 1).padStart(10, '0')} 00000 n \ntrailer\n<</Size ${size}\n/Root ${root}\n/Info ${info} 0 R\n/Prev ${start}>>\nstartxref\n${pdf.length + update.length}\n%%EOF\n`;
  return Buffer.concat([pdf, Buffer.from(update + table, 'latin1')]);
}

/** What the file says about itself, for the programs that read it. @param {any} content */
const about = ({ profile, site, skills }) => ({
  Title: `${profile.name}, ${[profile.role, profile.role2].filter(Boolean).join(' and ')}, résumé`,
  Author: profile.name,
  Subject: site.description,
  Creator: site.url || site.title,
  Keywords: [...new Set([...profile.skills, ...skills.flatMap((s) => s.items)])].join(', '),
});

/**
 * Gives the PDF for the content as it is now. It is made once for every version, and without
 * a browser the file that the owner has uploaded takes its place.
 * @param {import('./store.js').Store} store
 */
export function pdfOf(store) {
  let made = { tag: '', file: null };
  return async (page) => {
    const { content, tag } = await store.read();
    if (made.tag !== tag)
      made = {
        tag,
        file: printPdf(page, about(content)).catch(async (err) => {
          const own = content.profile.resume;
          console.warn(`The PDF was not made: ${String(err.message).split('\n')[0]}.${own ? ' Your own file is used.' : ''}`);
          return own ? readFile(join(store.media, basename(own))).catch(() => null) : null;
        }),
      };
    return made.file;
  };
}
