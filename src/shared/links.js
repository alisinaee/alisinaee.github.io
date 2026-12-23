// What belongs together: skills and the work they were used in, stores and the apps in them, and
// names in a text and their pages. So everything that has a page or a section can lead there.

export const SECTIONS = /** @type {const} */ (['about', 'skills', 'experience', 'contact']);

/** Experience jobs and open-source projects together, in one list. @param {any} c */
export const workItems = (c) => [
  ...(c.experience ?? []).map((/** @type {any} */ x) => ({ ...x, kind: 'experience' })),
  ...(c.projects ?? []).map((/** @type {any} */ x) => ({ ...x, kind: 'project' })),
];

/** @param {string} name */
export const slug = (name) =>
  String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'item';

/** One address for every entry of a list; a second "Freelance" becomes "freelance-2". @param {{ name: string }[]} items @returns {string[]} */
export const slugs = (items) => {
  /** @type {Set<string>} */
  const used = new Set();
  return (items ?? []).map((x) => {
    const base = slug(x.name);
    let s = base;
    for (let n = 2; used.has(s); n++) s = `${base}-${n}`;
    used.add(s);
    return s;
  });
};

/** A group of packages, where every name leads to pub.dev. @param {{ name: string }} group */
export const isPackages = (group) => /packag|librar|pub\.dev/i.test(group.name);

/** The address on the site of a part of the simple page: "skills" is "/skills/", "tobank" is "/experience/tobank/". @param {string | null | undefined} part */
export const onSite = (part) => (!part || part === 'top' ? '/' : SECTIONS.includes(part) ? `/${part}/` : `/experience/${encodeURIComponent(part)}/`);

