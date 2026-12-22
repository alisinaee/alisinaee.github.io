import type { LaneScene, Paint } from './gl/lanes';
import type { RGB } from './gl/stage';
import { brief, SECTIONS } from '../shared/render.js';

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

/** Big lanes: one bold topic each, the same data the section behind it shows. */
function topics(c: any): Record<SectionId, string[]> {
  const groups: string[][] = (c.skills ?? []).map((g: any) => g.items ?? []);
  // Skills go round the groups, so a lane mixes languages, tools and AI work.
  const mixed: string[] = [];
  for (let i = 0; i < 4; i++) for (const g of groups) if (g[i]) mixed.push(g[i]);
  return {
    about: unique([c.profile.role, c.profile.role2]),
    skills: unique([...(c.profile.skills ?? []), ...mixed]),
    experience: unique((c.experience ?? []).map((x: any) => brief(x.company))),
    projects: unique([...(c.projects ?? []).map((x: any) => x.name), ...(c.experience ?? []).map((x: any) => x.name)]),
    contact: unique([c.profile.status, ...(c.contact.links ?? []).map((l: any) => l.label)]),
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
function handful(list: string[], turn: number): string[] {
  if (list.length <= 5) return list.length ? list : [' '];
  const turns = Math.min(3, Math.ceil(list.length / 4));
  return Array.from({ length: 4 }, (_, k) => list[mod(mod(turn, turns) * 4 + k, list.length)]);
}

export function buildScenes(c: any): Scenes {
  const topic = topics(c);
  const note = notes(c);
  const small = (i: number) => (note.length ? note[mod((i - 1) / 2, note.length)] : [' ']);
  const light = c.look.white / 100;
  const dark = c.look.black / 100;
  const black: Paint = { bg: grey(dark, 0.004), fg: grey(light) };
  const white: Paint = { bg: black.fg, fg: black.bg };
  const color = (i: number) => (even(i) ? black : white);

  const home: LaneScene = {
    text: (i) => (even(i) ? handful(topic[SECTIONS[mod(i / 2 + 2, 5)]], Math.floor((i / 2 + 2) / 5)) : small(i)),
    color,
    drift: 1,
  };

  const menu: LaneScene = {
    menu: true,
    text: (i) => (even(i) && Math.abs(i) <= 4 ? [String(c.menu[SECTIONS[i / 2 + 2]] ?? SECTIONS[i / 2 + 2])] : home.text(i)),
    // The five titles are neighbours now, so they take turns: black, white, black, white, black.
    // The lanes around them keep their colours and are only smaller.
    color: (i) => (Math.abs(i) <= 4 ? (mod(i, 4) === 0 ? black : white) : color(i)),
    drift: 0.6,
  };

  // Behind a section every big lane carries that section's topic.
  const section = Object.fromEntries(
    SECTIONS.map((id) => [id, { text: (i: number) => (even(i) ? handful(topic[id], i / 2) : small(i)), color, drift: 0.7 }]),
  ) as Record<SectionId, LaneScene>;

  return { home, menu, section };
}
