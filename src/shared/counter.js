// Visits are counted by GoatCounter. It needs no cookies, and it keeps nothing that tells who
// somebody is. The site writes there (see count.ts), and the admin panel reads there.

/** The address of a counter, by the name that the owner chose for it there. @param {string} name */
export const counterAt = (name) => `https://${name}.goatcounter.com`;
/** The panel may ask any of them, because the owner types the name in there. */
export const ANY_COUNTER = counterAt('*');

/** What Google Analytics 4 needs in the Content-Security-Policy when a Measurement ID is set. */
export const GA_SCRIPT = 'https://www.googletagmanager.com';
export const GA_CONNECT = 'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com';
export const GA_IMG = 'https://*.google-analytics.com https://*.googletagmanager.com';

/** The panel shows the last 7, 30 or 90 days. */
export const RANGES = [7, 30, 90];

/** The same short name for every way to write an address. @param {string} url */
export const shortUrl = (url) => {
  const { host, pathname, search } = new URL(url);
  return `${host.replace(/^www\./, '')}${pathname.replace(/\/$/, '')}${search}`;
};

/** What is counted besides the pages, by the name it has in the counter. A link that leads away is "link/" and its short name. */
export const EVENTS = /** @type {const} */ ({
  visit: 'Came to the site',
  'stay/30s': 'Stayed for 30 seconds',
  'stay/2min': 'Stayed for 2 minutes',
  menu: 'Opened the menu',
  pdf: 'PDF résumé',
  email: 'Email address',
  phone: 'Phone number',
});
