// Serves Psyche Map on this computer only. 127.0.0.1 means nothing on the network can reach
// it; the Host check stops a website in the same browser reaching it through a trick DNS name,
// the Origin check stops one posting to it, and the Content-Security-Policy stops the page from
// loading anything from outside and other pages from putting it in a frame. Notes are never
// changed: the server writes one placements file and, when you add something in the app, new notes.
import { createServer } from 'node:http';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync, readFileSync, watch } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { ATLAS, CAN_ADD, HELP, PLACEMENTS_FILE, PORT, ROOT } from './config.mjs';
import { note, scan, WATCHED } from './scan.mjs';

const { add, words } = CAN_ADD ? await import('./add.mjs') : {};
const ORIGINS = [`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const VENDOR = {
  '/vendor/d3.js': 'node_modules/d3/dist/d3.min.js',
  '/vendor/marked.js': 'node_modules/marked/lib/marked.esm.js',
  '/vendor/purify.js': 'node_modules/dompurify/dist/purify.es.mjs',
};
const FONTS = [['eb-garamond', '400-normal'], ['eb-garamond', '400-italic'], ['eb-garamond', '500-normal'], ['eb-garamond', '600-normal'],
  ['overpass', '400-normal'], ['overpass', '600-normal'], ['jost', '400-normal'], ['jost', '500-normal'], ['jost', '600-normal']];
for (const [family, cut] of FONTS) for (const set of ['latin', 'latin-ext']) {
  VENDOR[`/vendor/${family}-${set}-${cut}.woff2`] = `node_modules/@fontsource/${family}/files/${family}-${set}-${cut}.woff2`;
}

try { readdirSync(ATLAS); } catch (error) {
  console.error(error.code === 'ENOENT'
    ? `There's no atlas at ${ATLAS}.\n${HELP.missing}`
    : `Psyche Map can't read ${ATLAS} (${error.code}).\nOn a Mac, allow it in System Settings, under Privacy & Security, Files and Folders.`);
  process.exit(1);
}

let map, known, holders;
const plainName = (s) => s.normalize('NFC').trim().toLowerCase();
function readAtlas() {
  map = scan();
  known = new Set(map.nodes.map((n) => n.id));
  holders = new Map(); // who can be placed, by every name they go by
  for (const n of map.nodes) {
    if (!['archetype', 'pattern', 'figure', 'candidate'].includes(n.kind)) continue;
    for (const name of [n.name, ...(n.aliases ?? [])].map(plainName)) holders.set(name, [...(holders.get(name) ?? []), n]);
  }
}
readAtlas();

// Placements are kept by id. An id changes when a candidate gets a page, when a page moves to
// another folder, and when its file is renamed with the old name kept among its aliases. The
// placement then goes to whoever has the name now, someone of the same kind first. A figure
// that's gone never moves the archetype it shares a name with.
function follow(positions) {
  const now = {};
  for (const [key, p] of Object.entries(positions ?? {})) {
    const view = key.startsWith('depth|') ? 'depth|' : '';
    const id = key.slice(view.length), start = id.slice(0, id.indexOf(':') + 1), name = id.slice(start.length);
    const all = known.has(id) ? [] : holders.get(plainName(start === 'candidate:' ? name : name.split('/').pop())) ?? [];
    const heir = all.find((n) => n.id.startsWith(start)) ?? all.find((n) => n.kind !== 'archetype');
    const to = heir ? view + heir.id : key;
    if (to === key || !positions[to]) now[to] = p; // a placement of its own comes first
  }
  return now;
}

function readPlacements() {
  if (!existsSync(PLACEMENTS_FILE)) return { current: {}, history: [] };
  const { current = {}, history = [] } = JSON.parse(readFileSync(PLACEMENTS_FILE, 'utf8').replace(/^\uFEFF/, '')) ?? {};
  if (typeof current !== 'object' || !Array.isArray(history)) throw new SyntaxError('not a layout');
  return { current: current ?? {}, history };
}
const toShow = ({ current, history }) => ({ current: follow(current), history: history.map((h) => ({ ...h, positions: follow(h.positions) })) });

