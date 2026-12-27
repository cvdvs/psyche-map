// Psyche Map: an atlas drawn around the Self. d3 is loaded as a global by index.html.
import { marked } from '/vendor/marked.js';
import DOMPurify from '/vendor/purify.js';
import { bearings } from '/bearings.js';
import { LOOKS } from '/looks.js';

const d3 = window.d3;
const $ = (id) => document.getElementById(id);
const svg = d3.select('#map');
const world = svg.append('g');
const ringLayer = world.append('g');
const edgeLayer = world.append('g');
const nodeLayer = world.append('g');
const nameLayer = world.append('g'); // above the circles, so none of them covers a name
const marks = () => world.selectAll('g.node, .label'); // everything that moves and fades with its note

// Depth sets the distance from the Self: 1 to 5, and 5 is the center.
const mapRadius = (d) => K * (0.25 + (5 - d) * 0.45);
// Where a ring's label goes on the Map: between two archetypes, so neither circle covers it.
function ringSpot(d) {
  const a = -Math.PI / 2 - Math.PI / (nodes.filter((n) => n.kind === 'archetype').length || 1);
  return [Math.cos(a) * mapRadius(d), Math.sin(a) * mapRadius(d) - 4];
}
const LOOSE_RING = 2.45;
const MOVABLE = new Set(['archetype', 'pattern', 'figure', 'candidate']);
const LABELED = new Set(['pattern', 'figure', 'candidate']);
const isStory = (n) => n.kind === 'dream' || n.kind === 'session';
const nameOf = (n) => n.title ?? n.name;
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ms = (time) => (calm ? 0 : time);

let K = 300; // pixels per unit; 1 unit is a little past the ring where depth 4 sits
let data, nodes, edges, byId, neighbors, sim, zoom;
let word = {}; // what each kind of thing is called
let selected = null;
let viewingPast = null;
let mode = 'map'; // 'map' or 'depth'
let whole = true; // the whole chart is in view, and you haven't zoomed or moved it yourself
const show = { dream: true, session: true, candidate: true, field: true, loose: true };
let START, END;
let cutoff = Infinity;

// ---------- data ----------

async function load() {
  data = await (await fetch('/api/map')).json();
  word = { self: 'The Self, the center', figure: 'Figure', dream: 'Dream', session: 'Active imagination', candidate: 'Candidate, no page yet', ...data.words };
  for (const s of document.querySelectorAll('[data-word]')) s.textContent = word[s.dataset.word];
  $('search').placeholder = `Find a figure, ${word.pattern.toLowerCase()} or dream`;
  $('open-add').hidden = !data.canAdd;
  build();
  const unread = data.unread ?? [], layout = data.placements.unread;
  if (layout) tell(`Your saved layout can't be read, so this is the default one.${layout === 'damaged' ? ' If you move something, a new layout starts and the damaged file is kept next to it.' : ''}`);
  else if (unread.length) tell(`${unread.length === 1 ? 'One note' : `${unread.length} notes`} can't be opened, so what's in there is missing from the map: ${unread.slice(0, 3).join(', ')}${unread.length > 3 ? ' and more' : ''}.`);
}

// A line over the map for something you need to know. It goes away when you drag something.
function tell(text) {
  $('dragnote').textContent = text;
  $('dragnote').hidden = false;
}

// The notes changed, or another window moved something: take the new map and keep the rest where it
// was. While you're holding something, it waits until that is put down and saved.
function update(next) {
  late = dragging;
  if (dragging) return;
  const [now, then] = [next, data].map((d) => JSON.stringify([d.nodes, d.edges, d.placements]));
  data = next;
  if (now !== then) build(new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }])));
  if (selected && !byId.has(selected)) closePanel();
  else if (selected) select(selected); // the note you have open may be the one that changed
}

