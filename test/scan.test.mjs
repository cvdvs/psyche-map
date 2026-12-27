import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { dateOf, depthOf, note, scan } from '../scripts/scan.mjs';
import { matcher, recurring } from '../scripts/words.mjs';

const atlas = mkdtempSync(join(tmpdir(), 'psyche-map-'));
after(() => rmSync(atlas, { recursive: true }));
const files = {
  'Archetypes/The Self.md': '---\ndepth: 5\n---\nThe middle.',
  'Archetypes/Shadow.md': '---\norder: 2\ncolor: 3\ndepth: 3\n---\n',
  'Archetypes/Instinct.md': '---\norder: 1\n---\n',
  'Figures/The Horse.md': '---\narchetype: Instinct\ndepth: 2-3\nfield: Body\nwords: [horse, mare]\naliases: [Old Brown]\n---\n',
  'Figures/people/The Thief.md': '---\narchetype: "[[Shadow]]"\n---\n',
  'Figures/Nobody Yet.md': 'No settings at all.',
  'Patterns/The Big Room.md': '---\narchetype: The Self\n---\n',
  'Dreams/2026-01-02 — Barn.md': '---\ndate: 2026-01-02\nfigures: [The Thief, The Stranger]\n---\nTwo horses.',
  'Dreams/2025-06 — Fair.md': '---\nlucid: yes\nfields: [Crowds]\n---\nI saw [[Old Brown|him]] there.',
  'Dreams/Undated.md': '# Seahorses\nNothing here is tied to anything.',
  'Dreams/2026-02-03 — Slip.md': '---\nfigures: [The Thief\n---\nThe settings are broken but [[The Thief]] is in the text.',
  'Active Imagination/2026-03-04 — Talk.md': '---\nfigures: [the thief]\n---\n[[2026-01-02 — Barn]] again.',
  'Templates/Dream.md': '---\nfigures: [Ghost]\n---\n',
};
for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(atlas, path)), { recursive: true }); writeFileSync(join(atlas, path), text); }
const map = scan(atlas);
const get = (id) => map.nodes.find((n) => n.id === id);
const linked = (a, b) => map.edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));

test('the Self is the center and the archetypes go round it in order', () => {
  assert.equal(get('self').rel, 'Archetypes/The Self.md');
  assert.deepEqual(map.nodes.filter((n) => n.kind === 'archetype').sort((a, b) => a.order - b.order).map((n) => [n.name, n.color, n.hubDepth]), [['Instinct', 1, 4], ['Shadow', 3, 3]]);
  assert.ok(linked('self', 'archetype:Shadow'));
});
test('figures sit under their archetype, with a depth and a field', () => {
  assert.equal(get('figure:The Horse').parent, 'archetype:Instinct');
  assert.deepEqual(get('figure:The Horse').depth, { lo: 2, hi: 3, label: 'depth' });
  assert.equal(get('figure:people/The Thief').parent, 'archetype:Shadow'); // in a subfolder, linked as a wikilink
  assert.equal(get('pattern:The Big Room').parent, 'self');
  assert.equal(get('figure:Nobody Yet').parent, undefined);
  assert.deepEqual(map.fields.map((f) => f.name).sort(), ['Body', 'Crowds']); // named, without pages
});
test('dreams link by settings, by words and by wikilinks', () => {
  assert.ok(linked('dream:2026-01-02 — Barn', 'figure:people/The Thief'));
  assert.ok(linked('dream:2026-01-02 — Barn', 'figure:The Horse')); // "horses"
  assert.ok(linked('dream:2025-06 — Fair', 'figure:The Horse')); // an alias, in a wikilink
  assert.ok(linked('dream:2026-02-03 — Slip', 'figure:people/The Thief')); // broken settings, good text
  assert.ok(linked('session:2026-03-04 — Talk', 'figure:people/The Thief')); // capitals don't matter
  assert.ok(!linked('session:2026-03-04 — Talk', 'dream:2026-01-02 — Barn'));
  assert.ok(!map.edges.some((e) => [e.source, e.target].includes('dream:Undated'))); // seahorses aren't horses
});
test('someone named without a page is a candidate, and templates are left out', () => {
  assert.equal(get('candidate:The Stranger').rel, null);
  assert.ok(!map.nodes.some((n) => n.name === 'Ghost'));
});
test('first and last appearances come from the linked dreams', () => {
  const thief = get('figure:people/The Thief');
  assert.deepEqual([thief.first, thief.last, thief.count], ['2026-01-02', '2026-03-04', 3]);
});
test('dates can be a day, a month or a year', () => {
  assert.deepEqual(dateOf('2026-01-02 — Barn'), { when: '2026-01-02', date: '2026-01-02' });
  assert.deepEqual(dateOf('2025-06'), { when: '2025-06', date: '2025-06-15' });
  assert.deepEqual(dateOf(2019), { when: '2019', date: '2019-07-01' });
  assert.equal(dateOf('Undated'), null);
  assert.equal(dateOf('2026-13-01'), null);
  assert.equal(depthOf('6'), null);
});
test('a date in another order is read right or not at all', () => {
  for (const text of ['2026/10/04', '2026.10.04 Boat', '2026-10-4', '2026-10-04-2 Boat', new Date('2026-10-04')]) assert.equal(dateOf(text).when, '2026-10-04', String(text));
  assert.equal(dateOf('2026-1-5').date, '2026-01-05');
  assert.equal(dateOf('2019-2020').when, '2019');
  for (const text of ['2026-02-30', '03/04/2026', 2026.1, '20261']) assert.equal(dateOf(text), null, String(text));
});
test('a note comes without its settings, with links the page can follow', async () => {
  const fair = await note(map, 'dream:2025-06 — Fair', atlas);
  assert.equal(fair.markdown, 'I saw [him](#node=figure%3AThe%20Horse) there.');
  assert.equal(fair.obsidian, null);
  assert.equal(await note(map, 'candidate:The Stranger', atlas), null);
});
test('words match whole, with a plural s, in any case or accent', () => {
  const hit = matcher(['Șarpe', 'grey coat', 'c++']);
  assert.ok(hit('un sarpe mare') && hit('two grey  coats') && hit('c++ again'));
  assert.ok(!hit('sarpele') && !hit('greycoat'));
  assert.ok(!matcher([])('anything'));
});
test('the words that come back leave out little words and known names', () => {
  const texts = [['a', 'the train was late and it was raining'], ['b', 'a train with no driver'], ['c', 'trains, rain'], ['d', 'the driver waves']];
  assert.deepEqual(recurring(texts, (w) => w === 'driver'), [{ word: 'train', count: 3 }]);
});

