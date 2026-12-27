import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const atlas = mkdtempSync(join(tmpdir(), 'psyche-map-'));
const port = 20000 + (process.pid % 20000);
const home = `http://127.0.0.1:${port}`;
let server;
before(async () => {
  for (const from of ['starter', 'sample-atlas']) cpSync(join(root, from), atlas, { recursive: true });
  rmSync(join(atlas, 'Psyche Map placements.json'), { force: true });
  server = spawn(process.execPath, [join(root, 'scripts/serve.mjs')], { env: { ...process.env, PSYCHE_ATLAS: atlas, PSYCHE_MAP_PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
});
after(() => { server.kill(); rmSync(atlas, { recursive: true }); });

const post = (path, body, origin = home) => fetch(home + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const raw = (path, headers) => new Promise((resolve, reject) => { request({ host: '127.0.0.1', port, path, headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end(); });

test('serves the page with a policy that keeps outside files out', async () => {
  const res = await fetch(home);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'.*form-action 'none'.*frame-ancestors 'none'/);
  assert.equal((await fetch(`${home}/vendor/eb-garamond-latin-400-normal.woff2`)).status, 200);
});
test('refuses other host names, other origins and paths outside public', async () => {
  assert.equal(await raw('/api/map', { Host: 'evil.example' }), 403);
  assert.equal((await post('/api/placements', {}, 'https://evil.example')).status, 403);
  assert.equal((await post('/api/notes', { notes: [{ kind: 'dream', title: 'x' }] }, 'null')).status, 403);
  assert.ok([403, 404].includes(await raw('/../package.json', { Host: `127.0.0.1:${port}` })));
  assert.ok([403, 404].includes(await raw('/%2e%2e/package.json', { Host: `127.0.0.1:${port}` })));
});
test('the map never carries the dreams\' text', async () => {
  const text = await (await fetch(`${home}/api/map`)).text();
  assert.ok(text.includes('The Ferry Leaves Early') && !text.includes('suitcase full of library books'));
});
test('saves a placement, keeps a dated copy, and resets one view at a time', async () => {
  const both = { 'figure:The Otter': { x: 0.5, y: 0.25 }, 'depth|figure:The Otter': { x: 1, y: 1 }, 'figure:Nobody': { x: 1, y: 1 }, 'figure:The Horse': { x: 'far', y: 1 } };
  assert.equal((await post('/api/placements', both)).status, 200);
  const file = () => JSON.parse(readFileSync(join(atlas, 'Psyche Map placements.json'), 'utf8'));
  assert.deepEqual(Object.keys(file().current).sort(), ['depth|figure:The Otter', 'figure:The Otter']);
  assert.equal(file().history.length, 1);
  await post('/api/placements/reset', { view: 'map' });
  assert.deepEqual(Object.keys(file().current), ['depth|figure:The Otter']);
  // The layout from before the reset stays, also once something else is placed the same day.
  await post('/api/placements', { 'figure:The Horse': { x: 0.1, y: 0.1 } });
  assert.deepEqual(file().history.map((h) => [/^\d\d:\d\d:\d\d$/.test(h.until), Object.keys(h.positions).sort()]), [
    [true, ['depth|figure:The Otter', 'figure:The Otter']], [false, ['depth|figure:The Otter', 'figure:The Horse']]]);
  assert.equal((await post('/api/placements/reset', { view: 'everything' })).status, 400);
});
test('keeps every placement when several arrive at once', async () => {
  const names = ['The Otter', 'The Ferryman', 'The Magpie', 'The Horse', 'The Locksmith'];
  await Promise.all(names.map((name, i) => post('/api/placements', { [`figure:${name}`]: { x: i, y: 1 } })));
  const { placements } = await (await fetch(`${home}/api/map`)).json();
  names.forEach((name, i) => assert.equal(placements.current[`figure:${name}`]?.x, i));
});
test('puts a damaged placements file aside instead of saving over it', async () => {
  const file = join(atlas, 'Psyche Map placements.json');
  const half = readFileSync(file, 'utf8').slice(0, 60);
  writeFileSync(file, half);
  assert.equal((await fetch(`${home}/api/map`)).status, 200);
  assert.equal((await post('/api/placements', { 'figure:The Otter': { x: 1, y: 1 } })).status, 200);
  const aside = readdirSync(atlas).filter((f) => f.includes('(damaged'));
  assert.equal(aside.length, 1);
  assert.equal(readFileSync(join(atlas, aside[0]), 'utf8'), half);
});
test('adds a note and answers with the new map', async () => {
  const res = await post('/api/notes', { notes: [{ kind: 'dream', date: '2026-12-01', title: 'Night Bus', text: 'The Otter drives.', figures: ['The Otter'] }] });
  const { added, map } = await res.json();
  assert.deepEqual(added, ['dream:2026-12-01 — Night Bus']);
  assert.ok(map.nodes.some((n) => n.title === 'Night Bus'));
  assert.deepEqual((await (await fetch(`${home}/api/words?find=otter%20drives`)).json()).ids, added);
  for (const bad of ['not json', '[]', '{}', '{"notes":[]}', 'null']) assert.equal((await post('/api/notes', bad)).status, 400, bad);
});
const map = async () => (await fetch(`${home}/api/map`)).json();
test('a placement stays with someone who gets a page, and with a page that gets a new name', async () => {
  const name = 'The Lighthouse Keeper', spot = { x: 0.4, y: -0.3 };
  const at = (placements, id) => { const { x, y } = placements[id] ?? {}; return { x, y }; };
  await post('/api/placements', { [`candidate:${name}`]: spot, [`depth|candidate:${name}`]: spot });
  await post('/api/notes', { notes: [{ kind: 'figure', title: name, text: 'He waves.' }] });
  let { placements } = await map();
  assert.deepEqual([at(placements.current, `figure:${name}`), at(placements.current, `depth|figure:${name}`)], [spot, spot]);
  assert.deepEqual(at(placements.history.at(-1).positions, `depth|figure:${name}`), spot); // so Bearings still knows
  rmSync(join(atlas, `Figures/${name}.md`));
  mkdirSync(join(atlas, 'Figures/coast'));
  writeFileSync(join(atlas, 'Figures/coast/The Keeper.md'), `---\naliases: [${name}]\n---\n`);
  await post('/api/notes', { notes: [{ kind: 'dream', date: '2026-12-02', title: 'Any note, so the atlas is read again', text: 'x' }] });
  await post('/api/placements', { 'depth|figure:coast/The Keeper': { x: 0, y: 0, reset: true } });
  ({ placements } = await map());
  assert.deepEqual(at(placements.current, 'figure:coast/The Keeper'), spot);
  assert.equal(Object.keys(placements.current).filter((id) => /Keeper/.test(id)).length, 1); // the one that was let go doesn't come back
});
test('a figure that\'s gone doesn\'t move the archetype it shared a name with', async () => {
  await post('/api/notes', { notes: [{ kind: 'figure', title: 'Mother', text: 'x' }] });
  await post('/api/placements', { 'figure:Mother': { x: 2, y: 2 } });
  rmSync(join(atlas, 'Figures/Mother.md'));
  await post('/api/notes', { notes: [{ kind: 'dream', date: '2026-12-03', title: 'Another note', text: 'x' }] });
  assert.equal((await map()).placements.current['archetype:Mother'], undefined);
});
test('a folder moved in is noticed, and a locked note doesn\'t stop anything', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const events = (await fetch(`${home}/api/events`)).body.getReader();
  await events.read();
  mkdirSync(join(atlas, 'Outside'));
  writeFileSync(join(atlas, 'Outside/2026-11-11 Moved in.md'), 'x');
  writeFileSync(join(atlas, 'Outside/Locked.md'), 'x');
  chmodSync(join(atlas, 'Outside/Locked.md'), 0);
  renameSync(join(atlas, 'Outside'), join(atlas, 'Dreams/Outside'));
  await events.read();
  await events.cancel();
  const { nodes, unread } = await map();
  assert.ok(nodes.some((n) => n.title === 'Moved in'));
  assert.deepEqual(unread, ['Dreams/Outside/Locked.md']);
});
test('says so when the layout can\'t be read, and doesn\'t save over it', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const file = join(atlas, 'Psyche Map placements.json'), whole = readFileSync(file, 'utf8');
  writeFileSync(file, `\uFEFF${whole}`);
  assert.ok(Object.keys((await map()).placements.current).length); // the mark some editors put first is no damage
  chmodSync(file, 0);
  assert.equal((await map()).placements.unread, 'EACCES');
  const res = await post('/api/placements', { 'figure:The Otter': { x: 1, y: 1 } });
  assert.deepEqual([res.status, /EACCES/.test((await res.json()).error)], [500, true]);
  chmodSync(file, 0o644);
  assert.equal(readFileSync(file, 'utf8'), `\uFEFF${whole}`);
  writeFileSync(file, whole.slice(0, -1));
  assert.equal((await map()).placements.unread, 'damaged');
});