function build(previous = new Map()) {
  K = Math.min(innerWidth, innerHeight) * 0.3;
  nodes = data.nodes.map((n) => ({ ...n }));
  byId = new Map(nodes.map((n) => [n.id, n]));
  edges = data.edges.filter((e) => byId.has(e.source) && byId.has(e.target)).map((e) => ({ ...e }));
  neighbors = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const e of edges) { neighbors.get(e.source).add(e.target); neighbors.get(e.target).add(e.source); }

  // Material: how many dreams and sessions are behind each node. Archetypes add up their members'.
  for (const n of nodes) n.material = [...neighbors.get(n.id)].filter((id) => isStory(byId.get(id))).length;
  const hubs = nodes.filter((n) => n.kind === 'archetype').sort((a, b) => a.order - b.order);
  hubs.forEach((n, i) => {
    const a = (i / hubs.length) * 2 * Math.PI - Math.PI / 2;
    const r = mapRadius(n.hubDepth);
    n.home = { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const self = byId.get('self');
  self.color = 'self';
  self.fx = self.fy = 0;
  for (const hub of [...hubs, self]) hub.size = d3.sum(nodes, (m) => (m.parent === hub.id ? m.material : 0));
  // Colors are slots, 1 to 8 for the archetypes; each look says what they are.
  for (const n of nodes) {
    if (n.parent) n.color = byId.get(n.parent).color;
    else if (n.kind === 'figure' || n.kind === 'pattern') n.color = 'none'; // no archetype yet
    if (n.kind === 'field') n.color = 'field';
  }
  // A dream takes the color of the family it touches most.
  for (const n of nodes) {
    if (!isStory(n) && n.kind !== 'candidate') continue;
    const votes = new Map();
    for (const id of neighbors.get(n.id)) {
      const o = byId.get(id);
      const c = o.kind === 'archetype' ? o.color : o.parent ? byId.get(o.parent).color : null;
      if (c) votes.set(c, (votes.get(c) ?? 0) + 1);
    }
    n.color = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (n.kind === 'candidate' ? 'mark' : 'none');
    n.loose = n.kind === 'dream' && neighbors.get(n.id).size === 0;
  }

  // Loose dreams, tied to nothing yet, wait on an outer ring in date order. When there are more
  // than fit, the ring goes round again a little further out.
  const loose = nodes.filter((n) => n.loose).sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  const turns = Math.ceil(loose.length / (K * 1.7));
  loose.forEach((n, i) => {
    const turn = (i / loose.length) * turns;
    const a = turn * 2 * Math.PI - Math.PI / 2;
    const r = K * LOOSE_RING + Math.floor(turn) * 12;
    n.fx = Math.cos(a) * r; n.fy = Math.sin(a) * r;
  });

  setYears();
  applyLayout(viewingPast ? positionsFrom(viewingPast) : data.placements.current ?? {}, previous);
  simulate(previous.size ? 0.25 : 1, previous.size ? 120 : 420);
  nodeLayer.selectAll('g.node').remove(); // sizes and colors may have changed
  render();
  fillHistory();
  if (mode === 'depth') { layoutDepth(); showDepth(false); }
  $('empty').hidden = !data.canAdd || nodes.some(isStory);
}

// A layout from the list, by its day. One you cleared with Reset has the time in it as well.
const layoutId = (h) => (h.until ? `${h.date} ${h.until}` : h.date);
const positionsFrom = (id) => data.placements.history.find((h) => layoutId(h) === id)?.positions ?? {};

// Two numbers between -0.5 and 0.5 that are always the same for the same note, so the map comes
// up the same way each time.
function scatter(id) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  const random = d3.randomLcg((hash >>> 0) / 2 ** 32);
  return [random() - 0.5, random() - 0.5];
}

function applyLayout(positions, previous = new Map()) {
  for (const n of nodes) {
    const saved = positions[n.id];
    const old = previous.get(n.id);
    if (n.kind === 'archetype') {
      const p = saved ? { x: saved.x * K, y: saved.y * K } : n.home;
      n.fx = n.x = p.x; n.fy = n.y = p.y;
    } else if (MOVABLE.has(n.kind)) {
      if (saved) { n.fx = n.x = saved.x * K; n.fy = n.y = saved.y * K; n.saved = true; }
      else { n.fx = n.fy = null; n.saved = false; }
    }
    if (old && n.x === undefined) { n.x = old.x; n.y = old.y; }
    if (n.x === undefined) {
      const anchor = n.parent ? byId.get(n.parent) : [...neighbors.get(n.id)].map((id) => byId.get(id)).find((o) => o.kind === 'archetype' || o.parent);
      const base = anchor ? (anchor.parent ? byId.get(anchor.parent) : anchor) : { x: 0, y: 0 };
      const [sx, sy] = scatter(n.id);
      n.x = (base.fx ?? base.x ?? 0) + sx * K * 0.3;
      n.y = (base.fy ?? base.y ?? 0) + sy * K * 0.3;
    }
  }
}

function simulate(alpha, ticks) {
  sim?.stop();
  const kinds = (e) => [byId.get(e.source.id ?? e.source).kind, byId.get(e.target.id ?? e.target).kind];
  const linkDistance = (e) => {
    const types = kinds(e);
    if (e.type === 'parent') return types.includes('self') ? K * 0.42 : K * 0.36;
    if (types.includes('field')) return K * 0.32;
    if (types.includes('dream') || types.includes('session')) return K * 0.14;
    return K * 0.4;
  };
  const linkStrength = (e) => {
    const types = kinds(e);
    if (types.includes('self')) return e.type === 'parent' && !types.includes('archetype') ? 0.5 : 0;
    if (e.type === 'parent') return 0.7;
    if (types.includes('field')) return 0.04;
    if (types.includes('dream') || types.includes('session')) return 0.12;
    return 0.03;
  };
  sim = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(edges).id((n) => n.id).distance(linkDistance).strength(linkStrength))
    .force('charge', d3.forceManyBody().strength((n) => (n.kind === 'dream' ? -12 : n.kind === 'field' ? -60 : -140)).distanceMax(K * 0.8))
    .force('collide', d3.forceCollide((n) => radius(n) + (n.kind === 'dream' ? 1.5 : 5)))
    .force('clearing', clearing(K * 0.22))
    .force('depth', d3.forceRadial((n) => (n.depth ? mapRadius((n.depth.lo + n.depth.hi) / 2) : 0), 0, 0).strength((n) => (n.depth && n.kind !== 'archetype' ? 0.1 : 0)))
    .alpha(alpha).alphaDecay(0.03).stop();
  for (let i = 0; i < ticks; i++) sim.tick();
  sim.on('tick', () => { position(); keepUp(); }).on('end', () => { placeLabels(); paint(); });
}

// Keeps a small clear space around the Self, so nothing sits on it by accident.
// Anything you drag there yourself stays where you put it.
function clearing(r) {
  let list;
  const force = (alpha) => {
    for (const n of list) {
      if (n.kind === 'self' || n.fx != null) continue;
      const d = Math.hypot(n.x, n.y) || 1;
      if (d < r) { const push = ((r - d) / d) * alpha * 0.5; n.vx += n.x * push; n.vy += n.y * push; }
    }
  };
  force.initialize = (ns) => { list = ns; };
  return force;
}

// ---------- drawing ----------

function radius(n) {
  switch (n.kind) {
    case 'self': return 20 + Math.min(16, Math.sqrt(n.size ?? 0) * 1.8);
    case 'archetype': return 32 + Math.min(22, Math.sqrt(n.size ?? 0) * 2.2);
    case 'pattern': return 5 + Math.min(12, Math.sqrt(n.material ?? 0) * 2.2);
    case 'figure': return 4.5 + Math.min(12, Math.sqrt(n.material ?? 0) * 2.2);
    case 'candidate': return 4.5 + Math.min(8, Math.sqrt(n.material ?? 0) * 2.2);
    case 'field': return 9;
    case 'session': return 5.5;
    default: return 2.8;
  }
}

const hexagon = (r) => d3.range(6).map((i) => [Math.cos((i / 6) * 2 * Math.PI + Math.PI / 6) * r, Math.sin((i / 6) * 2 * Math.PI + Math.PI / 6) * r]);
const diamond = (r) => `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`;

// An archetype's name goes on two lines when that lets the letters be bigger.
function hubLines(name) {
  const words = name.replace(/^The /, '').replace(/ \([^)]*\)$/, '').split(' ');
  const longest = (lines) => Math.max(...lines.map((l) => l.length));
  let best = [words.join(' ')];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (longest(two) < longest(best)) best = two;
  }
  return best;
}

// It fills its circle, whatever typeface the look sets it in.
function fitHubNames() {
  const pen = canvas.getContext('2d');
  pen.font = fontOf('.archetype text', 100);
  nodeLayer.selectAll('g.archetype').each(function fit(n) {
    const lines = d3.select(this).selectAll('text');
    const widest = d3.max(lines.nodes(), (line) => pen.measureText(line.textContent).width) / 100;
    const size = Math.min(21, (radius(n) * 2 - 12) / widest) * (lines.size() > 1 ? 0.88 : 1);
    lines.attr('font-size', size).attr('y', (_, i) => (i - (lines.size() - 1) / 2) * size);
  });
}

