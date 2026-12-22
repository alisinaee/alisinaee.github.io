import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { writeSafely } from './store.js';

const derive = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DAYS = 14;
export const MIN_PASSWORD = 10;

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
const fail = (status, message, extra) => Object.assign(new Error(message), { status, ...extra });

/**
 * One password, stored as a salted scrypt hash. A session is a signed cookie;
 * changing the password also changes the signing secret, which ends every session.
 */
export class Auth {
  constructor(dir) {
    this.file = join(dir, '.auth.json');
    /** One-time code for choosing the first password, printed in the terminal only. */
    this.setupCode = randomBytes(12).toString('base64url');
    this.tries = new Map();
    this.working = 0;
  }

  async load() {
    try {
      this.record = JSON.parse(await readFile(this.file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      this.record = null;
    }
    return this.record;
  }

  async needsSetup() {
    return !(await this.load());
  }

  async setPassword(password) {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw fail(400, `Use at least ${MIN_PASSWORD} characters.`);
    if (password.length > 200) throw fail(400, 'That password is too long.');
    const salt = randomBytes(16);
    const hash = await derive(password.normalize('NFKC'), salt, 64, COST);
    await mkdir(dirname(this.file), { recursive: true });
    this.record = { salt: salt.toString('base64'), hash: hash.toString('base64'), secret: randomBytes(32).toString('base64') };
    await writeSafely(this.file, JSON.stringify(this.record), 0o600);
    this.setupCode = randomBytes(12).toString('base64url');
  }

  async setup(code, password, ip) {
    if (!(await this.needsSetup())) throw fail(409, 'A password is already set.');
    this.gate(ip);
    if (!same(code ?? '', this.setupCode)) {
      this.missed(ip);
      throw fail(403, 'This setup link is not valid any more. Open the newest one from the terminal.');
    }
    await this.setPassword(password);
    this.tries.delete(ip);
  }

  async check(password, ip) {
    if (await this.needsSetup()) throw fail(409, 'No password is set yet.');
    this.gate(ip);
    // Hashing is slow on purpose; a few at a time is plenty for one owner.
    if (this.working >= 4) throw fail(429, 'Too many attempts. Try again in a moment.', { retry: 5 });
    this.working++;
    let ok = false;
    try {
      const want = Buffer.from(this.record.hash, 'base64');
      const got = await derive(String(password ?? '').slice(0, 200).normalize('NFKC'), Buffer.from(this.record.salt, 'base64'), want.length, COST);
      ok = timingSafeEqual(want, got);
    } finally {
      this.working--;
    }
    if (!ok) {
      this.missed(ip);
      throw fail(401, 'Wrong password.');
    }
    this.tries.delete(ip);
  }

  /** After five misses each further one doubles the wait, up to 15 minutes. */
  gate(ip) {
    const t = this.tries.get(ip);
    const left = t ? Math.ceil((t.until - Date.now()) / 1000) : 0;
    if (left > 0) throw fail(429, `Too many attempts. Try again in ${left} seconds.`, { retry: left });
  }

  missed(ip) {
    if (this.tries.size > 5000) this.tries.clear();
    const n = (this.tries.get(ip)?.n ?? 0) + 1;
    this.tries.set(ip, { n, until: n < 5 ? 0 : Date.now() + Math.min(900, 15 * 2 ** (n - 5)) * 1000 });
  }

  sign(payload) {
    return createHmac('sha256', Buffer.from(this.record.secret, 'base64')).update(payload).digest('base64url');
  }

  cookie(secure) {
    const payload = `${Date.now() + DAYS * 864e5}.${randomBytes(9).toString('base64url')}`;
    return `session=${payload}.${this.sign(payload)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DAYS * 86400}${secure ? '; Secure' : ''}`;
  }

  async signedIn(req) {
    const value = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    if (!value || !(await this.load())) return false;
    const [until, nonce, sig] = value.split('.');
    return Boolean(sig) && Number(until) > Date.now() && same(sig, this.sign(`${until}.${nonce}`));
  }
}

export const endCookie = 'session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0';
