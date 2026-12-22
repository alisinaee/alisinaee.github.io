import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaName } from '../src/shared/media.js';
import { cleanContent } from '../src/shared/schema.js';

export const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Files are written next to their target and moved over it, so a crash never leaves half a file. */
export async function writeSafely(path, data, mode) {
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, data, mode ? { mode } : undefined);
  try {
    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

export class Store {
  constructor(dir = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(rootDir, 'data')) {
    this.dir = dir;
    this.file = join(dir, 'content.json');
    this.media = join(dir, 'media');
    this.backups = join(dir, 'backups');
    this.cache = null;
    this.queue = Promise.resolve();
  }

  /** Reads the content again only when the file has changed. */
  async read() {
    const { mtimeMs, size } = await stat(this.file);
    const stamp = `${mtimeMs}:${size}`;
    if (this.cache?.stamp !== stamp) {
      const text = await readFile(this.file, 'utf8');
      this.cache = { stamp, content: cleanContent(JSON.parse(text)), tag: createHash('sha1').update(text).digest('hex').slice(0, 12) };
    }
    return this.cache;
  }

  /** @param {any} input @param {string} [base] tag the edit started from */
  write(input, base) {
    const job = this.queue.then(async () => {
      const content = cleanContent(input);
      const now = await this.read().catch(() => null);
      if (base && now && base !== now.tag) throw Object.assign(new Error('The content was changed somewhere else since you opened it.'), { status: 409 });
      if (now) await this.backup();
      await writeSafely(this.file, `${JSON.stringify(content, null, 2)}\n`);
      this.cache = null;
      return this.read();
    });
    this.queue = job.catch(() => {});
    return job;
  }

  /** Keeps the last 20 versions. */
  async backup() {
    await mkdir(this.backups, { recursive: true });
    const name = `content-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    await writeFile(join(this.backups, name), await readFile(this.file));
    const all = (await readdir(this.backups)).filter((f) => /^content-.*\.json$/.test(f)).sort();
    await Promise.all(all.slice(0, -20).map((f) => rm(join(this.backups, f), { force: true })));
  }

  /** @param {Buffer} data @param {string} name */
  async addMedia(data, name) {
    const file = await mediaName(data, name);
    await mkdir(this.media, { recursive: true });
    await writeSafely(join(this.media, file), data);
    return `/media/${file}`;
  }
}