function render() {
  guides();

  edgeLayer.selectAll('path').data(edges, (e) => `${e.source.id}|${e.target.id}`).join('path')
    .attr('class', (e) => `edge ${e.type} c-${edgeColor(e)}${e.source.kind === 'self' || e.target.kind === 'self' ? ' to-self' : ''}`);

  const order = { dream: 0, session: 1, field: 2, candidate: 3, figure: 4, pattern: 5, archetype: 6, self: 7 };
  const g = nodeLayer.selectAll('g.node').data([...nodes].sort((a, b) => order[a.kind] - order[b.kind]), (n) => n.id)
    .join((enter) => {
      const e = enter.append('g').attr('class', (n) => `node ${n.kind} c-${n.color}`);
      e.each(function draw(n) {
        const s = d3.select(this);
        const r = radius(n);
        if (n.kind === 'self') {
          s.append('circle').attr('class', 'halo').attr('r', r);
          s.append('circle').attr('class', 'core').attr('r', 3.5);
          s.append('text').attr('y', r + 17).text('The Self');
        } else if (n.kind === 'archetype') {
          s.append('circle').attr('r', r);
          for (const line of hubLines(n.name)) s.append('text').text(line);
        } else if (n.kind === 'field') {
          s.append('path').attr('d', `M${hexagon(r).join('L')}Z`);
        } else if (n.kind === 'session') {
          s.append('path').attr('d', diamond(r));
        } else if (n.kind === 'dream') {
          s.append('circle').attr('r', r);
          if (n.lucid) s.append('circle').attr('class', 'ringed').attr('r', r + 2.6);
        } else {
          s.append('circle').attr('r', r);
          if (n.kind === 'figure') s.append('circle').attr('class', 'pip').attr('r', r * 0.55);
        }
      });
      return e;
    });

  nameLayer.selectAll('text').data(nodes.filter((n) => LABELED.has(n.kind)), (n) => n.id).join('text')
    .attr('class', (n) => (n.kind === 'candidate' ? 'label small' : 'label')).text((n) => n.name);
  fitHubNames();

  g.on('mouseenter', (ev, n) => tip(ev, n)).on('mousemove', (ev, n) => tip(ev, n)).on('mouseleave', () => { $('tip').hidden = true; })
    .on('click', (ev, n) => { ev.stopPropagation(); if (n.kind === 'self') openBearings(); else select(n.id); });
  const draggable = (n) => !viewingPast && (mode === 'depth' ? DEPTH_KINDS.has(n.kind) && n.kind !== 'self' : MOVABLE.has(n.kind));
  g.classed('drag-target', draggable);
  g.call(d3.drag().clickDistance(4).filter((ev, n) => draggable(n) && !ev.button)
    .subject((ev, n) => { const [x, y] = at(n); return { x, y }; }) // where it is in this view, so it stays under the pointer
    .on('start', dragStart).on('drag', dragMove).on('end', dragEnd));

  position();
  filter();
}

function edgeColor(e) {
  const ends = [e.source, e.target];
  const pick = ends.find((n) => n.kind === 'archetype') ?? ends.find((n) => n.parent) ?? ends.find((n) => n.kind === 'field');
  return pick?.color ?? 'none';
}

// Gently curved links, like threads, bending the same way so bundles stay readable.
const BEND = 0.12;
function middle({ source: { x: x1, y: y1 }, target: { x: x2, y: y2 } }) {
  return [(x1 + x2) / 2 - (y2 - y1) * BEND, (y1 + y2) / 2 + (x2 - x1) * BEND];
}
const curve = (e) => `M${e.source.x},${e.source.y}Q${middle(e)} ${e.target.x},${e.target.y}`;

const at = (n) => (mode === 'depth' && n.dx !== undefined ? [n.dx, n.dy] : [n.x, n.y]);
function position() {
  if (mode === 'depth') return; // the depth view doesn't move with the map's simulation
  edgeLayer.selectAll('path').attr('d', curve);
  marks().attr('transform', (n) => `translate(${n.x},${n.y})`);
}

// The typeface something on the map is set in, for measuring. It changes with the look.
function fontOf(selector, size) {
  const letters = getComputedStyle(world.select(selector).node() ?? root);
  return `${letters.fontWeight} ${size}px ${letters.fontFamily}`;
}

