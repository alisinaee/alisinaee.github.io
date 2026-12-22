import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { dropLook, keepLook, readKept } from '../src/shared/kept.js';
import { cleanLook } from '../src/shared/schema.js';
import { writeSafely } from './store.js';

const read = async (file) => {
  const text = await readFile(file, 'utf8').catch((err) => {
    if (err.code === 'ENOENT') return 'null';
    throw err;
  });
  return JSON.parse(text);
};
const write = (file, data) => writeSafely(file, `${JSON.stringify(data, null, 2)}\n`);

/**
 * What the playground remembers besides the look of the site: the looks somebody kept, and
 * the one that is being tried on the test page. The site itself never reads these files.
 */
export class Looks {
  constructor(store) {
    this.store = store;
    this.file = join(store.dir, 'looks.json');
    this.draftFile = join(store.dir, 'look-draft.json');
    this.queue = Promise.resolve();
  }

  /** One change after the other, so two open tabs never undo each other's work. */
  turn(work) {
    const job = this.queue.then(work);
    this.queue = job.catch(() => {});
    return job;
  }

  change(edit) {
    return this.turn(async () => {
      const kept = edit(await this.kept());
      await write(this.file, kept);
      return kept;
    });
  }

  async kept() {
    return readKept(await read(this.file));
  }

  keep(look) {
    return this.change((kept) => keepLook(kept, look));
  }

  drop(name) {
    return this.change((kept) => dropLook(kept, name));
  }

  /** The look being tried. It no longer counts once the site has got another look. */
  async draft() {
    const [draft, { content }] = await Promise.all([read(this.draftFile), this.store.read()]);
    return draft?.look && draft.from && isDeepStrictEqual(cleanLook(draft.from), content.look) ? cleanLook(draft.look) : null;
  }

  setDraft(look) {
    return this.turn(async () => {
      const { content } = await this.store.read();
      await write(this.draftFile, { look: cleanLook(look), from: content.look });
    });
  }
}
