import { MENU_LANES, type LaneScene, type Paint } from './gl/lanes';
import type { RGB } from './gl/stage';
import type { LaneItem } from './gl/strips';
import { factLink, linksOf, mapLink } from '../shared/links.js';
import { brief, safeUrl, SECTIONS, ways } from '../shared/render.js';

export type SectionId = (typeof SECTIONS)[number];
/** What can be open. The simple page is one of them: it lies over the rows, see sheet.ts. */
export type SceneId = 'home' | 'menu' | 'simple' | SectionId;

export interface Scenes {
  home: LaneScene;
  menu: LaneScene;
  section: Record<SectionId, LaneScene>;
  /** where the texts on the rows lead */
  links: Map<string, string>;
}

const grey = (v: number, blue = 0): RGB => [v, v, v + blue];
const mixRgb = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scaleRgb = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const dimText = (p: Paint, k: number): Paint => ({ bg: p.bg, fg: mixRgb(p.bg, p.fg, k) });
const fadePaint = (p: Paint, to: RGB, k: number): Paint => ({ bg: mixRgb(to, p.bg, k), fg: mixRgb(to, p.fg, k) });
const shadePaint = (p: Paint, k: number): Paint => ({ bg: scaleRgb(p.bg, k), fg: scaleRgb(p.fg, k) });

/** The same rows before their text is there. */
export const empty = (s: LaneScene): LaneScene => ({ ...s, color: (i) => ({ bg: s.color(i).bg, fg: s.color(i).bg, tone: [0, 1] }) });

/** The same rows in one colour and without text, like a sheet of paper. */
export const blank = (s: LaneScene, paper: RGB): LaneScene => ({ ...s, color: () => ({ bg: paper, fg: paper, tone: [0, 1] }) });

/** A black row with white letters, and the other way round. Both are set from 0 to 100. */
const pair = (light: number, dark: number): { black: Paint; white: Paint } => {
  const bg = grey(dark / 100, 0.004);
  const fg = grey(light / 100);
  return { black: { bg, fg }, white: { bg: fg, fg: bg } };
};

const mod = (i: number, n: number) => ((i % n) + n) % n;
const even = (i: number) => i % 2 === 0;
const unique = (list: unknown[]) => [...new Set(list.map((v) => String(v ?? '').trim()).filter(Boolean))];
const uniqueItems = (list: { text: unknown; icon?: unknown }[]): LaneItem[] => {
  const seen = new Set<string>();
  const out: LaneItem[] = [];
  for (const x of list) {
    const text = String(x.text ?? '').trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const icon = safeUrl(x.icon);
    out.push(icon ? { text, icon } : text);
  }
  return out;
};

/** Big lanes: bold topics, including experience and project names with their icons. */
function buildTopics(c: any) {
  const groups: string[][] = (c.skills ?? []).map((g: any) => g.items ?? []);
  // Skills go round the groups, so a lane mixes languages, tools and AI work.
  const mixed: string[] = [];
  for (let i = 0; i < 4; i++) for (const g of groups) if (g[i]) mixed.push(g[i]);
  const expItems = uniqueItems((c.experience ?? []).map((x: any) => ({ text: x.name, icon: x.icon })));
  const projItems = uniqueItems((c.projects ?? []).map((x: any) => ({ text: x.name, icon: x.icon })));
  const work: LaneItem[] = [];
  for (let i = 0; i < Math.max(expItems.length, projItems.length); i++) {
    if (expItems[i]) work.push(expItems[i]);
    if (projItems[i]) work.push(projItems[i]);
  }
  const about = unique([c.profile.role, c.profile.role2]);
  const skills = unique([...(c.profile.skills ?? []), ...mixed]);
  const contact = unique([c.profile.status, ...(c.contact.links ?? []).map((l: any) => l.label)]);
  return {
    homeCycle: [about, skills, expItems, projItems, contact] as LaneItem[][],
    section: {
      about,
      skills,
      experience: work.length ? work : expItems.length ? expItems : projItems,
      contact,
    } as Record<SectionId, LaneItem[]>,
  };
}

const address = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const fact = (f: any): string => (f.value.length > 42 ? brief(f.value) : f.value);

/** Small lanes: name, email, phone and the other facts. */
function notes(c: any): string[][] {
  return [
    unique([c.profile.name, c.contact.email, c.profile.phone, c.profile.place]),
    unique((c.contact.links ?? []).map((l: any) => address(l.url))),
    unique((c.about.facts ?? []).map(fact)),
  ].filter((list) => list.length);
}