// Names go to the right of their circles, or to whichever side is freest: left, below or above.
// They're as large as the number of them allows.
function placeLabels() {
  const depth = mode === 'depth';
  const named = nodes.filter((n) => n.visible && LABELED.has(n.kind)).sort((a, b) => b.material - a.material);
  const [size, most, room] = depth ? [19, 25, 40] : [12.5, 20, 70];
  const type = Math.max(size, Math.min(most, size * Math.sqrt(room / (named.length || 1))));
  world.style('--label', `${type}px`);
  const pen = canvas.getContext('2d');
  pen.font = fontOf('.label', type);
  const reach = (n) => radius(n) * (depth && n.kind !== 'self' ? 1.6 : 1); // circles are larger in the Depth view
  const taken = nodes.filter((n) => n.visible).map((n) => {
    const [x, y] = at(n);
    return { n, x, y, r: reach(n), cost: isStory(n) ? 1.5 : n.kind === 'archetype' || n.kind === 'self' ? 8 : 5 };
  });
  const self = byId.get('self');
  taken.push({ x0: -30, x1: 30, y0: radius(self), y1: radius(self) + 24, cost: 3 }); // its name sits under it
  if (depth) for (const l of data.layers) { const y = -radiusFor(l.depth); taken.push({ x0: -8 - ringName(l).length * 7.2, x1: -8, y0: y - 9, y1: y + 9, cost: 1 }); }
  if (depth) taken.push({ x0: 8, x1: 140, y0: -UNPLACED() - 9, y1: -UNPLACED() + 9, cost: 1 });
  else for (const d of [1, 2, 3, 4]) { const [x, y] = ringSpot(d); taken.push({ x0: x - 46, x1: x, y0: y - 10, y1: y + 3, cost: 1 }); }
  const inTheWay = (box, n) => {
    let sum = 0;
    for (const t of taken) {
      if (t.n === n) continue;
      if (t.r) { // a circle: how far into it the name would reach
        const deep = t.r - Math.hypot(Math.max(box.x0 - t.x, 0, t.x - box.x1), Math.max(box.y0 - t.y, 0, t.y - box.y1));
        if (deep > 0) sum += deep * type * t.cost;
        continue;
      }
      const w = Math.min(box.x1, t.x1) - Math.max(box.x0, t.x0), h = Math.min(box.y1, t.y1) - Math.max(box.y0, t.y0);
      if (w > 0 && h > 0) sum += w * h * t.cost;
    }
    return sum;
  };
  const places = named.map((n) => {
    const [x, y] = at(n), r = reach(n), gap = type * 0.32;
    const w = pen.measureText(n.name).width * (n.kind === 'candidate' ? 0.88 : 1);
    const side = (lx, ly, anchor) => {
      const x0 = x + lx - (anchor === 'end' ? w : anchor === 'middle' ? w / 2 : 0);
      return { lx, ly, anchor, x0, x1: x0 + w, y0: y + ly - type * 0.78, y1: y + ly + type * 0.22 };
    };
    const [beside, below, above] = [type * 0.32, r + type * 0.95, -r - gap];
    return { n, box: { n, cost: 3 }, sides: [
      side(r + gap, beside, 'start'), side(-r - gap, beside, 'end'), side(0, below, 'middle'), side(0, above, 'middle'),
      side(r * 0.7 + gap, below * 0.75, 'start'), side(r * 0.7 + gap, above * 0.8, 'start'), side(-r * 0.7 - gap, below * 0.75, 'end'), side(-r * 0.7 - gap, above * 0.8, 'end'),
      side(-r, below, 'start'), side(-r, above, 'start'), side(r, below, 'end'), side(r, above, 'end'),
      ...[-0.55, 0.55].flatMap((up) => [side(r + gap, beside + up * type, 'start'), side(-r - gap, beside + up * type, 'end')]),
    ] };
  });
  // Twice more once every name is down, so an early one can make room for a later one.
  for (let pass = 0; pass < 3; pass++) for (const { n, box, sides } of places) {
    n.label = d3.least(sides, (s) => inTheWay(s, n));
    Object.assign(box, n.label);
    if (!pass) taken.push(box);
  }
  nameLayer.selectAll('text').attr('x', (n) => n.label?.lx).attr('y', (n) => n.label?.ly).attr('text-anchor', (n) => n.label?.anchor);
}

// What's visible: the switches, the time slider, and what's selected.
function filter() {
  if (!nodes) return;
  const before = (date) => !date || Date.parse(date) <= cutoff;
  const visible = (n) => {
    if (mode === 'depth') return DEPTH_KINDS.has(n.kind) && (n.kind !== 'candidate' || (show.candidate && before(n.first)));
    if (n.kind === 'dream') return show.dream && (n.loose ? show.loose : true) && (n.date ? before(n.date) : cutoff === Infinity);
    if (n.kind === 'session') return show.session && before(n.date);
    if (n.kind === 'candidate') return show.candidate && before(n.first);
    if (n.kind === 'field') return show.field;
    return true;
  };
  for (const n of nodes) n.visible = visible(n);
  const near = selected ? new Set([selected, ...neighbors.get(selected)]) : null;
  marks()
    .style('display', (n) => (n.visible ? null : 'none'))
    .classed('later', (n) => (n.kind === 'pattern' || n.kind === 'figure') && !before(n.first))
    .classed('dim', (n) => near && !near.has(n.id))
    .classed('picked', (n) => n.id === selected);
  const touched = (e) => e.source.id === selected || e.target.id === selected;
  edgeLayer.selectAll('path')
    .style('display', (e) => (mode !== 'depth' && e.source.visible && e.target.visible ? null : 'none'))
    .classed('near', (e) => near && touched(e))
    .classed('far', (e) => near && !touched(e));
  placeLabels();
  paint();
}

function tip(ev, n) {
  const t = $('tip');
  const when = n.when ? ` · ${n.when}` : n.first ? ` · ${n.kind === 'candidate' ? 'noted' : 'first seen'} ${n.first.slice(0, 7)}` : '';
  const strong = document.createElement('strong');
  strong.textContent = nameOf(n);
  const em = document.createElement('em');
  em.textContent = ` ${word[n.kind].toLowerCase()}${when}${n.lucid ? ' · lucid' : ''}`;
  t.replaceChildren(strong, document.createElement('br'), em);
  t.hidden = false;
  t.style.left = `${Math.min(ev.clientX + 14, innerWidth - 330)}px`;
  t.style.top = `${ev.clientY + 14}px`;
}

// ---------- looks ----------
// A look is a palette and a typeface in looks.css, plus something it draws behind the map from
// the same notes, in looks.js. That goes on a canvas, which moves with the map.

const canvas = $('backdrop');
const root = document.documentElement;
let scene = null; // draws the look's backdrop, worked out for the map as it is now
let took = 0, painted = 0; // how long that took, and when
if (!LOOKS[root.dataset.look]) root.dataset.look = 'paper';

function paint(moved = false) {
  if (!nodes || !zoom) return;
  const start = performance.now();
  if (!moved) {
    const depth = mode === 'depth';
    scene = LOOKS[root.dataset.look].scene?.({
      d3, K, depth, at, middle, radius,
      ring: depth ? radiusFor : mapRadius,
      rim: depth ? UNPLACED() : K * LOOSE_RING,
      slices: depth ? data.fields.length + 1 : nodes.filter((n) => n.kind === 'archetype').length,
      nodes: nodes.filter((n) => n.visible),
      edges: depth ? [] : edges.filter((e) => e.source.visible && e.target.visible),
      dreams: (n) => (n.kind === 'archetype' || n.kind === 'self' ? n.size : n.material),
      color: (slot) => getComputedStyle(root).getPropertyValue(`--${slot}`).trim(),
    });
  }
  const ratio = devicePixelRatio;
  const [w, h] = [Math.round(innerWidth * ratio), Math.round(innerHeight * ratio)];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (scene) {
    const { x, y, k } = d3.zoomTransform(svg.node());
    ctx.setTransform(k * ratio, 0, 0, k * ratio, x * ratio, y * ratio);
    scene(ctx);
  }
  if (!moved) { painted = performance.now(); took = painted - start; }
}
// While something moves, a backdrop that takes long to work out (Weather and Chalk, with a lot of
// dreams) is redrawn less often, so the circles keep up with your hand.
function keepUp() {
  if (performance.now() - painted >= took * 2) paint();
}
addEventListener('resize', () => (whole ? fit() : paint(true)));

