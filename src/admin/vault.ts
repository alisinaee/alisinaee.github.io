// The token of the visitor counter is needed in every browser, but the data of this site is
// public. So it goes online locked with the password of this panel, and every browser in which
// somebody signs in here opens it. It is no strong lock, because everybody can try passwords for
// as long as they want. Such a token must not be able to do more than read numbers.

/** Says that somebody is signed in. Since the token goes online it holds the key for the lock, before that it was "1". */
export const SESSION = 'admin-session';
const ROUNDS = 600_000;

const words = (text: string) => new TextEncoder().encode(text);
const pack = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unpack = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Makes the key from the name and the password. It takes long on purpose, so trying many of them does too. */
export async function keyOf(name: string, password: string): Promise<string> {
  const secret = await crypto.subtle.importKey('raw', words(password), 'PBKDF2', false, ['deriveBits']);
  return pack(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: words(`resume-panel:${name}`), iterations: ROUNDS }, secret, 256)));
}

/** The key of this browser, or nothing when it was signed in before there was one. */
export function panelKey(): string {
  const kept = sessionStorage.getItem(SESSION) ?? localStorage.getItem(SESSION) ?? '';
  return kept.length > 1 ? kept : '';
}

const open = (key: string, use: KeyUsage) => crypto.subtle.importKey('raw', unpack(key), 'AES-GCM', false, [use]);

export async function lock(secret: string, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await open(key, 'encrypt'), words(secret)));
  return pack(new Uint8Array([...iv, ...box]));
}

/** What is in the box, or nothing when it was locked with another password. */
export async function unlock(box: string, key: string): Promise<string> {
  try {
    const all = unpack(box);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await open(key, 'decrypt'), all.slice(12)));
  } catch {
    return '';
  }
}
