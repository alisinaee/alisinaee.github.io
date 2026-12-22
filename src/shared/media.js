// Pictures and PDFs: which ones the site accepts, and the name they get. The server and the
// admin panel on GitHub Pages both use this, so a file has the same address either way.

/** @param {Uint8Array} b @param {number} from @param {number} to */
const chars = (b, from, to) => String.fromCharCode(...b.subarray(from, to));

/** Recognised by their first bytes and not by their name. */
const KINDS = [
  { ext: 'png', type: 'image/png', test: (/** @type {Uint8Array} */ b) => chars(b, 0, 8) === '\x89PNG\r\n\x1a\n' },
  { ext: 'jpg', type: 'image/jpeg', test: (/** @type {Uint8Array} */ b) => chars(b, 0, 3) === '\xff\xd8\xff' },
  { ext: 'webp', type: 'image/webp', test: (/** @type {Uint8Array} */ b) => chars(b, 0, 4) === 'RIFF' && chars(b, 8, 12) === 'WEBP' },
  { ext: 'pdf', type: 'application/pdf', test: (/** @type {Uint8Array} */ b) => chars(b, 0, 5) === '%PDF-' },
];

/** @param {string} name */
export const mediaType = (name) => KINDS.find((k) => name.toLowerCase().endsWith(`.${k.ext}`) || (k.ext === 'jpg' && /\.jpeg$/i.test(name)))?.type;

/** "My Photo (1).gif" that holds a PNG becomes "My-Photo-1-1a2b3c4d.png". @param {Uint8Array} data @param {string} name */
export async function mediaName(data, name) {
  const kind = KINDS.find((k) => k.test(data));
  if (!kind) throw Object.assign(new Error('Use a PNG, JPEG or WebP image, or a PDF.'), { status: 415 });
  const stem = String(name ?? '').replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 40) || 'file';
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', /** @type {BufferSource} */ (data)));
  return `${stem}-${[...hash.subarray(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')}.${kind.ext}`;
}