function setLook(name) {
  root.dataset.look = name;
  try { localStorage.setItem('psyche-map-look', root.dataset.look); } catch { /* private window: just don't remember */ }
  for (const b of $('looks').children) b.setAttribute('aria-pressed', String(b.dataset.set === root.dataset.look));
  sayWhatTheLookAdds();
  paint();
  const letters = nodes.map((n) => n.name).join('');
  Promise.all(['.label', '.archetype text'].map((names) => document.fonts.load(fontOf(names, 16), letters))).then(() => { fitHubNames(); placeLabels(); });
  // The Mac app colors its title bar to match.
  const css = getComputedStyle(root);
  window.webkit?.messageHandlers?.look?.postMessage({ ground: css.getPropertyValue('--ground').trim(), dark: css.colorScheme === 'dark' });
}
function sayWhatTheLookAdds() {
  $('says').textContent = LOOKS[root.dataset.look].says?.[mode] ?? '';
}
for (const [id, look] of Object.entries(LOOKS)) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.set = id;
  b.title = b.ariaLabel = look.name;
  b.onclick = () => setLook(id);
  $('looks').append(b);
}

// ---------- dragging ----------

let dragFrom = 0;
let moved = false;
let dragging = false;
let late = false; // a new map came in the meantime
function dragStart(ev, n) {
  $('tip').hidden = true;
  moved = false;
  dragging = true;
  dragFrom = Math.hypot(...at(n));
  if (mode !== 'depth') sim.alphaTarget(0.25).restart();
}
function dragMove(ev, n) {
  moved = true;
  const note = $('dragnote');
  const now = Math.hypot(ev.x, ev.y);
  if (mode === 'depth') {
    n.dx = ev.x; n.dy = ev.y;
    marks().filter((m) => m === n).attr('transform', `translate(${n.dx},${n.dy})`);
    note.hidden = false;
    note.textContent = `${n.name}: ${layerAt(now).name}`;
    keepUp();
    return;
  }
  n.fx = ev.x; n.fy = ev.y;
  if (n.kind !== 'archetype') n.saved = true;
  note.hidden = Math.abs(now - dragFrom) < K * 0.05;
  note.textContent = now < dragFrom ? `${n.name}: closer to the Self` : `${n.name}: further from the Self`;
}
async function dragEnd(ev, n) {
  $('dragnote').hidden = true;
  if (mode !== 'depth') sim.alphaTarget(0);
  if (moved) await putDown.call(this, n); // otherwise it was a click, and there's nothing to save
  dragging = false;
  if (late) refresh();
}
async function putDown(n) {
  if (mode === 'depth') {
    paint();
    await save({ [`depth|${n.id}`]: { x: n.dx / K, y: n.dy / K } });
    n.mine = !!data.placements.current?.[`depth|${n.id}`]; // the "placed by you" ring shows once it's saved
    d3.select(this).classed('mine', n.mine);
    placeLabels();
    if (selected === n.id) select(n.id);
    return;
  }
  await save({ [n.id]: { x: n.fx / K, y: n.fy / K } });
}

async function save(changes, path = '/api/placements') {
  const res = await post(path, changes).catch(() => null);
  if (!res?.ok) {
    const { error } = await res?.json().catch(() => ({})) ?? {};
    tell(error ? `That wasn't saved: ${error}.` : 'That wasn\'t saved. If Psyche Map has stopped, start it again and reload this page.');
    return false;
  }
  data.placements = await res.json();
  fillHistory();
  if (!$('p-bearings').hidden) openBearings();
  return true;
}

// ---------- the panel ----------

function openPanel(section) {
  for (const s of document.querySelectorAll('#panel section')) s.hidden = s.id !== section;
  $('panel').hidden = false;
  document.body.classList.add('panel-open');
}

// A small button for one thing on the map: its color, its name, and what's worth saying about it.
function chip(n, text = nameOf(n)) {
  const b = document.createElement('button');
  const dot = document.createElement('i');
  dot.className = `c-${n.color}`;
  b.type = 'button';
  b.append(dot, text);
  b.onclick = () => select(n.id, true);
  return b;
}

const LISTED = ['archetype', 'pattern', 'figure', 'candidate', 'field', 'session', 'dream'];
let reading = null; // the text of the open note