// Every change goes through here, one at a time, so two open pages or two quick drags can't undo
// each other. Each day keeps one snapshot of the whole layout, so the history shows how the map
// moved over time without a new entry for every drag.
let saving = Promise.resolve();
function changePlacements(change) {
  const job = async () => {
    let data;
    try { data = readPlacements(); } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      // The file is damaged. Put it aside, so the layouts in it can still be rescued by hand.
      await rename(PLACEMENTS_FILE, PLACEMENTS_FILE.replace(/\.json$/, ` (damaged ${Date.now()}).json`));
      data = readPlacements();
    }
    const now = new Date();
    const [today, time] = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().split(/[T.]/); // where you are
    data.current = follow(data.current);
    change(data, today, time);
    data.history = data.history.filter((h) => h.date !== today || h.until);
    data.history.push({ date: today, positions: structuredClone(data.current) });
    const order = (h) => `${h.date} ${h.until ?? '~'}`;
    data.history.sort((a, b) => (order(a) < order(b) ? -1 : 1));
    data.note = 'Written by Psyche Map. Positions are measured from the Self at 0,0. Keys starting depth| are placements in the Depth view, where ring 5 is the center. Distance means how central something felt on that date; it is not a rank. "until" marks a layout that was cleared with Reset at that time.';
    const tmp = `${PLACEMENTS_FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 1));
    await rename(tmp, PLACEMENTS_FILE);
    return toShow(data);
  };
  saving = saving.then(job, job);
  return saving;
}

const savePlacements = (changes) => changePlacements(({ current }, today) => {
  for (const [id, p] of Object.entries(changes)) {
    if (!known.has(id.replace(/^depth\|/, '')) || !Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
    if (p.reset) delete current[id];
    else current[id] = { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, on: today };
  }
});

// Reset: clears every placement in one view ('map' or 'depth'), so it goes back to the default
// layout. Placements of things no longer on the map go too. The layout you leave stays in the
// history, also when you made it earlier the same day.
const resetPlacements = (view) => changePlacements(({ current, history }, today, time) => {
  const leaving = history.find((h) => h.date === today && !h.until);
  if (leaving) leaving.until = time;
  for (const id of Object.keys(current)) if (id.startsWith('depth|') === (view === 'depth')) delete current[id];
});

// Live updates: when a note or a folder changes, open pages are told to fetch the map again. If
// the atlas can't be read at that moment, the last map stays until the next change.
const listeners = new Set();
let timer = null;
function changed(_, file) {
  if (file && !WATCHED.some((folder) => file.startsWith(folder))) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { if (existsSync(ATLAS)) readAtlas(); } catch (error) { console.error('couldn\'t read the atlas again:', error.message); }
    for (const res of listeners) res.write('data: map\n\n');
  }, 800);
}
watch(ATLAS, { recursive: true }, changed).on('error', (error) => console.error('no longer watching for changes:', error.message));

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};
function wholeMap() {
  const { texts, ...page } = map; // the dreams' text stays here; the page asks for one note at a time
  let placements;
  try { placements = toShow(readPlacements()); } catch (error) { // the map still opens, in its default layout
    placements = { current: {}, history: [], unread: error instanceof SyntaxError ? 'damaged' : error.code ?? 'closed' };
  }
  return { ...page, placements, canAdd: !!add };
}

// What the page may send: the route, its size limit in bytes, and what to do with it.
const POSTS = {
  '/api/placements': [1e6, savePlacements],
  '/api/placements/reset': [1e3, ({ view }) => (view === 'map' || view === 'depth' ? resetPlacements(view) : null)],
};
if (add) {
  POSTS['/api/notes'] = [1e7, async ({ notes }) => {
    if (!Array.isArray(notes) || !notes.length) return null;
    const result = await add(ATLAS, notes);
    readAtlas();
    return { ...result, map: wholeMap() };
  }];
}

async function post(req, res, [limit, handle]) {
  if (!ORIGINS.includes(req.headers.origin)) return json(res, 403, { error: 'wrong origin' });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return json(res, 413, { error: 'too large' });
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'bad json' }); }
  const answer = body && typeof body === 'object' ? await handle(body) : null;
  return answer ? json(res, 200, answer) : json(res, 400, { error: 'not understood' });
}

async function answer(req, res) {
  if (!new RegExp(`^(127\\.0\\.0\\.1|localhost):${PORT}$`).test(req.headers.host ?? '')) { res.writeHead(403).end(); return; }
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  if (req.method === 'POST') return POSTS[path] ? post(req, res, POSTS[path]) : json(res, 404, { error: 'not found' });
  if (path === '/api/status') return json(res, 200, { ok: true, atlas: existsSync(ATLAS) });
  if (path === '/api/map') return json(res, 200, wholeMap());
  if (path === '/api/words' && words) return json(res, 200, words(map, url.searchParams.get('find')));
  if (path === '/api/note') {
    const found = await note(map, url.searchParams.get('id') ?? '');
    return found ? json(res, 200, found) : json(res, 404, { error: 'not found' });
  }
  if (path === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(': connected\n\n');
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
    return;
  }

  const file = VENDOR[path] ?? join('public', normalize(path === '/' ? 'index.html' : path));
  if (!VENDOR[path] && !file.startsWith('public')) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(join(ROOT, file));
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}

createServer((req, res) => {
  answer(req, res).catch((error) => {
    console.error('request failed:', error.message);
    if (res.headersSent) res.end(); else json(res, error.code === 'ERR_INVALID_URL' ? 400 : 500, { error: error.message });
  });
}).on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Is Psyche Map already open? ${HELP.port}` : error.message);
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => console.log(`Psyche Map on http://127.0.0.1:${PORT}`));

// Inside the Mac app: if the app dies without stopping the server, the server stops itself.
if (process.env.PSYCHE_MAP_APP) setInterval(() => { if (process.ppid === 1) process.exit(0); }, 5000);
