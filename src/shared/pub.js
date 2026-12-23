// How often a package was downloaded from pub.dev. The content has the last known number, the build
// puts a newer one into the pages, and a page asks for the number of this moment when somebody sees it.

export const PUB = 'https://pub.dev';

/** The package of a project, if it has one. @param {any} x */
export const packageOf = (x) => (/^[a-z][a-z0-9_]*$/.test(x?.pub ?? '') ? x.pub : '');
/** The packages of the whole site. @param {any} c @returns {string[]} */
export const packages = (c) => [...new Set((c.projects ?? []).map(packageOf).filter(Boolean))];
/** 1204 is "1,204". @param {number} n */
export const exact = (n) => Number(n).toLocaleString('en-US');
/** Its number, in an element that the newest one can be put into. @param {any} x @param {string} [tag] */
export const loads = (x, tag = 'span') => `<${tag} data-pub="${packageOf(x)}">${exact(x.downloads)}</${tag}>`;

/**
 * Downloads in the last 30 days, as pub.dev counts them. Without an answer it is null.
 * @param {string} name @param {(url: string, o: RequestInit) => Promise<Response>} [get] @returns {Promise<number | null>}
 */
export async function downloadsOf(name, get = fetch) {
  try {
    const res = await get(`${PUB}/api/packages/${name}/score`, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' });
    const n = res.ok ? (await res.json()).downloadCount30Days : null;
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Puts newer numbers into a finished page. @param {string} html @param {Map<string, number | null>} numbers */
export const freshen = (html, numbers) => html.replace(/(<\w+ data-pub="(\w+)">)[\d,]+/g, (all, tag, name) => (numbers.get(name) ? tag + exact(/** @type {number} */ (numbers.get(name))) : all));