async function select(id, fly = false) {
  const n = byId.get(id);
  if (!n) return;
  const again = selected === id; // it's open already: only what changed is drawn again
  selected = id;
  filter();
  openPanel('p-note');
  if (fly && n.visible) flyTo(n);
  $('p-kind').textContent = word[n.kind];
  $('p-name').textContent = nameOf(n);
  const facts = [];
  if (n.when) facts.push(n.when);
  if (n.lucid) facts.push('lucid');
  if (n.facts) facts.push(...n.facts);
  if (n.parent) facts.push(`under ${byId.get(n.parent).name}`);
  if (n.first) facts.push(`earliest dream linking here ${n.first.slice(0, 7)}`);
  if (n.count) facts.push(n.count === 1 ? '1 linked dream or session' : `${n.count} linked dreams and sessions`);
  if (n.depth) facts.push(`${n.depth.label} ${n.depth.lo === n.depth.hi ? n.depth.lo : `${n.depth.lo}–${n.depth.hi}`}`);
  if (n.field) facts.push(`field: ${n.field}`);
  const mine = data.placements.current?.[`depth|${n.id}`];
  if (mine) facts.push(`your depth placement: ${layerAt(Math.hypot(mine.x, mine.y) * K).name.toLowerCase()}, ${mine.on}`);
  if (mode === 'map' && (n.saved || (n.kind === 'archetype' && data.placements.current?.[n.id]))) {
    const on = data.placements.current?.[n.id]?.on;
    facts.push(on ? `placed by you on ${on}` : 'placed by you');
  }
  $('p-facts').textContent = facts.join(' · ');
  $('p-reset').hidden = !!viewingPast || !(mode === 'depth' ? data.placements.current?.[`depth|${n.id}`] : MOVABLE.has(n.kind) && data.placements.current?.[n.id]);
  $('p-page').hidden = !data.canAdd || n.rel !== null || n.kind === 'self';
  $('p-links').replaceChildren(...[...neighbors.get(id)].map((i) => byId.get(i)).filter((o) => o.kind !== 'self')
    .sort((a, b) => LISTED.indexOf(a.kind) - LISTED.indexOf(b.kind) || (a.date ?? a.name).localeCompare(b.date ?? b.name))
    .map((o) => chip(o, isStory(o) ? `${(o.when ?? '').slice(0, 7)} ${o.title}` : o.name)));

  if (!again) {
    reading = null;
    $('p-text').innerHTML = '';
    $('p-open').hidden = $('p-path').hidden = true;
    $('panel').scrollTop = 0;
  }
  if (!n.rel) return; // no page yet
  const res = await fetch(`/api/note?id=${encodeURIComponent(id)}`).catch(() => null);
  if (selected !== id) return;
  if (!res?.ok) {
    if (!reading) $('p-text').textContent = 'This note can\'t be read right now. If Psyche Map has stopped, start it again and reload this page.';
    return;
  }
  const note = await res.json();
  if (selected !== id || note.markdown === reading) return;
  reading = note.markdown;
  $('p-open').hidden = !note.obsidian;
  $('p-open').href = note.obsidian ?? '#';
  $('p-path').hidden = !!note.obsidian;
  $('p-path').textContent = note.path ?? '';
  // A note can't restyle the page, send anything anywhere, or pass itself off as a part of the app.
  $('p-text').innerHTML = DOMPurify.sanitize(marked.parse(note.markdown ?? ''), { FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style'], SANITIZE_NAMED_PROPS: true });
  for (const a of $('p-text').querySelectorAll('a:not([href^="#"])')) {
    if (/^(https?|mailto|obsidian):/i.test(a.getAttribute('href') ?? '')) { a.target = '_blank'; a.rel = 'noreferrer'; } // so what you're writing stays open
    else a.removeAttribute('href'); // a file's name leads nowhere here
  }
}

function closePanel() {
  selected = null;
  $('panel').hidden = true;
  document.body.classList.remove('panel-open');
  if (whole) fit(true);
  filter();
}

function flyTo(n) {
  const k = Math.max(d3.zoomTransform(svg.node()).k, 1.3);
  const [x, y] = at(n);
  whole = false;
  svg.transition().duration(ms(650)).call(zoom.transform, d3.zoomIdentity.translate(innerWidth / 2 - $('panel').offsetWidth / 2 - x * k, innerHeight / 2 - y * k).scale(k));
}

// Bearings: what's near, what moved, what came back. See bearings.js for how it's counted.
const month = (date) => new Date(date).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function openBearings() {
  if (selected) { selected = null; filter(); }
  const b = bearings({ nodes, edges, placements: data.placements, ringOf: (p) => layerAt(Math.hypot(p.x, p.y) * K).depth });
  const times = (count) => ({ 1: 'once', 2: 'twice' })[count] ?? `${count} times`;
  const parts = [];
  const add = (title, rows) => {
    if (!rows.length) return;
    const h = document.createElement('h3');
    h.textContent = title;
    const list = document.createElement('ul');
    list.append(...rows.map(([n, says]) => {
      const li = document.createElement('li');
      li.append(chip(n), says);
      return li;
    }));
    parts.push(h, list);
  };
  add('Closest to the Self', b.near.map(({ n, depth, on }) => [n, on ? `ring ${depth}, placed by you` : `ring ${Number.isInteger(depth) ? depth : `${Math.floor(depth)}–${Math.ceil(depth)}`}`]));
  add('Moved since you first placed them', b.moved.map(({ n, from, to, since }) => [n, `${to > from ? 'closer' : 'further out'}, ring ${from} to ${to} since ${month(since)}`]));
  add('Coming back lately', b.back.map(({ n, count }) => [n, `${times(count)} since ${month(b.since)}`]));
  add('Not seen for a while', b.quiet.map(({ n, last }) => [n, `last in ${month(last)}`]));
  add('Named, no page yet', b.waiting.map(({ n, count }) => [n, times(count)]));
  add('Tied to nothing yet', b.loose.slice(0, 8).map((n) => [n, n.when ?? '']));
  const h2 = document.createElement('h2');
  h2.textContent = 'Bearings';
  const about = document.createElement('p');
  about.className = 'facts';
  about.textContent = b.newest
    ? `Counted from your notes, up to ${month(b.newest)}. The rings are the ones in the Depth view, where 5 is the center.`
    : 'This fills in as you add dreams and place figures in the Depth view.';
  const self = byId.get('self');
  if (self.rel) {
    const read = document.createElement('button');
    read.type = 'button';
    read.className = 'plain';
    read.textContent = 'Read the page on the Self';
    read.onclick = () => select('self');
    parts.push(read);
  }
  $('p-bearings').replaceChildren(h2, about, ...parts);
  openPanel('p-bearings');
  if (whole) fit(true);
}
$('open-bearings').onclick = () => { openBearings(); $('panel').scrollTop = 0; };

// Adding notes lives in its own file, loaded the first time it's needed.
async function openAdd(start) {
  const { openForm } = await import('/add.js');
  if (selected) { selected = null; filter(); }
  openForm({ section: $('p-add'), data, nodes, word, post, start, done: update, show: (id) => select(id, true) });
  openPanel('p-add');
  if (whole) fit(true);
}
$('open-add').onclick = () => openAdd();
$('p-page').onclick = () => openAdd(byId.get(selected));

// ---------- depth view ----------
// Five rings, from the everyday self at the edge to images of the Self at the center. Slices are
// the atlas's fields. Depth is the layer of the psyche an image belongs to, not a rank.

const DEPTH_KINDS = new Set(['self', 'figure', 'candidate']);
const radiusFor = (d) => K * (0.22 + (5 - d) * 0.4); // depth 5 → 0.22K, depth 1 → 1.82K
const UNPLACED = () => K * 2.08;
const ringName = (l) => `${l.depth} · ${l.name}`;
const slices = () => [...data.fields, { name: null, label: 'No field yet' }];
function layerAt(r) {
  if (r > K * 1.97) return { depth: null, name: 'Depth not assigned' };
  const d = Math.max(1, Math.min(5, Math.round(5 - (r / K - 0.22) / 0.4)));
  return data.layers.find((l) => l.depth === d);
}

function layoutDepth() {
  const list = nodes.filter((n) => DEPTH_KINDS.has(n.kind));
  const saved = viewingPast ? positionsFrom(viewingPast) : data.placements.current ?? {};
  const fields = slices();
  const width = (2 * Math.PI) / fields.length;
  const bySlice = d3.group(list.filter((n) => n.kind !== 'self'), (n) => {
    const i = fields.findIndex((f) => f.name === n.field);
    return i < 0 ? fields.length - 1 : i;
  });
  const self = byId.get('self');
  self.dx = self.dy = 0;
  for (const [i, group] of bySlice) {
    group.sort((a, b) => ((b.depth?.hi ?? 0) + (b.depth?.lo ?? 0)) - ((a.depth?.hi ?? 0) + (a.depth?.lo ?? 0)) || a.name.localeCompare(b.name));
    group.forEach((n, j) => {
      const mine = saved[`depth|${n.id}`];
      n.mine = !!mine;
      if (mine) { n.tx = mine.x * K; n.ty = mine.y * K; return; }
      const r = n.depth ? radiusFor((n.depth.lo + n.depth.hi) / 2) : UNPLACED();
      const a = i * width - Math.PI / 2 + width * (0.1 + 0.8 * ((j + 0.5) / group.length));
      n.tx = Math.cos(a) * r; n.ty = Math.sin(a) * r;
    });
  }
  // A short settle so names don't sit on top of each other; your own placements stay put.
  const ghosts = list.filter((n) => n.kind !== 'self').map((n) => ({ n, x: n.tx, y: n.ty, fx: n.mine ? n.tx : null, fy: n.mine ? n.ty : null }));
  const s = d3.forceSimulation(ghosts)
    .force('x', d3.forceX((g) => g.n.tx).strength(0.5))
    .force('y', d3.forceY((g) => g.n.ty).strength(0.5))
    .force('collide', d3.forceCollide(24))
    .stop();
  for (let k = 0; k < 160; k++) s.tick();
  for (const g of ghosts) { g.n.dx = g.x; g.n.dy = g.y; }
}

function showDepth(animate) {
  const all = marks();
  (animate ? all.transition().duration(ms(700)) : all).attr('transform', (n) => `translate(${at(n)})`);
  nodeLayer.selectAll('g.node').classed('mine', (n) => mode === 'depth' && n.mine);
  placeLabels();
  paint();
}

function guides() {
  ringLayer.selectAll('*').remove();
  const ring = (r, kind = '') => ringLayer.append('circle').attr('class', `ring ${kind}`).attr('r', r);
  const label = (x, y, text) => ringLayer.append('text').attr('class', 'layer-label').attr('text-anchor', x < 0 ? 'end' : 'start').attr('x', x).attr('y', y).text(text);
  if (mode === 'map') {
    for (const d of [4, 3, 2, 1]) {
      ring(mapRadius(d));
      label(...ringSpot(d), `depth ${d}`);
    }
    ring(LOOSE_RING * K, 'rim');
    return;
  }
  // Bands for the five layers, lightest at the edge, a little deeper toward the center.
  const bands = ringLayer.append('g');
  for (const l of [...data.layers].reverse()) {
    bands.append('circle').attr('class', 'band').attr('r', radiusFor(l.depth) + K * 0.2).attr('fill-opacity', 0.05 + (l.depth - 1) * 0.035);
  }
  ring(radiusFor(1) + K * 0.2);
  ring(UNPLACED(), 'rim');
  const fields = slices();
  const width = (2 * Math.PI) / fields.length;
  fields.forEach((f, i) => {
    const a = i * width - Math.PI / 2;
    ringLayer.append('line').attr('class', 'spoke')
      .attr('x1', Math.cos(a) * K * 0.42).attr('y1', Math.sin(a) * K * 0.42)
      .attr('x2', Math.cos(a) * K * 2.2).attr('y2', Math.sin(a) * K * 2.2);
    const mid = a + width / 2;
    const r = K * 2.32;
    ringLayer.append('text').attr('class', 'field-label').attr('x', Math.cos(mid) * r).attr('y', Math.sin(mid) * r)
      .attr('text-anchor', Math.abs(Math.cos(mid)) < 0.25 ? 'middle' : Math.cos(mid) > 0 ? 'start' : 'end')
      .text(f.label);
  });
  // Layer names run up the gap above the center.
  for (const l of data.layers) label(-8, -radiusFor(l.depth) + 4, ringName(l));
  label(8, -UNPLACED() + 4, 'Depth not assigned');
}

function setMode(next) {
  if (next === mode) return;
  mode = next;
  try { localStorage.setItem('psyche-map-mode', mode); } catch { /* private window: just don't remember */ }
  document.body.classList.toggle('depth', mode === 'depth');
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  if (selected) closePanel();
  updateReset();
  sayWhatTheLookAdds();
  if (mode === 'depth') { sim?.stop(); layoutDepth(); }
  render();
  if (mode === 'depth') showDepth(true);
  else marks().transition().duration(ms(700)).attr('transform', (n) => `translate(${n.x},${n.y})`);
  canvas.animate([{ opacity: 0 }, { opacity: 1 }], ms(700));
  fit(true);
}
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);

// ---------- controls ----------

function fillHistory() {
  const sel = $('history');
  const name = (h) => (h.until ? `${h.date}, before the reset at ${h.until.slice(0, 5)}` : `as of ${h.date}`);
  sel.replaceChildren(new Option('as it is now', ''), ...data.placements.history.map((h) => new Option(name(h), layoutId(h))).reverse());
  sel.value = viewingPast ?? '';
  updateReset();
}

$('history').onchange = (ev) => {
  viewingPast = ev.target.value || null;
  build(new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }])));
};

