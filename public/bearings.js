// Bearings: where things stand, counted from your notes and placements. Only facts, no reading
// of what they mean. "Lately" is the half year before your most recent note, so an atlas you
// left alone for a while still answers.
const HALF_YEAR = 183 * 864e5;
const story = (n) => n.kind === 'dream' || n.kind === 'session';
const plus = (date, ms) => new Date(Date.parse(date) + ms).toISOString().slice(0, 10);

// ringOf turns a saved Depth placement into its ring, 1 to 5, or null when it's off the rings.
export function bearings({ nodes, edges, placements, ringOf }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stories = nodes.filter((n) => story(n) && n.date);
  const newest = stories.map((n) => n.date).sort().at(-1) ?? null;
  const since = newest && plus(newest, -HALF_YEAR);

  const seen = new Map(); // figure or pattern -> the dates it turned up
  for (const { source, target } of edges) {
    const [a, b] = [byId.get(source.id ?? source), byId.get(target.id ?? target)];
    for (const [from, to] of [[a, b], [b, a]]) {
      if (story(from) && from.date && ['figure', 'pattern', 'candidate'].includes(to.kind)) seen.set(to, [...(seen.get(to) ?? []), from.date]);
    }
  }
  const recent = (dates) => dates.filter((d) => d >= since).length;
  const settled = [...seen].filter(([n]) => n.kind !== 'candidate');

  const current = placements.current ?? {};
  const ring = (n) => {
    const mine = current[`depth|${n.id}`];
    if (mine) return { depth: ringOf(mine), on: mine.on };
    return n.depth ? { depth: (n.depth.lo + n.depth.hi) / 2 } : null;
  };
  const near = nodes.filter((n) => n.kind === 'figure').map((n) => ({ n, ...ring(n) })).filter((r) => r.depth); // the Depth view has no patterns

  // Moved: the first ring you gave something against the ring it's in now.
  const moved = [];
  for (const [id, now] of Object.entries(current)) {
    const n = byId.get(id.replace('depth|', ''));
    if (!n || !id.startsWith('depth|')) continue;
    const first = (placements.history ?? []).find((h) => h.positions?.[id]);
    if (!first) continue;
    const from = ringOf(first.positions[id]), to = ringOf(now);
    if (from && to && from !== to) moved.push({ n, from, to, since: first.date });
  }

  return {
    newest,
    since,
    near: near.sort((a, b) => b.depth - a.depth || Number(!!b.on) - Number(!!a.on) || a.n.name.localeCompare(b.n.name)).slice(0, 6), // a tie: yours first
    back: settled.map(([n, dates]) => ({ n, count: recent(dates) })).filter((r) => r.count > 1).sort((a, b) => b.count - a.count).slice(0, 5),
    quiet: settled.filter(([, dates]) => dates.length > 1 && !recent(dates)).map(([n, dates]) => ({ n, last: dates.sort().at(-1) })).sort((a, b) => a.last.localeCompare(b.last)).slice(0, 5),
    moved: moved.sort((a, b) => (b.to - b.from) - (a.to - a.from)),
    waiting: [...seen].filter(([n]) => n.kind === 'candidate').map(([n, dates]) => ({ n, count: dates.length })).sort((a, b) => b.count - a.count).slice(0, 6),
    loose: nodes.filter((n) => n.loose),
  };
}
