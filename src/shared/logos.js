// The real marks of app stores and sites, in their real colours. Each one is drawn a single
// time in a hidden sheet at the start of the page; the places that show it only point there.

/** @param {string} fill */
const plate = (fill) => `<rect width="24" height="24" rx="5.6" fill="${fill}"/>`;
/** From top to bottom, or to another corner. @param {string} id @param {string[]} colours @param {string} [to] */
const blend = (id, colours, to = 'x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${to}>${colours.map((c, i) => `<stop offset="${i / (colours.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;

/** The first one that fits wins, so the stores come before the sites. @type {{ name: string, is: RegExp, art: string, box?: string }[]} */
const LOGOS = [
  {
    name: 'bazaar',
    is: /(^|[^b])bazaa?r|بازار/,
    art: `${blend('c-bazaar', ['#a2dd00', '#5bbf21', '#009b4d'])}<path fill="url(#c-bazaar)" d="M7.3 6.95C8.5 4.2 9.5 1.2 12 1.2s3.5 3 4.7 5.75c2.1.3 4 .8 5.7 1.45-.3 4-.9 7.3-2.3 9.9-1.6 2.9-4.6 4.5-8.1 4.5s-6.5-1.6-8.1-4.5c-1.4-2.6-2-5.9-2.3-9.9 1.7-.65 3.6-1.15 5.7-1.45Zm2.1-.15c1.7-.1 3.5-.1 5.2 0C13.8 4.8 13.2 3.1 12 3.1S10.2 4.8 9.4 6.8Z"/>`,
  },
  {
    name: 'myket',
    is: /myket|مایکت/,
    art: '<circle cx="12" cy="12" r="12" fill="#0095eb"/><path fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" d="M5.5 15.4v-4.6a3.23 3.23 0 0 1 6.46 0v3.7M11.96 10.8a3.23 3.23 0 0 1 6.46 0v4.6"/><path fill="#fff" d="M8.5 16.9c2 1.45 5 1.45 7 0-1.1 2.5-5.9 2.5-7 0Z"/>',
  },
  {
    name: 'google-play',
    is: /google\s*play|play\s*store|play\.google|گوگل\s*پلی/,
    box: '-1.7 0 32 32',
    art: '<path fill="#ea4335" d="M13.54 15.28.12 29.34a3.66 3.66 0 0 0 5.33 2.16l15.1-8.6Z"/><path fill="#fbbc04" d="m27.11 12.89-6.53-3.74-7.35 6.45 7.38 7.28 6.48-3.7a3.54 3.54 0 0 0 1.5-4.79 3.62 3.62 0 0 0-1.5-1.5Z"/><path fill="#4285f4" d="M.12 2.66a3.57 3.57 0 0 0-.12.92v24.84a3.57 3.57 0 0 0 .12.92L14 15.64Z"/><path fill="#34a853" d="m13.64 16 6.94-6.85L5.5.51A3.73 3.73 0 0 0 3.63 0 3.64 3.64 0 0 0 .12 2.65Z"/>',
  },
  {
    name: 'app-store',
    is: /app\s*store(?!\.itips)|apps\.apple|testflight/,
    art: `${blend('c-app-store', ['#1ac4fb', '#2072f3'])}${plate('url(#c-app-store)')}<path fill="none" stroke="#fff" stroke-width="2.14" stroke-linecap="round" d="M13.46 5.19 8.16 14.4M10.62 5.19l1.28 2.22"/><path fill="#fff" d="M13.6 8.3 19.1 17.77a1.07 1.07 0 0 1-1.86 1.07L13.04 11.6c-.5-1.1-.3-2.3.56-3.3ZM4.53 13.74h8.6c1 0 1.7.9 1.25 2.14H4.53a1.07 1.07 0 0 1 0-2.14ZM16.78 13.74h2.77a1.07 1.07 0 0 1 0 2.14h-1.53ZM5.74 16.47c.8-.2 1.6 0 2.18.52l-1.08 1.86a1.07 1.07 0 0 1-1.85-1.07Z"/>`,
  },
  {
    name: 'sibapp',
    is: /sib\s*app|سیب\s*اپ/,
    art: `${plate('#0344ff')}<path fill="#fff" fill-rule="evenodd" d="M8.85 7.26h6.18a3 3 0 0 1 3 3v6.14a3 3 0 0 1-3 3H8.85a3 3 0 0 1-3-3v-6.14a3 3 0 0 1 3-3Zm1.1 2.69a1.4 1.4 0 0 0-1.4 1.4v3.99a1.4 1.4 0 0 0 1.4 1.4h3.99a1.4 1.4 0 0 0 1.4-1.4v-3.99a1.4 1.4 0 0 0-1.4-1.4ZM11.5 6.2c0-2.2 1.5-3.6 4.2-3.5 0 2.4-1.6 3.7-4.2 3.5Z"/>`,
  },
  {
    name: 'sibche',
    is: /sibche|سیبچه/,
    art: `${blend('c-sibche', ['#19abf0', '#1e4ff0'])}${plate('url(#c-sibche)')}<path fill="#fff" d="M16.58 17.78A6.3 6.3 0 1 0 15.16 19.3l-1.42-2.94a2.95 2.95 0 1 1 1.21-2.51c0 1.6.4 2.7 1.63 3.93ZM11.9 6.65c.6-2.05 2.4-3.35 5-3.05-.6 2.1-2.5 3.4-5 3.05Z"/>`,
  },
  {
    name: 'linkedin',
    is: /linkedin/,
    art: `${plate('#0a66c2')}<path fill="#fff" d="M18.76 18.76h-2.84v-4.45c0-1.06-.02-2.43-1.48-2.43s-1.71 1.16-1.71 2.35v4.53H9.88V9.6h2.73v1.25h.04a3 3 0 0 1 2.7-1.48c2.88 0 3.41 1.9 3.41 4.36ZM6.67 8.35a1.65 1.65 0 1 1 0-3.3 1.65 1.65 0 0 1 0 3.3Zm1.43 10.41H5.24V9.6H8.1Z"/>`,
  },
  {
    // Its mark is one colour, so it takes the colour of the text next to it.
    name: 'github',
    // A site that is hosted there has its own face.
    is: /github(?!\.io)/,
    art: '<path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/>',
  },
  {
    name: 'pub',
    is: /pub\.dev/,
    art: `${plate('#0175c2')}<path fill="#fff" transform="translate(4 4) scale(.6667)" d="M4.105 4.105S9.158 1.58 11.684.316a3.079 3.079 0 0 1 1.481-.315c.766.047 1.677.788 1.677.788L24 9.948v9.789h-4.263V24H9.789l-9-9C.303 14.5 0 13.795 0 13.105c0-.319.18-.818.316-1.105l3.789-7.895Zm.679.679v11.787c.002.543.021 1.024.498 1.508L10.204 23h8.533v-4.263L4.784 4.784Zm12.055-.678c-.899-.896-1.809-1.78-2.74-2.643-.302-.267-.567-.468-1.07-.462-.37.014-.87.195-.87.195L6.341 4.105l10.498.001Z"/>`,
  },
  {
    name: 'telegram',
    is: /\/\/t\.me\/|\btelegram\b/,
    art: `${blend('c-telegram', ['#37bbfe', '#007dbb'])}${plate('url(#c-telegram)')}<path fill="#fff" d="M16.9 7.2c.1 0 .32.03.47.14.1.09.15.2.17.33.02.09.04.3.02.47-.18 1.9-.96 6.5-1.36 8.63-.17.9-.5 1.2-.82 1.23-.7.06-1.23-.46-1.9-.9-1.06-.7-1.65-1.13-2.68-1.8-1.19-.79-.42-1.22.26-1.92.18-.18 3.24-2.97 3.3-3.22.01-.04.02-.16-.05-.22-.07-.06-.18-.04-.25-.02-.11.02-1.8 1.14-5.07 3.34-.48.33-.91.49-1.3.48-.43-.01-1.25-.24-1.86-.44-.75-.24-1.35-.37-1.3-.79.03-.22.33-.44.9-.66 3.5-1.53 5.83-2.53 7-3.02 3.33-1.38 4.02-1.62 4.47-1.63Z"/>`,
  },
  {
    name: 'phone',
    is: /\btel:|\bphone\b/,
    art: `${blend('c-phone', ['#5fdd72', '#23b83c'])}${plate('url(#c-phone)')}<path fill="#fff" d="M7.7 5.2h1.9c.4 0 .75.25.9.6l.95 2.35c.15.4.05.85-.3 1.1l-1.2.95a9.7 9.7 0 0 0 3.85 3.85l.95-1.2c.25-.35.7-.45 1.1-.3l2.35.95c.35.15.6.5.6.9v1.9c0 1.25-1 2.2-2.2 2.1C10.5 18 6 13.5 5.6 7.4 5.5 6.2 6.45 5.2 7.7 5.2Z"/>`,
  },
  {
    name: 'mail',
    is: /mailto:|\be-?mail\b/,
    art: `${blend('c-mail', ['#1fb6ff', '#1b6ff5'])}${plate('url(#c-mail)')}<path fill="#fff" d="M4.7 7.3c.3-.2.7-.3 1.1-.3h12.4c.4 0 .8.1 1.1.3l-6.35 5.5c-.55.45-1.35.45-1.9 0ZM4 8.4l4.7 4.05L4 16.5V8.4Zm16 0v8.1l-4.7-4.05ZM9.7 13.3l.4.35c1.1.95 2.7.95 3.8 0l.4-.35 4.8 4.2c-.25.15-.55.2-.9.2H5.8c-.35 0-.65-.05-.9-.2Z"/>`,
  },
  {
    name: 'pdf',
    is: /r[eé]sum[eé]|\bcv\b|\.pdf/,
    art: `${blend('c-pdf', ['#ff5a4f', '#e02a21'])}${plate('url(#c-pdf)')}<path fill="#fff" d="M8.3 4.5h4.7v3.6c0 .8.6 1.4 1.4 1.4H18v8.4c0 .9-.7 1.6-1.6 1.6H8.3c-.9 0-1.6-.7-1.6-1.6V6.1c0-.9.7-1.6 1.6-1.6Zm6 .3 3.4 3.4h-3.1a.3.3 0 0 1-.3-.3Z"/><path stroke="#e8382f" stroke-width="1.3" stroke-linecap="round" d="M9.4 12.7h5.9M9.4 15.7h3.9"/>`,
  },
  {
    // for a store without a mark of its own
    name: 'store',
    is: /(?!)/,
    art: `${blend('c-store', ['#8e8e93', '#636366'])}${plate('url(#c-store)')}<path fill="#fff" d="M7 9.2h10l-.6 7.6c-.05.7-.6 1.2-1.3 1.2H8.9c-.7 0-1.25-.5-1.3-1.2Z"/><path fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" d="M9.5 9V8a2.5 2.5 0 0 1 5 0v1"/>`,
  },
];

/** The mark that belongs to a name or an address, or nothing. @param {...unknown} about */
export const logoOf = (...about) => {
  const text = about.map((v) => String(v ?? '').normalize('NFC').toLowerCase()).join(' ');
  return LOGOS.find((l) => l.is.test(text))?.name ?? '';
};

/** @param {string} name @param {string} [cls] */
export const logo = (name, cls = '') => (name ? `<svg class="logo${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#logo-${name}"/></svg>` : '');

/** All marks, once. */
export const logoSheet = () =>
  `<svg class="logo-sheet" width="0" height="0" aria-hidden="true">${LOGOS.map((l) => `<symbol id="logo-${l.name}" viewBox="${l.box ?? '0 0 24 24'}">${l.art}</symbol>`).join('')}</svg>`;
