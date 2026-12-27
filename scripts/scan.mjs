// Reads an atlas, a folder of Markdown notes, and returns the map: the Self, the archetypes
// around it, patterns, figures, fields, dreams, sessions and candidates, and what links them.
// It only reads. Run it alone to print counts: npm run scan
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as parseYaml } from 'js-yaml';
import { ATLAS } from './config.mjs';
import { fileName, flat, matcher } from './words.mjs';

const FOLDERS = [
  ['Archetypes', 'archetype'],
  ['Patterns', 'pattern'],
  ['Figures', 'figure'],
  ['Fields', 'field'],
  ['Dreams', 'dream'],
  ['Active Imagination', 'session'],
];
export const WATCHED = FOLDERS.map(([folder]) => folder);

// What the page calls things, and the five rings of the Depth view.
const WORDS = { archetype: 'Archetype', pattern: 'Pattern', field: 'Field' };
const LAYERS = [
  { depth: 5, name: 'The Self, images of the whole' },
  { depth: 4, name: 'Guides, guardians, the inner other' },
  { depth: 3, name: 'Shadow and strong complexes' },
  { depth: 2, name: 'Personal unconscious: family, memory, habit' },
  { depth: 1, name: 'Ego and persona, the daytime you' },
];

const key = (s) => String(s).normalize('NFC').trim().toLowerCase();
const story = (n) => n.kind === 'dream' || n.kind === 'session';