// An atlas with everything that has gone wrong in one before.
const odd = mkdtempSync(join(tmpdir(), 'psyche-map-'));
after(() => rmSync(odd, { recursive: true }));
const put = (path, text) => { mkdirSync(dirname(join(odd, path)), { recursive: true }); writeFileSync(join(odd, path), text); };
const linkedIn = (map, a, b) => map.edges.some((e) => [e.source, e.target].sort().join() === [a, b].sort().join());
put('Archetypes/Mother.md', '');
put('Figures/Mother.md', '---\narchetype: Mother\n---\n');
put('Figures/The Otter.md', '');
put('Figures/Fall.md', '');
put('Patterns/Fall.md', '');
for (const month of ['2026-01', '2026-02', '2026-03']) put(`Dreams/${month}/Dream 1.md`, `---\ndate: ${month}-05\nfigures: [Mother]\npatterns: [Fall]\n---\n`);
put('Dreams/Windows.md', '\uFEFF---\r\ndate: 2026-04-01\r\nfigures: ["[[Figures/The Otter|otter]]"]\r\n---\r\nWater.');
put('Dreams/Loose link.md', '---\nfigures: [[The Otter]]\npatterns:\n  - [[Fall]]\n---\nSee [[#Later]].');
put('Active Imagination/Talk.md', '[[Mother]], and [[Dreams/2026-02/Dream 1]].');
test('notes that share a name are all there, and links go to the right one', async () => {
  const map = scan(odd);
  assert.deepEqual(map.nodes.filter((n) => n.name === 'Dream 1').map((n) => [n.id, n.date]), [['dream:2026-01/Dream 1', '2026-01-05'], ['dream:2026-02/Dream 1', '2026-02-05'], ['dream:2026-03/Dream 1', '2026-03-05']]);
  const count = (id) => map.nodes.find((n) => n.id === id).count;
  assert.deepEqual([count('figure:Mother'), count('pattern:Fall'), count('figure:Fall'), count('archetype:Mother')], [4, 4, undefined, undefined]);
  assert.equal(map.nodes.find((n) => n.id === 'figure:Mother').parent, 'archetype:Mother');
  assert.ok(linkedIn(map, 'session:Talk', 'figure:Mother'));
  assert.match((await note(map, 'session:Talk', odd)).markdown, /figure%3AMother\), and \[Dream 1\]\(#node=dream%3A2026-02%2FDream%201\)/);
});
test('settings from Windows and Obsidian are read', async () => {
  const map = scan(odd);
  assert.equal(map.nodes.find((n) => n.id === 'dream:Windows').date, '2026-04-01');
  assert.equal((await note(map, 'dream:Windows', odd)).markdown, 'Water.');
  assert.ok(linkedIn(map, 'dream:Windows', 'figure:The Otter') && linkedIn(map, 'dream:Loose link', 'figure:The Otter'));
  assert.ok(linkedIn(map, 'dream:Loose link', 'pattern:Fall'));
  assert.equal((await note(map, 'dream:Loose link', odd)).markdown, 'See Later.');
  assert.deepEqual(map.nodes.filter((n) => n.kind === 'candidate'), []);
});
test('settings that refer to themselves don\'t stop the others', () => {
  const alone = mkdtempSync(join(tmpdir(), 'psyche-map-'));
  mkdirSync(join(alone, 'Dreams'));
  writeFileSync(join(alone, 'Dreams/Knot.md'), '---\nfigures: &a [*a, The Otter]\nwords: &b\n  - *b\n---\n');
  assert.ok(scan(alone).nodes.some((n) => n.id === 'candidate:The Otter'));
  rmSync(alone, { recursive: true });
});
test('a note or folder that can\'t be opened is left out, and named', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  put('Dreams/Locked.md', 'x');
  put('Dreams/closed/In here.md', 'x');
  chmodSync(join(odd, 'Dreams/Locked.md'), 0);
  chmodSync(join(odd, 'Dreams/closed'), 0);
  symlinkSync(join(odd, 'gone.md'), join(odd, 'Dreams/Broken link.md'));
  const { error } = console;
  console.error = () => {};
  const map = scan(odd);
  console.error = error;
  chmodSync(join(odd, 'Dreams/closed'), 0o755);
  assert.deepEqual(map.unread.sort(), ['Dreams/Locked.md', 'Dreams/closed']);
  assert.equal(map.nodes.filter((n) => n.kind === 'dream').length, 5);
});