// Reset: puts the view on screen back to its default layout by clearing your placements in it.
// It asks first, in a small box under the button. The layout you had stays in the Layout list.
function placedHere() {
  return Object.keys(data.placements.current ?? {}).filter((key) => {
    const depth = key.startsWith('depth|');
    return depth === (mode === 'depth') && byId.has(depth ? key.slice(6) : key);
  });
}
function updateReset() {
  $('reset').disabled = !!viewingPast || placedHere().length === 0;
  $('reset').title = viewingPast ? 'Set Layout back to "as it is now" to reset' : `Put the ${mode === 'depth' ? 'Depth view' : 'Map'} back to its default layout`;
  $('reset').setAttribute('aria-expanded', 'false');
  $('reset-ask').hidden = true;
}
$('reset').onclick = async () => {
  if (!$('reset-ask').hidden) { updateReset(); return; } // a second click closes the question
  await refresh(); // another window may have placed something since
  const count = placedHere().length;
  $('reset-what').textContent = `Clear your ${count} placement${count === 1 ? '' : 's'} ${mode === 'depth' ? 'in the Depth view' : 'on the Map'}?`;
  $('reset').setAttribute('aria-expanded', 'true');
  $('reset-ask').hidden = false;
  $('reset-no').focus();
};
$('reset-no').onclick = updateReset;
$('reset-yes').onclick = async () => {
  updateReset();
  if (!await save({ view: mode }, '/api/placements/reset')) return;
  if (mode === 'depth') { layoutDepth(); showDepth(true); return; }
  for (const n of nodes) {
    if (n.kind === 'archetype') { n.fx = n.home.x; n.fy = n.home.y; } else if (MOVABLE.has(n.kind)) { n.fx = n.fy = null; n.saved = false; }
  }
  sim.alpha(0.8).restart();
};

