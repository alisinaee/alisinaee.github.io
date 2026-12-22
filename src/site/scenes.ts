import { MENU_LANES, type LaneScene, type Paint } from './gl/lanes';
import type { RGB } from './gl/stage';
import type { LaneItem } from './gl/strips';
import { brief, safeUrl, SECTIONS } from '../shared/render.js';

export type SectionId = (typeof SECTIONS)[number];
export type SceneId = 'home' | 'menu' | SectionId;

export interface Scenes {
  home: LaneScene;
  menu: LaneScene;
  section: Record<SectionId, LaneScene>;
}

const grey = (v: number, blue = 0): RGB => [v, v, v + blue];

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

/** Small lanes: name, email, phone and the other facts. */
function notes(c: any): string[][] {
  const address = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return [
    unique([c.profile.name, c.contact.email, c.profile.phone, c.profile.place]),
    unique((c.contact.links ?? []).map((l: any) => address(l.url))),
    unique((c.about.facts ?? []).map((f: any) => (f.value.length > 42 ? brief(f.value) : f.value))),
  ].filter((list) => list.length);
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
  const light = c.look.white / 100;
  const dark = c.look.black / 100;
  const black: Paint = { bg: grey(dark, 0.004), fg: grey(light) };
  const white: Paint = { bg: black.fg, fg: black.bg };
  const color = (i: number) => (even(i) ? black : white);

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
    // The four titles are neighbours now, so they alternate strictly: black, white, black, white.
    // The lanes above and below keep alternating without touching the same colour.
    color: (i) => {
      if (i < -2) return even(i) ? black : white;
      if (i > 4) return even(i) ? white : black;
      return mod(i + 2, 4) === 0 ? black : white;
    },
    drift: 0.6,
  };

  // Behind a section every big lane carries that section's topic.
  const section = Object.fromEntries(
    SECTIONS.map((id) => [id, { text: (i: number) => (even(i) ? handful(topic[id], i / 2) : small(i)), color, drift: 0.7 }]),
  ) as Record<SectionId, LaneScene>;

  return { home, menu, section };
}
