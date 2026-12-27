import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { add } from '../scripts/add.mjs';
import { scan } from '../scripts/scan.mjs';
import { fileName } from '../scripts/words.mjs';

const atlas = mkdtempSync(join(tmpdir(), 'psyche-map-'));
after(() => rmSync(atlas, { recursive: true }));
const read = (path) => readFileSync(join(atlas, path), 'utf8');

test('writes a dream the reader understands', async () => {
  const dream = { kind: 'dream', date: '2026-03-14', title: 'Ferry: late?', text: 'Line one.\r\nLine two.', lucid: true, figures: ['The Captain, Retired', ' '], patterns: [], fields: ['Water'] };
  assert.deepEqual(await add(atlas, [dream]), { added: ['dream:2026-03-14 — Ferry late'], skipped: [] });
  assert.equal(read('Dreams/2026-03-14 — Ferry late.md'), '---\ndate: 2026-03-14\nlucid: true\nfigures: [\'The Captain, Retired\']\nfields: [Water]\n---\n# Ferry: late?\n\nLine one.\nLine two.\n');
  const map = scan(atlas);
  const node = map.nodes.find((n) => n.kind === 'dream');
  assert.deepEqual([node.title, node.date, node.lucid], ['Ferry: late?', '2026-03-14', true]); // the heading has what a file name can't
  assert.ok(map.nodes.some((n) => n.id === 'candidate:The Captain, Retired'));
});
test('never changes a note that is already there', async () => {
  const page = { kind: 'figure', title: 'The Captain', archetype: 'Shadow', depth: '3', field: 'Water', words: ['captain', 'captain', ''], text: 'First.' };
  await add(atlas, [page]);
  assert.equal(read('Figures/The Captain.md'), '---\narchetype: Shadow\ndepth: 3\nfield: Water\nwords: [captain]\n---\n# The Captain\n\nFirst.\n');
  assert.deepEqual(await add(atlas, [{ ...page, text: 'Second.' }]), { added: [], skipped: ['The Captain'] });
  assert.match(read('Figures/The Captain.md'), /First\./);
});
test('two different dreams with one title and date are both kept, and the same one only once', async () => {
  const one = { kind: 'dream', date: '2026-05-01', title: 'Stairs', text: 'Up.' }, two = { ...one, text: 'Down.' };
  assert.deepEqual(await add(atlas, [one, two, one, two]), { added: ['dream:2026-05-01 — Stairs', 'dream:2026-05-01 — Stairs 2'], skipped: ['2026-05-01 — Stairs', '2026-05-01 — Stairs 2'] });
});
test('every word of a long title is kept', async () => {
  const title = `${'I walk along the canal and '.repeat(8)}then who are you?`;
  const { added: [id] } = await add(atlas, [{ kind: 'dream', date: '2026-06-01', title, text: 'x' }]);
  assert.ok(read(`Dreams/${id.slice(6)}.md`).includes(`# ${title}\n`));
  assert.equal(scan(atlas).nodes.find((n) => n.id === id).title, title);
  await add(atlas, [{ kind: 'figure', title: 'Who?', text: 'x' }, { kind: 'dream', date: '2026-06-02', title: 'Door', text: 'x' }]);
  writeFileSync(join(atlas, 'Dreams', '2026-06-03 Who.md'), '---\nfigures: ["Who?"]\n---\n');
  const map = scan(atlas);
  assert.ok(map.edges.some((e) => [e.source, e.target].sort().join() === 'dream:2026-06-03 Who,figure:Who'));
});
test('a title can\'t leave the folder or break a file name', async () => {
  for (const title of ['../../escape', '/etc/passwd', 'C:\\x', '...', 'a\u0000b', '[[link]]#^|', '🌊'.repeat(300)]) {
    const name = fileName(title);
    assert.ok(!/[\\/:*?"<>|#^[\]\p{C}]/u.test(name) && !name.startsWith('.') && Buffer.byteLength(name) <= 180, name);
  }
  await add(atlas, [{ kind: 'dream', title: '../../escape', text: 'x' }, { kind: '../Dreams', title: 'odd', text: 'x' }, null]);
  assert.ok(!existsSync(join(atlas, '..', '..', 'escape.md')));
  assert.deepEqual(readdirSync(atlas).sort(), ['Dreams', 'Figures']);
});
test('an atlas that was moved isn\'t started again in its old place', async () => {
  const old = join(atlas, 'was here');
  await assert.rejects(add(old, [{ kind: 'dream', title: 'Lost', text: 'x' }]), /no folder at .*was here any more/);
  assert.ok(!existsSync(old));
});
test('odd settings are left out instead of written', async () => {
  await add(atlas, [{ kind: 'pattern', title: 'Odd', depth: '9', words: 'not a list', text: null }, { kind: 'dream', title: 'No day', date: 'yesterday', text: 'x' }]);
  assert.equal(read('Patterns/Odd.md'), '# Odd\n\n\n');
  assert.equal(read('Dreams/No day.md'), '# No day\n\nx\n');
});
writeFileSync(join(atlas, '.keep'), '');
rmSync(join(atlas, '.keep'));