for (const box of document.querySelectorAll('[data-show]')) {
  box.onchange = () => {
    show[box.dataset.show] = box.checked;
    for (const same of document.querySelectorAll(`[data-show="${box.dataset.show}"]`)) same.checked = box.checked;
    filter();
  };
}

// The slider runs from the year of the first dated dream to today.
function setYears() {
  END = Date.now();
  const first = d3.min(nodes, (n) => n.date);
  document.body.classList.toggle('undated', !first);
  if (!first) return;
  const to = new Date(END).getFullYear(), from = Math.min(to, Number(first.slice(0, 4)));
  START = Date.parse(`${from}-01-01`);
  const step = Math.ceil((to - from + 1) / 14); // a childhood dream makes for a lot of years
  $('t-years').replaceChildren(...d3.range(from, to + 1, step).map((y) => {
    const s = document.createElement('span');
    s.textContent = y;
    s.style.left = `${((Date.parse(`${y}-01-01`) - START) / (END - START)) * 100}%`;
    return s;
  }));
  setTime(Number($('t-range').value), false);
}
function setTime(v, redraw = true) {
  cutoff = v >= 1000 ? Infinity : START + (END - START) * (v / 1000);
  $('t-label').textContent = v >= 1000 ? 'Everything, to today' : `Up to ${month(cutoff)}`;
  if (redraw) filter();
}
$('t-range').oninput = (ev) => setTime(Number(ev.target.value));

$('close').onclick = closePanel;
$('p-reset').onclick = async () => {
  const n = byId.get(selected);
  if (mode === 'depth') {
    await save({ [`depth|${n.id}`]: { x: 0, y: 0, reset: true } });
    layoutDepth(); showDepth(true); select(n.id);
    return;
  }
  await save({ [n.id]: { x: 0, y: 0, reset: true } });
  if (n.kind === 'archetype') { n.fx = n.home.x; n.fy = n.home.y; } else { n.fx = n.fy = null; n.saved = false; }
  sim.alpha(0.4).restart();
  select(n.id);
};
$('p-text').addEventListener('click', (ev) => {
  const a = ev.target.closest('a');
  if (!a) return;
  const m = a.getAttribute('href')?.match(/^#node=(.+)$/);
  if (m) { ev.preventDefault(); select(decodeURIComponent(m[1]), true); }
});
svg.on('click', () => { if (!$('reset-ask').hidden) updateReset(); if (!$('panel').hidden) closePanel(); });
addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { if (!$('results').hidden) $('results').hidden = true; else if (!$('reset-ask').hidden) updateReset(); else closePanel(); }
  if (ev.key === '/' && !ev.target.closest('input, textarea, select')) { ev.preventDefault(); $('search').focus(); }
});

// Search across everything drawn, by name or dream title, accents ignored.
let hits = [];
$('search').oninput = (ev) => {
  const q = plain(ev.target.value.trim());
  const list = $('results');
  hits = q ? nodes.filter((n) => n.kind !== 'self' && plain(nameOf(n)).includes(q)).sort((a, b) => LISTED.indexOf(a.kind) - LISTED.indexOf(b.kind)).slice(0, 14) : [];
  list.replaceChildren(...hits.map((n, i) => {
    const li = document.createElement('li');
    li.className = i === 0 ? 'on' : '';
    const s = document.createElement('span');
    s.textContent = word[n.kind].toLowerCase();
    li.append(nameOf(n), s);
    li.onclick = () => { list.hidden = true; select(n.id, true); };
    return li;
  }));
  list.hidden = hits.length === 0;
};
$('search').onkeydown = (ev) => {
  if (ev.key === 'Enter' && hits[0]) { $('results').hidden = true; select(hits[0].id, true); ev.target.blur(); }
};

zoom = d3.zoom().scaleExtent([0.3, 6]).on('zoom', (ev) => { if (ev.sourceEvent) whole = false; world.attr('transform', ev.transform); paint(true); });
svg.call(zoom).on('dblclick.zoom', null);
function fit(animate = false) {
  // Everything out to the last ring, or the field names beyond it, between the toolbar and the
  // slider. Beside an open panel if there is one, and in a narrow window left of the legend.
  const [top, bottom] = [62, 66];
  const tall = (innerHeight - top - bottom) / 2;
  const depth = mode === 'depth';
  const panel = $('panel').offsetWidth; // 0 when it's closed
  const reach = panel
    ? Math.max(tall * 0.75, Math.min(tall, (innerWidth - panel) / 2 - (depth ? 150 : 30)))
    : Math.min(tall, innerWidth / 2 - (depth ? 200 : 180));
  const k = reach / (K * (depth ? 2.42 : LOOSE_RING + 0.05));
  const middle = panel ? (innerWidth - panel) / 2 : Math.min(innerWidth / 2, Math.max(reach + 10, innerWidth - 276 - reach));
  whole = true;
  const target = d3.zoomIdentity.translate(middle, (innerHeight + top - bottom) / 2).scale(k);
  (animate ? svg.transition().duration(ms(700)) : svg).call(zoom.transform, target);
}

// The server says when a note changes. A browser only opens six lines to one place, so a hidden tab
// lets go of its own and catches up when you come back to it.
const refresh = async () => { try { update(await (await fetch('/api/map')).json()); } catch { /* it's stopped; the next save says so */ } };
let events = null;
function listen() {
  events?.close();
  events = document.hidden ? null : new EventSource('/api/events');
  if (events) events.onmessage = (ev) => { if (ev.data === 'map') refresh(); };
}
document.addEventListener('visibilitychange', () => { listen(); if (!document.hidden) refresh(); });

await load();
listen();
setLook(root.dataset.look);
fit();
let startMode = location.hash === '#depth' ? 'depth' : null;
try { startMode ??= localStorage.getItem('psyche-map-mode'); } catch { /* ignore */ }
if (startMode === 'depth') setMode('depth');
