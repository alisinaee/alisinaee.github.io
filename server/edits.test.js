// What the owner changed has to outlive every update of the site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { carry, onTop } from '../src/shared/edits.js';
import { contentHash } from '../src/shared/look.js';
import { cleanContent, cleanLook } from '../src/shared/schema.js';
import { DEFAULT_LOOK, SETTINGS } from '../src/shared/settings.js';
import { sample } from './sample.js';

/** The sample with a change. */
const but = (change, from = sample) => {
  const copy = structuredClone(from);
  change(copy);
  return copy;
};
const names = (list) => list.map((x) => x.name);

describe('edits and updates', () => {
  test('each side keeps what only it changed, and where both did the edits win', () => {
    const mine = but((c) => ((c.profile.role = 'Mine'), (c.profile.status = 'Mine'), (c.contact.links[0].note = '@mine')));
    const now = but((c) => ((c.profile.role = 'Newer'), (c.profile.place = 'Newer'), (c.contact.links[0].url = 'https://example.com/newer'), (c.about.summary = 'Newer')));
    const out = carry(sample, mine, now);
    assert.deepEqual([out.profile.role, out.profile.status, out.profile.place, out.about.summary], ['Mine', 'Mine', 'Newer', 'Newer']);
    assert.deepEqual(out.contact.links, [{ label: 'GitHub', note: '@mine', url: 'https://example.com/newer' }]);
    assert.deepEqual(cleanContent(out), out);
  });

  test('without edits it is the version online, and without an update it is the edits', () => {
    const other = but((c) => (c.projects.reverse(), (c.look.white = 60), (c.skills = [])));
    assert.deepEqual(carry(sample, sample, other), other);
    assert.deepEqual(carry(sample, other, sample), other);
  });

  test('a look that was changed stays as it is in all of its settings', () => {
    const now = but((c) => ((c.look.white = 50), (c.look.blur = 30)));
    assert.deepEqual(carry(sample, but((c) => (c.look.grow = 200)), now).look, { ...sample.look, grow: 200 });
    assert.deepEqual(carry(sample, but((c) => (c.profile.role = 'Mine')), now).look, now.look);
  });

  test('lists: new entries come in at their place, and deleted ones stay deleted', () => {
    const like = (name) => ({ ...sample.projects[0], name });
    const from = but((c) => (c.projects = ['a', 'b', 'c', 'd'].map(like)));
    const after = (mine, now) => names(carry(from, but((c) => (c.projects = mine.map(like)), from), but((c) => (c.projects = now.map(like)), from)).projects).join('');
    assert.equal(after(['a', 'c', 'd'], ['new', 'a', 'b', 'c', 'd']), 'newacd');
    assert.equal(after(['a', 'c', 'd'], ['a', 'b', 'new', 'c', 'd']), 'anewcd');
    assert.equal(after(['a', 'b', 'mine', 'c', 'd'], ['a', 'b', 'c', 'd', 'new']), 'abminecdnew');
    assert.equal(after(['a', 'b', 'c', 'd', 'mine'], ['a', 'b', 'c']), 'abcmine');
    // The order is the one online, until something is moved here.
    assert.equal(after(['a', 'b', 'c', 'd', 'mine'], ['d', 'a', 'b', 'c']), 'dmineabc');
    assert.equal(after(['b', 'a', 'c', 'd'], ['d', 'a', 'new', 'b', 'c']), 'banewcd');
    assert.equal(after(['same'], ['a', 'b', 'c', 'd', 'same']), 'same');
    // An entry that the update takes out stays when it was edited here.
    const edited = but((c) => (c.projects[1].summary = 'Mine'), from);
    assert.deepEqual(names(carry(from, edited, but((c) => c.projects.splice(1, 2), from)).projects), ['a', 'b', 'd']);
  });

  test('what an update adds to an entry is there, also when it was edited in a panel that did not know it', () => {
    const older = (c) => {
      for (const x of c.experience) (delete x.platforms, delete x.details);
      for (const x of c.projects) delete x.start;
      delete c.about.more;
      return c;
    };
    const mine = older(but((c) => ((c.look.white = 60), (c.experience[0].summary = 'Mine'), (c.about.summary = 'Mine'))));
    const now = but((c) => {
      Object.assign(c.experience[0], { platforms: ['iOS'], details: [{ title: 'Security', text: 'Encrypted.' }] });
      c.experience.push({ ...c.experience[0], name: 'New Job' });
      c.projects[0].start = '2026-04';
      c.about.more = [{ title: 'Right now', items: [{ title: 'This', text: 'And that.' }] }];
    });
    const out = onTop({ edits: mine, from: older(structuredClone(sample)) }, now, []);
    assert.equal(out.look.white, 60);
    assert.deepEqual([out.experience[0].summary, out.about.summary], ['Mine', 'Mine']);
    assert.deepEqual([out.experience[0].platforms, out.experience[0].details, out.projects[0].start, out.about.more], [now.experience[0].platforms, now.experience[0].details, '2026-04', now.about.more]);
    assert.deepEqual(names(out.experience), names(now.experience));
  });

  test('lists: two entries with the same name are not mixed up', () => {
    const from = but((c) => (c.experience[1].name = c.experience[0].name));
    const out = carry(from, but((c) => (c.experience[1].role = 'Mine'), from), but((c) => ((c.experience[0].role = 'Newer'), (c.experience[1].summary = 'Newer')), from)).experience;
    assert.deepEqual(out.map((x) => [x.role, x.start, x.summary]), [['Newer', '2024-10', from.experience[0].summary], ['Mine', '2021-06', 'Newer'], ['Developer', '2020-01', from.experience[2].summary]]);
  });

  test('of two panels, the one that saved last says what the edits started from', () => {
    const [mine, newer] = [but((c) => (c.look.white = 72)), but((c) => (c.profile.role = 'Newer'))];
    const role = (kept, online = newer) => onTop({ edits: mine, ...kept }, online)?.profile.role;
    assert.equal(role({ from: sample }), 'Newer');
    assert.equal(role({ from: newer }), sample.profile.role);
    assert.equal(role({ from: sample, base: contentHash(sample) }), 'Newer');
    assert.equal(role({ base: contentHash(newer) }), sample.profile.role);
    // It was saved by an older panel and then the site changed: the version it started from is one of the earlier ones.
    const before = [{ base: contentHash(sample), content: sample }];
    for (const kept of [{ from: newer, base: contentHash(sample) }, { base: contentHash(sample) }]) assert.equal(onTop({ edits: mine, ...kept }, newer, before).profile.role, 'Newer');
  });

  test('edits are never left out, and without a sign they start from the version that is closest', () => {
    const newer = but((c) => ((c.profile.role = 'Newer'), (c.about.summary = 'Newer'), c.projects.push({ ...c.projects[0], name: 'New' })));
    const mine = but((c) => ((c.look.white = 72), (c.profile.place = 'Mine')));
    const versions = [but((c) => (c.skills = [])), sample, but((c) => ((c.skills = []), (c.profile.role = 'Old')))].map((content, i) => ({ base: `v${i}`, content }));
    for (const kept of [{}, { base: 'unknown' }, { base: 'v1' }]) {
      const out = onTop({ edits: mine, ...kept }, newer, versions);
      assert.deepEqual([out.look.white, out.profile.place, out.profile.role, out.about.summary, out.projects.length], [72, 'Mine', 'Newer', 'Newer', newer.projects.length]);
      // Even without those versions, everything that was saved is there.
      const alone = onTop({ edits: mine, ...kept }, newer);
      assert.deepEqual([alone.look.white, alone.profile.place, alone.profile.role], [72, 'Mine', sample.profile.role]);
    }
  });

  test('the versions that older panels saved from are all there', () => {
    const earlier = JSON.parse(gunzipSync(readFileSync(new URL('../public/earlier.bin', import.meta.url))));
    assert.deepEqual(earlier.map((v) => v.base), ['96frme', 'rm79s4', '17kb224', '70j131']);
    for (const { content } of earlier) assert.ok(cleanContent(content).look.white);
  });

  // A new setting goes into the file. Nothing in it may ever be taken out, or a look that somebody
  // saved would change with the next update.
  test('every value that could ever be saved is still understood', () => {
    const before = JSON.parse(readFileSync(new URL('./settings-before.json', import.meta.url), 'utf8'));
    for (const [key, values] of Object.entries(before)) for (const v of values) assert.equal(cleanLook({ ...DEFAULT_LOOK, [key]: v })[key], v, `${key}: ${v}`);
    for (const { key, type, min, max, options } of SETTINGS) assert.deepEqual((type === 'range' ? [min, max] : options.map(([k]) => k)).filter((v) => !before[key]?.includes(v)), [], `${key} is not in settings-before.json`);
  });

  test('a look from before a setting was there looks the same', () => {
    const { menuWhite, menuBlack, growSpeed, growBounce, growDim, ...before } = { ...DEFAULT_LOOK, white: 72, black: 9 };
    assert.deepEqual(cleanLook(before), { ...before, menuWhite: 72, menuBlack: 9, growSpeed: 100, growBounce: 22, growDim: 0 });
    assert.deepEqual(cleanLook({ ...before, menuWhite: 100, menuBlack: 0 }).menuWhite, 100);
  });

  test('titles take over how bright and solid headings were, and nothing else', () => {
    const { titleLight, titleSolid, ...before } = { ...DEFAULT_LOOK, headLight: 80, headSolid: 90, headFont: 'anton', headWeight: 900 };
    const now = cleanLook(before);
    assert.deepEqual([now.titleLight, now.titleSolid], [80, 90]);
    assert.deepEqual([now.headFont, now.headWeight, now.titleFont, now.titleWeight], ['anton', 900, DEFAULT_LOOK.titleFont, DEFAULT_LOOK.titleWeight]);
  });
});
