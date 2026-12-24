import { counterAt, EVENTS, GA_SCRIPT, shortUrl } from './counter.js';

// Tells the counter of the owner that somebody is here, and what they open. The counter itself
// takes care that one person counts once. When a GA4 Measurement ID is set, events go there too.

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export interface Counter {
  /** Somebody looks at a page. */
  page: (path: string) => void;
  happens: (what: keyof typeof EVENTS) => void;
}

/** Whoever signed in to the admin panel in this browser is the owner. */
const isOwner = () => {
  try {
    return [localStorage, sessionStorage].some((store) => Object.keys(store).some((key) => /^(?:skipgc$|admin-|demo-|github-token)/.test(key)));
  } catch {
    // This browser keeps nothing, so nobody could sign in with it.
    return false;
  }
};
/** Previews, programs, copies of the site somewhere else and the owner are no visitors. */
const isVisitor = (home: string) => {
  const here = home ? new URL(home).host === location.host : !/^(?:localhost|127\.|\[)/.test(location.hostname);
  return here && !navigator.webdriver && !new URLSearchParams(location.search).has('preview') && !isOwner();
};

/** Who sent the visitor. A link with ?ref=acme says it itself, so the owner can see if somebody opened it. */
const sender = () => {
  const say = new URLSearchParams(location.search);
  const from = say.get('ref') ?? say.get('utm_source');
  return from ?? (document.referrer.startsWith(location.origin) ? '' : document.referrer);
};

/** Initializes Google Analytics 4 without inline scripts, so the strict CSP stays clean. */
function startGa(raw: string) {
  const id = raw.trim().toUpperCase();
  if (!/^G-[A-Z0-9]{6,20}$/.test(id)) return null;
  if (!window.gtag) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      // GA4 expects the Arguments object in dataLayer.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', id, { send_page_view: false });
    if (!document.querySelector(`script[src^="${GA_SCRIPT}/gtag/js"]`)) {
      const s = document.createElement('script');
      s.async = true;
      s.src = `${GA_SCRIPT}/gtag/js?id=${encodeURIComponent(id)}`;
      document.head.append(s);
    }
  }
  return window.gtag;
}

/** `within` is for a page inside of the site: the site counts the visit, and this page only what is clicked in it. */
export function counter(site: { counter?: string; ga?: string; url?: string }, within = false): Counter {
  const hasGc = Boolean(site.counter);
  const hasGa = Boolean(site.ga);
  if ((!hasGc && !hasGa) || !isVisitor(site.url ?? '')) return { page() {}, happens() {} };
  const ga = hasGa ? startGa(site.ga!) : null;
  const to = hasGc ? `${counterAt(site.counter!)}/count?` : '';
  const told = new Set<string>();
  const gaEvent = (what: string, title: string) => {
    if (!ga) return;
    if (what === 'pdf') ga('event', 'file_download', { file_name: title || 'resume.pdf', file_extension: 'pdf' });
    else if (what === 'email' || what === 'phone') ga('event', 'contact_click', { method: what });
    else if (what.startsWith('link/')) ga('event', 'outbound_click', { link_url: what.slice(5), link_text: title });
    else if (what === 'stay/30s' || what === 'stay/2min') ga('event', 'engaged_read', { duration: what.slice(5) });
    else if (what === 'menu') ga('event', 'open_menu');
  };
  const tell = (path: string, title: string, more: Record<string, string> = {}) => {
    if (told.has(path)) return;
    told.add(path);
    if (to) navigator.sendBeacon(to + new URLSearchParams({ p: path, t: title, s: String(screen.width), b: '0', ...more, rnd: Math.random().toString(36).slice(2, 7) }));
  };
  const happens = (what: string, title: string = EVENTS[what as keyof typeof EVENTS], more = {}) => {
    const first = !told.has(what);
    tell(what, title, { e: 'true', ...more });
    if (first) gaEvent(what, title);
  };

  const clicked = (e: MouseEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    // The middle button opens a link too, and the right one only its menu.
    if (!a || (e.type === 'auxclick' && e.button !== 1)) return;
    if (a.protocol === 'mailto:') happens('email');
    else if (a.protocol === 'tel:') happens('phone');
    else if (/\.pdf$/i.test(a.pathname)) happens('pdf');
    else if (a.origin !== location.origin && /^https?:$/.test(a.protocol)) happens(`link/${shortUrl(a.href)}`, a.textContent!.replace(/\s+/g, ' ').trim().slice(0, 80));
  };
  // Before all others, because some of them stop the event.
  for (const type of ['click', 'auxclick'] as const) document.addEventListener(type, clicked, { capture: true });
  if (within) return { page() {}, happens };

  const from = sender();
  happens('visit', undefined, { r: from });
  // Only the time that somebody can see the site.
  let seen = 0;
  const clock = window.setInterval(() => {
    if (document.hidden) return;
    seen += 5;
    if (seen === 30) happens('stay/30s');
    if (seen < 120) return;
    happens('stay/2min');
    clearInterval(clock);
  }, 5000);

  let soon = 0;
  return {
    // Whoever only passes by with the arrow keys does not read it.
    page(path) {
      clearTimeout(soon);
      const clean = path.replace(/(?<=.)\/$/, '');
      soon = window.setTimeout(() => {
        tell(clean, document.title, { r: from });
        if (ga) ga('event', 'page_view', { page_path: clean, page_title: document.title, page_location: location.href });
      }, 1000);
    },
    happens,
  };
}
