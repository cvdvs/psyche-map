// What each look draws behind the map. A look's colors and typeface are in looks.css; `says` is
// its line in the legend. `scene` gets the map as it is now and returns a function that draws the
// backdrop in the map's own units, with the Self at 0,0.

const TURN = 2 * Math.PI;

// A bitmap the size of the map, two pixels to a unit, for backdrops with thousands of marks.
function plate(reach, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = reach * 4;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, reach * 2, reach * 2);
  paint(ctx);
  return (target) => target.drawImage(canvas, -reach, -reach, reach * 2, reach * 2);
}

// ---------- Aura ----------
// After hand-tinted plates of the aura: the five depths as bands of color, each with a chalked
// cloud edge, and fine rays from the center out.

let lastAura = { key: '' };
function aura({ d3, K, depth, ring, rim, color }) {
  const key = `${K}|${depth}`;
  if (lastAura.key === key) return lastAura.draw;
  const random = d3.randomLcg(0.42);
  const between = (a, b) => a + (b - a) * random();
  const width = ring(4) - ring(5);
  const chalk = color('chalk');

  // A ring of cloud lobes, big and small. The path closes, so it can be filled as well as drawn.
  const clouds = (r, size) => {
    const lobes = [];
    for (let a = 0; a < TURN; a += lobes.at(-1).w) lobes.push({ a, w: (between(0.5, 1.6) * size) / r });
    const fit = TURN / (lobes.at(-1).a + lobes.at(-1).w), start = random() * TURN;
    const path = new Path2D(), loose = new Path2D();
    for (const [i, lobe] of lobes.entries()) {
      const a = start + lobe.a * fit, w = lobe.w * fit, h = w * r * between(0.34, 0.5);
      const p = (t, out) => [Math.cos(a + w * t) * (r + out), Math.sin(a + w * t) * (r + out)];
      if (!i) path.moveTo(...p(0, 0));
      const arc = [...p(0.02, h), ...p(0.98, h), ...p(1, 0)];
      path.bezierCurveTo(...arc);
      if (random() < 0.72) { const dip = -h * between(0.05, 0.5); loose.moveTo(...p(0.06, dip)); loose.bezierCurveTo(...p(-0.02, h * 1.12), ...p(1.02, h * 1.12), ...p(0.94, dip)); }
    }
    path.closePath();
    return { path, loose };
  };

  lastAura = { key, draw: plate(Math.ceil(rim + 30), (ctx) => {
    ctx.lineCap = 'round';
    for (const d of [1, 2, 3, 4, 5]) { // from the outside in, so each band's clouds lie over the next one out
      const r = ring(d) + width / 2, inner = Math.max(0, r - width * 1.2);
      const tint = color(`d${d}`), edge = color(`d${d}-edge`);
      const { path } = clouds(r - 5, 30);
      const wash = ctx.createRadialGradient(0, 0, inner, 0, 0, r);
      wash.addColorStop(0, color(`d${d}-in`));
      wash.addColorStop(0.75, tint);
      wash.addColorStop(1, tint);
      ctx.save();
      ctx.shadowColor = tint; ctx.shadowBlur = width * (d === 1 ? 1.1 : 0.5); // tint that ran past the line
      ctx.fillStyle = wash;
      ctx.fill(path);
      ctx.shadowBlur = 0;
      ctx.clip(path);
      for (let i = 0; i < 260 + r * 1.6; i++) { // broad strokes of thin color, running outward
        const a = random() * TURN, from = between(inner, r), light = random() < 0.68;
        ctx.strokeStyle = light ? chalk : color('shade');
        ctx.globalAlpha = light ? between(0.04, 0.16) : between(0.02, 0.05);
        ctx.lineWidth = between(1.5, 9);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from); ctx.lineTo(Math.cos(a) * (from + between(14, 70)), Math.sin(a) * (from + between(14, 70))); ctx.stroke();
      }
      ctx.restore();
      // Chalk clouds: a strong line along the edge and fainter ones behind it.
      ctx.strokeStyle = edge;
      for (const [back, size, alpha, line] of [[5, 30, 0.95, 1.5], [9, 22, 0.55, 2.4], [width * 0.3, 26, 0.42, 1.2], [width * 0.52, 20, 0.26, 1.1]]) {
        const { loose } = clouds(Math.max(4, r - back), size);
        ctx.globalAlpha = alpha; ctx.lineWidth = line;
        ctx.stroke(loose);
      }
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = chalk;
    const end = ring(1) + width / 2;
    for (let i = 0; i < 56; i++) {
      const a = ((i + between(-0.25, 0.25)) / 56) * TURN, from = ring(5) * between(0.7, 1.2), to = end * between(0.88, 1.08);
      ctx.globalAlpha = between(0.55, 0.95); ctx.lineWidth = between(0.8, 1.5);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from); ctx.lineTo(Math.cos(a) * to, Math.sin(a) * to); ctx.stroke();
    }
  }) };
  return lastAura.draw;
}

