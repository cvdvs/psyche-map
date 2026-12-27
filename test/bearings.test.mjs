import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearings } from '../public/bearings.js';

const dream = (id, date) => ({ id, kind: 'dream', name: id, date });
const nodes = [
  { id: 'fox', kind: 'figure', name: 'Fox', depth: { lo: 3, hi: 3 } }, { id: 'aunt', kind: 'figure', name: 'Aunt', depth: { lo: 4, hi: 5 } },
  { id: 'clerk', kind: 'candidate', name: 'Clerk' }, { id: 'self', kind: 'self', name: 'Self' },
  dream('a', '2024-01-10'), dream('b', '2024-02-10'), dream('c', '2026-05-01'), dream('d', '2026-06-01'), { ...dream('e', '2026-06-02'), loose: true },
];
const edges = [['a', 'aunt'], ['b', 'aunt'], ['c', 'fox'], ['d', 'fox'], ['d', 'clerk']].map(([source, target]) => ({ source, target }));
const ringOf = (p) => (p.x > 5 ? null : 5 - p.x);
const placements = {
  current: { 'depth|fox': { x: 0, on: '2026-06-01' }, 'depth|gone': { x: 1 }, fox: { x: 2 } },
  history: [{ date: '2026-01-01', positions: { 'depth|fox': { x: 3 } } }, { date: '2026-06-01', positions: { 'depth|fox': { x: 0 } } }],
};
const names = (rows) => rows.map((r) => r.n?.name ?? r.name);

test('counts from the notes and placements', () => {
  const b = bearings({ nodes, edges, placements, ringOf });
  assert.equal(b.newest, '2026-06-02');
  assert.deepEqual(names(b.near), ['Fox', 'Aunt']); // your placement wins over the page's depth
  assert.deepEqual(b.back.map((r) => [r.n.name, r.count]), [['Fox', 2]]);
  assert.deepEqual(b.quiet.map((r) => [r.n.name, r.last]), [['Aunt', '2024-02-10']]);
  assert.deepEqual(b.moved.map(({ n, from, to, since }) => [n.name, from, to, since]), [['Fox', 2, 5, '2026-01-01']]);
  assert.deepEqual(names(b.waiting), ['Clerk']);
  assert.deepEqual(names(b.loose), ['e']);
});
test('an empty atlas has nothing to say', () => {
  const b = bearings({ nodes: [nodes[3]], edges: [], placements: {}, ringOf });
  assert.deepEqual([b.newest, b.near, b.back, b.quiet, b.moved, b.waiting, b.loose], [null, [], [], [], [], [], []]);
});