/** Where a name stands in a text, as a word of its own. -1 when it does not. @param {string} text @param {string} name */
export const placeOf = (text, name) => text.search(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u'));

/** Two names for one thing. @type {Record<string, string>} */
const SAME = { ble: 'bluetooth low energy', 'flutter blue plus': 'bluetooth low energy', 'flutter bloc': 'bloc', sdui: 'server driven ui', js: 'javascript', ts: 'typescript' };
/** Small letters, one space between words, and no plurals. @param {string} text */
const plain = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.+#]+|\.(?!\p{L})/gu, ' ')
    .replace(/(?<=[a-z]{3})s\b/g, '')
    .trim();
/**
 * The names in a text about a skill, as they are compared: "BLoC and Cubit" is "bloc" and "cubit",
 * "Server-driven UI (STAC)" is "server driven ui" and "stac", and "MCP servers" is "mcp server".
 * The name of a package like "go_router" only counts as a whole.
 * @param {string} text @returns {{ name: string, whole: boolean }[]}
 */
const namesIn = (text) =>
  String(text ?? '')
    .toLowerCase()
    // "Riverpod with hooks" is about Riverpod.
    .replace(/\s+with\s.*$/, '')
    .split(/\s*[,/()]\s*|\s+and\s+/)
    .filter(Boolean)
    .map((part) => {
      const name = plain(part);
      return { name: SAME[name] ?? name, whole: part.includes('_') };
    });
const holds = (/** @type {string} */ long, /** @type {string} */ short) => ` ${long} `.includes(` ${short} `);
/** 2 when two texts name the same skill, 1 when one of them is a part of the other ("MCP" and "MCP servers"), else 0. @param {string} a @param {string} b */
const alike = (a, b) => {
  let most = 0;
  for (const x of namesIn(a))
    for (const y of namesIn(b)) {
      if (x.name === y.name) return 2;
      if (!x.whole && !y.whole && (holds(x.name, y.name) || holds(y.name, x.name))) most = 1;
    }
  return most;
};

/**
 * @typedef {{ key: string, x: any, words: string[] }} Use an entry of Work, and what it uses of a group of skills
 * @typedef {ReturnType<typeof connect>} Links
 * @type {WeakMap<object, any>}
 */
const known = new WeakMap();

/** Everything that is connected in a résumé. It is worked out once for each content. @param {any} c */
export const linksOf = (c) => {
  if (!known.has(c)) known.set(c, connect(c));
  return /** @type {Links} */ (known.get(c));
};

/** @param {any} c */
function connect(c) {
  const work = workItems(c);
  const keys = slugs(work);
  /** @type {any[]} */
  const groups = c.skills ?? [];
  const groupKeys = slugs(groups);
  const skills = groups.flatMap((g, at) => (g.items ?? []).map((/** @type {string} */ text) => ({ text, at, size: g.items.length })));

  /** The skills that a word stands for: the same name if there is one, else those it is a part of. @param {string} word */
  const skillsLike = (word) => {
    const list = skills.map((s) => ({ ...s, how: alike(s.text, word) })).filter((s) => s.how);
    const best = Math.max(0, ...list.map((s) => s.how));
    return list.filter((s) => s.how === best);
  };
  /** @type {Map<string, Set<string>>} what every entry of Work uses, by the text of the skill */
  const uses = new Map(keys.map((key) => [key, new Set()]));
  work.forEach((x, i) => {
    for (const word of x.stack ?? []) for (const s of skillsLike(word)) /** @type {Set<string>} */ (uses.get(keys[i])).add(s.text);
  });

  /** Where a skill was used. @param {string} text */
  const usedIn = (text) => keys.filter((key) => uses.get(key)?.has(text));
  /** The address of the entry with this name. @param {string} name */
  const entry = (name) => {
    const at = work.findIndex((x) => namesIn(x.name).some((a) => namesIn(name).some((b) => a.name === b.name)));
    return at < 0 ? '' : `/experience/${keys[at]}`;
  };
  /** The group of skills that a word belongs to. When it is in several, the smallest says most about it. @param {string} word */
  const group = (word) => {
    const named = (/** @type {number} */ how) => groups.findIndex((g) => alike(g.name, word) >= how);
    const [first] = skillsLike(word).sort((a, b) => a.size - b.size);
    const at = first?.how === 2 ? first.at : [named(2), first?.at ?? -1, named(1)].find((n) => n >= 0);
    return at === undefined ? '' : `/skills/${groupKeys[at]}`;
  };

  /** The group of skills that a text is mostly about. @param {string} text */
  const topic = (text) => {
    const said = plain(text)
      .split(' ')
      .map((word) => SAME[word] ?? word)
      .join(' ');
    const count = (/** @type {string} */ t) => namesIn(t).filter((n) => !n.whole && holds(said, n.name)).length;
    const marks = groups.map((g) => count(g.name) * 2 + (g.items ?? []).filter(count).length);
    const most = Math.max(0, ...marks);
    return most ? `/skills/${groupKeys[marks.indexOf(most)]}` : '';
  };

  return {
    entry,
    group,
    usedIn,
    topic,
    /** Where a point about the owner leads: to the first work it names, to the contact when it is about an order, else to the skills it is about. @param {string} text */
    about(text) {
      const named = work
        .map((x, i) => ({ at: placeOf(text, String(x.name)), size: String(x.name).length, url: `/experience/${keys[i]}` }))
        .filter((x) => x.at >= 0)
        // "ToBank SDUI" is not "ToBank".
        .sort((a, b) => a.at - b.at || b.size - a.size);
      return named[0]?.url ?? (/freelanc|contract/i.test(text) ? '/contact' : topic(text));
    },
    /** The page of an app in a store. Without one it is the list of all apps there, when there are more. @param {any} m */
    market: (m) => (m.url || work.filter((x) => (x.markets ?? []).some((/** @type {any} */ o) => slug(o.store) === slug(m.store))).length < 2 ? m.url : storeLink(m.store)),
    /** All entries of Work that use something of a group of skills. @param {any} g @returns {Use[]} */
    usersOf: (g) =>
      work
        .map((x, i) => ({ key: keys[i], x, words: (x.stack ?? []).filter((/** @type {string} */ word) => skillsLike(word).some((s) => groups[s.at] === g)) }))
        .filter((u) => u.words.length),
    /**
     * Where a skill leads: to its own entry in Work, for a package to its page, else to the work it
     * was used in. A skill without any of them has no link.
     * @param {any} g its group @param {string} text
     */
    skill(g, text) {
      const own = entry(text);
      if (own) return { url: own, count: 0 };
      const name = text.replace(/\s*\(.*?\)/g, '').trim().toLowerCase().replace(/\s+/g, '_');
      if (isPackages(g) && /^[a-z][a-z0-9_]*$/.test(name)) return { url: `https://pub.dev/packages/${name}`, count: 0 };
      const count = usedIn(text).length;
      return { url: count ? `/experience?with=${slug(text)}` : '', count };
    },
    /** Names that a text can mention, with their pages: the longest first, so "ToBank SDUI" is not taken for "ToBank". */
    names: [
      ...work.map((x, i) => ({ name: String(x.name), url: `/experience/${keys[i]}` })),
      ...(c.contact?.links ?? []).map((/** @type {any} */ l) => ({ name: String(l.label), url: String(l.url) })),
    ]
      .filter((n) => n.name.length > 2)
      .sort((a, b) => b.name.length - a.name.length),
    /**
     * The part of Work that an address like ?store=google-play or ?with=bloc asks for: what it is
     * about, and the entries. Null when it asks for nothing that is there.
     * @param {string} search
     */
    only(search) {
      const ask = new URLSearchParams(search);
      const store = ask.get('store');
      const skill = ask.get('with');
      if (store) {
        const at = keys.filter((_, i) => (work[i].markets ?? []).some((/** @type {any} */ m) => slug(m.store) === store));
        const name = work.flatMap((x) => x.markets ?? []).find((m) => slug(m.store) === store)?.store;
        return at.length ? { kind: 'store', key: store, name: String(name), entries: at } : null;
      }
      const text = skill && skills.find((s) => slug(s.text) === skill)?.text;
      const at = text ? usedIn(text) : [];
      return at.length ? { kind: 'with', key: String(skill), name: String(text), entries: at } : null;
    },
  };
}

/** The apps in a store, as an address. @param {string} store */
export const storeLink = (store) => `/experience?store=${slug(store)}`;

/** The first place in a text like "Tehran, Iran, working remotely", for a map. Work from anywhere has none. @param {string} label @param {string} value */
export const mapLink = (label, value) => {
  if (!/locat|place|city/i.test(label)) return '';
  const place = String(value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !/remot|anywhere|worldwide|hybrid|on.?site/i.test(part))
    .join(', ');
  return place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` : '';
};
/** Where a fact leads. @param {string} label @param {string} value */
export const factLink = (label, value) => mapLink(label, value) || (/experienc/i.test(label) ? '/experience' : '');