// ---------- Weather ----------
// After printed weather charts: lines of equal pressure, where the pressure is dreams.

function weather({ d3, K, depth, at, rim, nodes, dreams, color }) {
  const points = nodes.filter((n) => (depth ? n.kind !== 'self' : (n.kind === 'dream' || n.kind === 'session') && !n.loose))
    .map((n) => [...at(n), depth ? 1 + dreams(n) : 1]);
  const reach = rim * 1.06, cells = 96, cell = (reach * 2) / cells, soft = (K * 0.17) ** 2;
  const field = new Float64Array(cells * cells);
  for (let i = 0; i < field.length; i++) {
    const x = ((i % cells) + 0.5) * cell - reach, y = (Math.floor(i / cells) + 0.5) * cell - reach;
    for (const [px, py, weight] of points) field[i] += weight / (1 + ((x - px) ** 2 + (y - py) ** 2) / soft);
  }
  // Lines at even steps through everything the chart covers, closer together where it's steep.
  const inside = Array.from(field.filter((_, i) => Math.hypot((i % cells) - cells / 2, Math.floor(i / cells) - cells / 2) < cells / 2)).sort(d3.ascending);
  const levels = points.length ? d3.range(1, 26).map((i) => d3.quantileSorted(inside, i / 26) * 0.55 + (d3.max(inside) * i ** 1.6) / 26 ** 1.6 * 0.45) : [];
  const path = d3.geoPath(d3.geoTransform({ point(x, y) { this.stream.point(x * cell - reach, y * cell - reach); } }));
  const lines = d3.contours().size([cells, cells]).thresholds([...new Set(levels)])(field).map((c) => {
    c.coordinates = c.coordinates.map((rings) => rings.filter((ring) => Math.abs(d3.polygonArea(ring)) > 14)).filter((rings) => rings.length); // no specks
    return new Path2D(path(c));
  });
  const edge = new Path2D();
  edge.arc(0, 0, rim, 0, TURN);
  const ink = color('ink');
  return (ctx) => {
    ctx.save();
    ctx.clip(edge);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.3; ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TURN;
      ctx.moveTo(Math.cos(a) * K * 0.2, Math.sin(a) * K * 0.2);
      ctx.lineTo(Math.cos(a) * rim, Math.sin(a) * rim);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.9; ctx.lineWidth = 1.2;
    lines.forEach((line, i) => { ctx.setLineDash(i % 5 === 2 ? [10, 6] : []); ctx.stroke(line); });
    ctx.restore();
  };
}

// ---------- Chalk ----------
// After a drawing in chalk and thread on dark cloth: white lines pointing at one center, and dust
// along every thread, more of it where there are more dreams.