// A setting as a list of names. A name can be a [[wikilink]], with a folder in front of it and a
// heading or other words behind. Without quotes, YAML reads a wikilink as a list inside a list.
const list = (v) => (Array.isArray(v) ? v : [v]).map((s) => {
  const text = Array.isArray(s) ? `[[${s.flat().join(', ')}]]` : ['string', 'number'].includes(typeof s) ? String(s) : '';
  const link = text.match(/^\s*\[\[([^\]|#]+)/);
  return (link ? basename(link[1].trim(), '.md') : text).trim();
}).filter(Boolean);
const wikilinks = (text) => [...text.matchAll(/\[\[([^\]\n|#]+)/g)].map((m) => m[1].replace(/\\$/, '').trim().replace(/\.md$/, ''));

export function split(file) {
  const text = file.replace(/^\uFEFF/, ''); // an invisible mark some Windows editors put first
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  let meta = {};
  try { meta = parseYaml(m[1]) ?? {}; } catch { /* a slip in the settings block: the text still counts */ }
  return { meta: typeof meta === 'object' ? meta : {}, body: m[2] };
}

// A date can be a day, a month or a year. `when` is what you wrote; `date` is where it sits on
// the time slider, so a bare month or year lands in the middle of it. The year comes first; a date
// that can't be made out counts as no date, never as a different one.
const DATE = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)|^(\d{4})(?:[-/](\d{1,2}))?(?!\d|[-/.]\d{1,2}(?!\d))/;
export function dateOf(value) {
  const m = (value instanceof Date ? value.toISOString() : String(value ?? '').trim()).match(DATE);
  if (!m) return null;
  const [year, month, day] = [m[1] ?? m[5], m[3] ?? m[6], m[4]].map((n) => n?.padStart(2, '0'));
  const date = `${year}-${month ?? '07'}-${day ?? (month ? '15' : '01')}`;
  const time = Date.parse(date);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) return null; // February 30
  return { when: [year, month, day].filter(Boolean).join('-'), date };
}
function withoutDate(name) {
  const m = name.match(DATE);
  return m ? name.slice(m[0].length).replace(/^\s*[—–:._-]*\s*/, '') : name;
}

// Depth is one ring or two: 3, or 3-4.
export function depthOf(value) {
  const m = String(value ?? '').match(/^\s*([1-5])(?:\s*[–-]\s*([1-5]))?\s*$/);
  return m ? { lo: Number(m[1]), hi: Number(m[2] ?? m[1]), label: 'depth' } : null;
}

// A wikilink can mean anything on the map. Where a name is shared, the archetype comes last: a
// figure called Mother isn't the archetype.
const THINGS = ['figure', 'pattern', 'candidate', 'field', 'archetype', 'self'];

export function scan(atlas = ATLAS) {
  const self = { id: 'self', kind: 'self', name: 'Self', aliases: ['The Self'], rel: null };
  const nodes = [self];
  const notes = new Map();
  const byPath = new Map();
  const unread = []; // what couldn't be opened, so the page can say it's missing

  // One note that was just deleted, or that isn't allowed to be read, never stops the others.
  const attempt = (path, open) => {
    try { return open(join(atlas, path)); } catch (error) {
      if (error.code !== 'ENOENT') unread.push(path);
      console.error(`left out ${path} (${error.code ?? error.message})`);
      return null;
    }
  };
  const filesIn = (path) => (attempt(path, (dir) => readdirSync(dir, { withFileTypes: true })) ?? []).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    if (entry.isDirectory()) return filesIn(`${path}/${entry.name}`);
    return entry.name.endsWith('.md') ? [`${path}/${entry.name}`] : [];
  });

  for (const [folder, kind] of FOLDERS) {
    if (!existsSync(join(atlas, folder))) continue;
    for (const rel of filesIn(folder).sort()) {
      const text = attempt(rel, (file) => readFileSync(file, 'utf8'));
      if (text === null) continue;
      const name = basename(rel, '.md');
      const { meta, body } = split(text);
      if (kind === 'archetype' && ['self', 'the self'].includes(key(name))) { // the Self is the center
        self.rel = rel;
        notes.set('self', { meta, body });
        continue;
      }
      // In a folder of its own, the path is part of the id, so two notes can share a name.
      const node = { id: `${kind}:${rel.slice(folder.length + 1, -3)}`, kind, name, rel };
      // A title that didn't fit in the file name is whole in the heading.
      const heading = body.match(/^#\s+(.+)$/m)?.[1].trim();
      const same = heading && key(fileName(heading)) === key(story(node) ? withoutDate(name) : name);
      const aliases = [...list(meta.aliases), ...(same && !story(node) && heading !== name ? [heading] : [])];
      if (aliases.length) node.aliases = aliases;
      if (kind === 'archetype') {
        node.hubDepth = depthOf(meta.depth)?.lo ?? 4;
        node.color = Number(meta.color) || null;
        node.order = Number(meta.order) || 99;
      }
      if (kind === 'field') node.order = Number(meta.order) || 99;
      if (kind === 'figure' || kind === 'pattern') {
        node.depth = depthOf(meta.depth);
        node.field = list(meta.field)[0] ?? null;
      }
      if (list(meta.words).length) { node.words = list(meta.words); node.facts = [`finds dreams with: ${node.words.join(', ')}`]; }
      if (story(node)) {
        Object.assign(node, dateOf(meta.date) ?? dateOf(name));
        node.lucid = meta.lucid === true || /^(yes|true)$/i.test(String(meta.lucid ?? ''));
        node.title = (same ? heading : withoutDate(name)) || heading || name;
      }
      nodes.push(node);
      notes.set(node.id, { meta, body });
      byPath.set(key(rel.slice(0, -3)), node);
    }
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byName = new Map(); // who goes by a name; names count before aliases
  const goesBy = (name, node) => byName.set(key(name), [...(byName.get(key(name)) ?? []), node]);
  for (const n of nodes) goesBy(n.name, n);
  for (const n of nodes) for (const alias of n.aliases ?? []) goesBy(alias, n);
  const called = (name, kinds) => {
    const all = byName.get(key(name)) ?? [];
    for (const kind of kinds) { const hit = all.find((n) => n.kind === kind); if (hit) return hit; }
    return null;
  };
  const linkedTo = (path) => {
    for (let p = key(path); p.includes('/'); p = p.slice(p.indexOf('/') + 1)) if (byPath.has(p)) return byPath.get(p);
    return called(basename(path), [...THINGS, 'session', 'dream']);
  };
  const edges = new Map();
  const rank = { parent: 3, member: 2, mention: 1 };
  const link = (a, b, type) => {
    if (!a || !b || a === b) return;
    const id = [a.id, b.id].sort().join('\u0000');
    const old = edges.get(id);
    if (!old || rank[type] > rank[old.type]) edges.set(id, { source: a.id, target: b.id, type });
  };

  // A name your notes use before it has a page of its own.
  const named = (kind, name) => {
    const node = { id: `${kind}:${name}`, kind, name, rel: null, ...(kind === 'field' && { order: 99 }) };
    nodes.push(node);
    byId.set(node.id, node);
    goesBy(name, node);
    return node;
  };
  const field = (name) => called(name, ['field']) ?? named('field', name);

  // Figures and patterns sit under one archetype; every archetype hangs on the Self.
  for (const node of [...nodes]) {
    const { meta } = notes.get(node.id) ?? { meta: {} };
    if (node.kind === 'archetype') link(self, node, 'parent');
    if (node.kind === 'figure' || node.kind === 'pattern') {
      const parent = called(list(meta.archetype)[0] ?? '', ['archetype', 'self']);
      if (parent) { node.parent = parent.id; link(parent, node, 'parent'); }
      if (node.field) { const place = field(node.field); node.field = place.name; link(node, place, 'member'); }
    }
    if (!story(node)) continue;
    // Somebody you've named in a dream who has no page yet goes on the map as a candidate.
    for (const kind of ['figure', 'pattern']) for (const name of list(meta[`${kind}s`])) link(node, called(name, [kind, ...THINGS]) ?? named('candidate', name), 'mention');
    for (const name of list(meta.fields)) link(node, field(name), 'mention');
  }

  // A page can list words to look for: any dream or session with one of them is linked to it.
  const texts = nodes.filter(story).map((n) => [n.id, flat(`${n.title}\n${notes.get(n.id).body}`)]);
  for (const node of nodes) {
    if (!node.words || story(node)) continue;
    const matches = matcher(node.words);
    for (const [id, text] of texts) if (matches(text)) link(byId.get(id), node, 'mention');
  }

  // [[Wikilinks]] in the text count too. Links between two dreams are left out: the map is
  // about who and what comes back.
  for (const node of nodes) {
    for (const path of wikilinks(notes.get(node.id)?.body ?? '')) {
      const other = linkedTo(path);
      if (!other || other === self || node === self || (story(node) && story(other))) continue;
      link(node, other, 'mention');
    }
  }

  // First appearance: the earliest dated dream or session linked to a figure or pattern.
  for (const { source, target } of edges.values()) {
    const [a, b] = [byId.get(source), byId.get(target)];
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!story(from) || story(to) || to === self) continue;
      to.count = (to.count ?? 0) + 1;
      if (from.date && (!to.first || from.date < to.first)) to.first = from.date;
      if (from.date && (!to.last || from.date > to.last)) to.last = from.date;
    }
  }

  const inOrder = (kind) => nodes.filter((n) => n.kind === kind).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  inOrder('archetype').forEach((n, i) => { n.order = i; n.color = n.color >= 1 && n.color <= 8 ? n.color : (i % 8) + 1; });
  return {
    atlas: basename(atlas), words: WORDS, layers: LAYERS,
    fields: inOrder('field').map((n) => ({ name: n.name, label: n.name })),
    nodes, edges: [...edges.values()], texts, unread, linkedTo,
  };
}

// If the atlas is an Obsidian vault, or sits inside one, notes can be opened there.
function obsidianLink(atlas, rel) {
  for (let dir = atlas; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.obsidian'))) {
      const file = relative(dir, join(atlas, rel)).split(sep).join('/').replace(/\.md$/, '');
      return `obsidian://open?vault=${encodeURIComponent(basename(dir))}&file=${encodeURIComponent(file)}`;
    }
    if (dir === dirname(dir)) return null;
  }
}

// One note's text for the reader, with [[wikilinks]] turned into links the page can follow.
export async function note(map, id, atlas = ATLAS) {
  const n = map.nodes.find((m) => m.id === id);
  if (!n?.rel) return null;
  let text;
  try { text = await readFile(join(atlas, n.rel), 'utf8'); } catch { return null; }
  const markdown = split(text).body.replace(/!?\[\[([^\]\n]+)\]\]/g, (_, inner) => {
    const [target, ...alias] = inner.split(/\\?\|/);
    const path = target.split('#')[0].trim().replace(/\.md$/, '');
    const shown = (alias.join(' ') || basename(path) || target.replace('#', '')).trim(); // [[#Heading]] is in this note
    const hit = map.linkedTo(path);
    return hit ? `[${shown}](#node=${encodeURIComponent(hit.id)})` : shown;
  });
  return { id, markdown, path: n.rel, obsidian: obsidianLink(atlas, n.rel) };
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const map = scan();
  const counts = {};
  for (const n of map.nodes) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
  const linked = new Set(map.edges.flatMap((e) => [e.source, e.target]));
  console.log(ATLAS, counts, 'links', map.edges.length);
  console.log('no archetype yet:', map.nodes.filter((n) => ['figure', 'pattern'].includes(n.kind) && !n.parent).map((n) => n.name));
  console.log('no page yet:', map.nodes.filter((n) => n.kind === 'candidate').map((n) => n.name));
  console.log('dreams tied to nothing yet:', map.nodes.filter((n) => n.kind === 'dream' && !linked.has(n.id)).length);
}