/** The texts on the rows lead to the same places as in the boxes. */
function linksFor(c: any): Scenes['links'] {
  const links = linksOf(c);
  const p = c.profile;
  const all = new Map<string, string>();
  const add = (text: unknown, url: string) => {
    const key = String(text ?? '').trim();
    if (key && safeUrl(url) && !all.has(key)) all.set(key, url);
  };
  for (const x of [...(c.experience ?? []), ...(c.projects ?? [])]) add(x.name, links.entry(x.name));
  add(p.name, '/about');
  add(p.role, '/experience');
  add(p.role2, links.group(p.role2 ?? '') || '/experience');
  add(p.status, '/contact');
  add(p.place, mapLink('Location', p.place));
  add(c.contact.email, `mailto:${c.contact.email}`);
  add(p.phone, ways(c).find((w) => w.note === String(p.phone).trim())?.url ?? '');
  for (const l of c.contact.links ?? []) for (const text of [l.label, address(l.url)]) add(text, l.url);
  for (const f of c.about.facts ?? []) add(fact(f), factLink(f.label, f.value) || '/about');
  for (const text of [...(p.skills ?? []), ...(c.skills ?? []).flatMap((g: any) => g.items ?? [])]) add(text, links.entry(text) || links.group(text) || '/skills');
  return all;
}

/** A handful of phrases from a topic. The next lane with the same topic shows the next handful. */
function handful(list: LaneItem[], turn: number): LaneItem[] {
  if (list.length <= 5) return list.length ? list : [' '];
  const turns = Math.min(3, Math.ceil(list.length / 4));
  return Array.from({ length: 4 }, (_, k) => list[mod(mod(turn, turns) * 4 + k, list.length)]);
}

export function buildScenes(c: any): Scenes {
  const { homeCycle, section: topic } = buildTopics(c);
  const note = notes(c);
  const small = (i: number) => (note.length ? note[mod((i - 1) / 2, note.length)] : [' ']);
  const rowDim = (c.look.rowDim ?? 100) / 100;
  const smallDim = (c.look.smallDim ?? 100) / 100;
  const outerFade = (c.look.menuOuterFade ?? 100) / 100;
  const outerShade = (c.look.menuOuterShade ?? 100) / 100;
  const outerStyle = c.look.menuOuterStyle ?? 'alt';
  const menuSpeed = (c.look.menuSpeed ?? 60) / 100;
  const sectionSpeed = (c.look.sectionSpeed ?? 70) / 100;

  const { black, white } = pair(c.look.white, c.look.black);
  const title = pair(c.look.menuWhite, c.look.menuBlack);
  const outerBase = outerStyle === 'light' ? white.bg : black.bg;
  const color = (i: number) => {
    const base = even(i) ? black : white;
    return dimText(base, even(i) ? rowDim : rowDim * smallDim);
  };

  const home: LaneScene = {
    text: (i) => (even(i) ? handful(homeCycle[mod(i / 2 + 2, homeCycle.length)], Math.floor((i / 2 + 2) / homeCycle.length)) : small(i)),
    color,
    drift: 1,
  };

  const menu: LaneScene = {
    menu: true,
    text: (i) => {
      const idx = (MENU_LANES as readonly number[]).indexOf(i);
      if (idx >= 0) return [String(c.menu[SECTIONS[idx]] ?? SECTIONS[idx])];
      return home.text(i);
    },
    // The four titles take turns in the black and white of the menu. The rows around them have their own controls.
    color: (i) => {
      if (i >= -2 && i <= 4) return mod(i + 2, 4) === 0 ? title.black : title.white;
      const base =
        outerStyle === 'dark'
          ? black
          : outerStyle === 'light'
            ? white
            : even(i)
              ? black
              : white;
      const dimmed = dimText(base, even(i) ? rowDim : rowDim * smallDim);
      return { ...fadePaint(shadePaint(dimmed, outerShade), outerBase, outerFade), tone: [outerFade, outerShade] };
    },
    drift: menuSpeed,
  };

  // Behind a section every big lane carries that section's topic.
  const section = Object.fromEntries(
    SECTIONS.map((id) => [id, { text: (i: number) => (even(i) ? handful(topic[id], i / 2) : small(i)), color, drift: sectionSpeed }]),
  ) as Record<SectionId, LaneScene>;

  return { home, menu, section, links: linksFor(c) };
}