function chalk({ d3, K, depth, at, middle, radius, rim, nodes, edges, dreams, color }) {
  const random = d3.randomLcg(0.17);
  const spread = d3.randomNormal.source(random)();
  const self = nodes.find((n) => n.kind === 'self');
  const threads = depth
    ? nodes.filter((n) => n !== self).map((n) => ({ from: at(n), to: [0, 0], n }))
    : edges.filter((e) => e.type === 'parent').map((e) => ({ from: [e.source.x, e.source.y], by: middle(e), to: [e.target.x, e.target.y], n: e.source.kind === 'self' || e.source.kind === 'archetype' ? e.target : e.source, spoke: e.source === self || e.target === self }));
  const point = ({ from: [x1, y1], by: [bx, by] = [(x1 + 0) / 2, y1 / 2], to: [x2, y2] }, t) => {
    const u = 1 - t;
    return [u * u * x1 + 2 * u * t * bx + t * t * x2, u * u * y1 + 2 * u * t * by + t * t * y2];
  };
  const white = color('chalk'), cool = color('chalk-cool');
  const hue = (n) => color(`c${n.color}`) || color(n.color);
  const puffs = new Map(); // a soft round smudge in one color
  const puff = (c) => {
    if (!puffs.has(c)) {
      const spot = document.createElement('canvas');
      spot.width = spot.height = 64;
      const pen = spot.getContext('2d'), fade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, c); fade.addColorStop(1, `${c}00`);
      pen.fillStyle = fade; pen.fillRect(0, 0, 64, 64);
      puffs.set(c, spot);
    }
    return puffs.get(c);
  };
  const dust = plate(Math.ceil(rim * 1.12), (ctx) => {
    const smudge = (x, y, r, c, alpha) => { ctx.globalAlpha = alpha; ctx.drawImage(puff(c), x - r, y - r, r * 2, r * 2); };
    const grain = (x, y, c, alpha) => { const s = 0.5 + random() * 1.3; ctx.globalAlpha = alpha * (0.3 + random() * 0.7); ctx.fillStyle = c; ctx.fillRect(x, y, s, s); };
    for (const t of threads) {
      const count = dreams(t.n);
      if (!count) continue;
      const wide = (t.spoke ? 4 : 7) + 3.2 * Math.sqrt(count), thick = Math.min(1, 0.45 + count * 0.06) * (t.spoke ? 0.55 : 1), family = hue(t.n);
      const length = Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]);
      const place = (out) => { // a spot somewhere along the thread, `out` widths to one side
        const s = random() * 1.14 - 0.07, [x, y] = point(t, s), [x2, y2] = point(t, s + 0.01), d = Math.hypot(x2 - x, y2 - y) || 1;
        return [x - ((y2 - y) / d) * out * wide, y + ((x2 - x) / d) * out * wide];
      };
      for (let i = 0; i < length / 2.2; i++) smudge(...place(spread() * 0.7), wide * (0.9 + random()), random() < 0.75 ? family : cool, 0.085 * thick);
      for (let i = 0; i < length * 7 * thick; i++) {
        const out = spread(), far = Math.abs(out) > 1.05;
        grain(...place(out), far ? (random() < 0.6 ? cool : white) : random() < 0.82 ? family : white, far ? 0.34 : 0.62);
      }
    }
    if (!depth) for (const n of nodes) if ((n.kind === 'dream' || n.kind === 'session') && !n.loose) { smudge(n.x, n.y, 20, hue(n), 0.2); for (let i = 0; i < 40; i++) grain(n.x + spread() * 7, n.y + spread() * 7, hue(n), 0.5); }
    ctx.globalAlpha = 1;
  });
  const stop = radius(self) + 5;
  const arrows = threads.filter((t) => depth || t.spoke).map((t) => {
    const flip = Math.hypot(...t.from) < Math.hypot(...t.to); // the spokes start at the Self
    let s = 1;
    while (s > 0 && Math.hypot(...point(t, flip ? 1 - s : s)) < stop) s -= 0.004;
    const [x, y] = point(t, flip ? 1 - s : s);
    return { t, x, y, a: Math.atan2(-y, -x) };
  });
  return (ctx) => {
    dust(ctx);
    ctx.strokeStyle = ctx.fillStyle = white;
    ctx.lineWidth = 0.9;
    for (const { t, x, y, a } of arrows) {
      if (depth) { ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(...t.from); ctx.lineTo(x, y); ctx.stroke(); }
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(a - 0.34) * 9, y - Math.sin(a - 0.34) * 9);
      ctx.lineTo(x - Math.cos(a + 0.34) * 9, y - Math.sin(a + 0.34) * 9);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
}

// ---------- Ripples ----------
// After moiré plates in one ink: a ring for every dream, around whatever the dream belongs to.

function ripples({ K, depth, at, radius, nodes, dreams, color }) {
  const sets = nodes.filter((n) => !['dream', 'session', 'field'].includes(n.kind) && dreams(n)).map((n) => {
    const big = n.kind === 'archetype' || n.kind === 'self';
    const [wide, most, line] = big ? [0.036, 0.42, 2.6] : depth ? [0.05, 0.6, 2.8] : [0.024, 0.24, 1.5];
    const count = dreams(n), step = Math.min(K * wide, (K * most) / count); // closer together when there are many
    return { at: at(n), from: radius(n) * (depth && !big ? 1.6 : 1), count, step, line: Math.min(line, step * 0.42) };
  });
  const ink = color('ink');
  return (ctx) => {
    ctx.strokeStyle = ink;
    for (const s of sets) {
      ctx.lineWidth = s.line;
      ctx.beginPath();
      for (let i = 1; i <= s.count; i++) { const r = s.from + i * s.step; ctx.moveTo(s.at[0] + r, s.at[1]); ctx.arc(...s.at, r, 0, TURN); }
      ctx.stroke();
    }
  };
}

export const LOOKS = {
  paper: { name: 'Paper' },
  aura: { name: 'Aura', scene: aura, says: { map: 'The bands are the five depths, rose at the center to blue at the edge.', depth: 'The bands are the five rings, rose at the center to blue at the edge.' } },
  weather: { name: 'Weather', scene: weather, says: { map: 'The black lines close in where dreams gather. Move the time slider and the weather changes.', depth: 'The black lines close in around figures with more dreams.' } },
  chalk: { name: 'Chalk', scene: chalk, says: { map: 'Chalk dust lies along the threads, thicker where there are more dreams.', depth: 'Chalk dust lies between each figure and the Self, thicker where there are more dreams.' } },
  ripples: { name: 'Ripples', scene: ripples, says: { map: 'Every dream adds a ring around the figures and archetypes it belongs to.', depth: 'Every dream adds a ring around the figures in it.' } },
};
