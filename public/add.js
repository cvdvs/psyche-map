// The Add panel: one dream or session, a whole journal, or a page for something that keeps coming
// back. Only loaded when the server can add notes.
import { entries } from '/journal.js';

const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter((c) => c != null));
  return e;
};
const field = (label, input, hint) => el('label', {}, label, input, hint && el('small', { textContent: hint }));
const flat = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase();
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const later = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let app; // what the page hands over: the map, how to save, how to show something
let tab = 'dream';
const parts = {}; // the forms, kept so nothing you've typed is lost when the panel closes

// Before the page closes with a dream half written, the browser asks.
addEventListener('beforeunload', (ev) => {
  if (Object.values(parts).some((form) => [...form.querySelectorAll('textarea')].some((t) => t.value.trim()))) ev.preventDefault();
});

// A row of buttons where one is pressed.
function choice(options, picked, onPick) {
  const row = el('div', { className: 'modes' });
  row.setAttribute('role', 'group');
  row.append(...options.map(([id, text]) => {
    const b = el('button', { type: 'button', textContent: text, onclick: () => row.pick(id) });
    b.dataset.id = id;
    return b;
  }));
  row.pick = (id, quiet) => {
    row.value = id;
    for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
    if (!quiet) onPick(id);
  };
  row.pick(picked, true);
  return row;
}

async function save(form, notes, say) {
  const button = form.querySelector('.do');
  button.disabled = true;
  try {
    const res = await app.post('/api/notes', { notes });
    if (!res.ok) throw new Error((await res.json()).error);
    const result = await res.json();
    app.done(result.map);
    return result;
  } catch (error) {
    say(`That didn't save (${error.message}). What you wrote is still here.`);
    return null;
  } finally {
    button.disabled = false;
  }
}

// ---------- one dream or session ----------

function storyForm() {
  const date = el('input', { name: 'date', value: today(), required: true, pattern: '\\d{4}(-\\d{2}){0,2}', title: 'Like 2026-03-14. A month (2026-03) or a year (2026) is fine too.' });
  const title = el('input', { name: 'title', required: true });
  const text = el('textarea', { name: 'text', rows: 10, required: true });
  const others = el('input', { name: 'others', placeholder: 'Names, with commas between them' });
  const lucid = el('input', { name: 'lucid', type: 'checkbox' });
  const lucidRow = el('label', { className: 'check' }, lucid, 'I knew I was dreaming');
  const found = el('div', { className: 'links' });
  const foundRow = el('div', { hidden: true }, el('p', { className: 'facts', textContent: 'Found in the text' }), found);
  const button = el('button', { className: 'do' });
  const note = el('p', { className: 'facts' });
  const off = new Set(); // names you've switched off

  // Names that already have a place on the map, spotted in what you're writing.
  const spot = () => {
    const words = flat(`${title.value} ${text.value}`);
    const known = app.nodes.filter((n) => ['figure', 'pattern', 'field', 'candidate'].includes(n.kind)).filter((n) =>
      [n.name.replace(/^the /i, ''), ...(n.aliases ?? []), ...(n.words ?? [])].some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${flat(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?![\\p{L}\\p{N}])`, 'u').test(words)));
    foundRow.hidden = !known.length;
    found.replaceChildren(...known.map((n) => {
      const b = el('button', { type: 'button', className: 'toggle' }, el('i', { className: `c-${n.color}` }), n.name);
      b.node = n;
      b.setAttribute('aria-pressed', String(!off.has(n.id)));
      b.onclick = () => { if (!off.delete(n.id)) off.add(n.id); b.setAttribute('aria-pressed', String(!off.has(n.id))); };
      return b;
    }));
  };
  title.oninput = text.oninput = later(spot, 250);

  const form = el('form', { autocomplete: 'off', onsubmit: async (ev) => {
    ev.preventDefault();
    const lists = { figures: [], patterns: [], fields: [] };
    const put = (n, name) => lists[{ pattern: 'patterns', field: 'fields' }[n?.kind] ?? 'figures'].push(n?.name ?? name);
    for (const b of found.children) if (!off.has(b.node.id)) put(b.node);
    for (const name of others.value.split(',').map((s) => s.trim()).filter(Boolean)) put(app.nodes.find((n) => flat(n.name) === flat(name)), name);
    const result = await save(form, [{ kind: tab, date: date.value, title: title.value, text: text.value, lucid: lucid.checked, ...lists }], (s) => { note.textContent = s; });
    if (!result) return;
    if (!result.added.length) { note.textContent = 'That exact note is already in your atlas.'; return; }
    form.reset();
    date.value = today();
    off.clear();
    spot();
    note.textContent = '';
    app.show(result.added[0]);
  } }, field('Date', date), field('Title', title), field('What happened', text), foundRow, field('Who else was in it', others), lucidRow, button, note);
  form.refresh = () => {
    const session = tab === 'session';
    lucidRow.hidden = session;
    text.placeholder = session ? 'Where it started, what you asked, what came back, and how you ended it.' : 'In the present tense and your own words. Leave the odd parts in.';
    button.textContent = session ? 'Add this session' : 'Add this dream';
    spot();
  };
  return form;
}

// ---------- a whole journal ----------

function journalForm() {
  const text = el('textarea', { rows: 9, placeholder: 'Paste your journal here' });
  const says = el('p', { className: 'facts' });
  const list = el('ul', { className: 'preview' });
  const button = el('button', { className: 'do', hidden: true });
  let kind = 'dream', rows = [], undated = '';
  const noun = (n) => (kind === 'dream' ? count(n, 'dream') : count(n, 'session'));
  const label = () => { const n = rows.filter((r) => r.box.checked).length; button.textContent = `Add ${noun(n)}`; button.disabled = !n; };

  const read = () => {
    const { found, before } = entries(text.value, navigator.languages);
    undated = before;
    rows = found.map((entry) => ({ entry, box: el('input', { type: 'checkbox', checked: true, onchange: label }) }));
    list.replaceChildren(...rows.map(({ entry, box }) => el('li', {}, el('label', { className: 'check' }, box, el('span', {}, el('b', { textContent: entry.date }), ` ${entry.title}`)))));
    button.hidden = !rows.length;
    label();
    const dates = found.map((e) => e.date).sort();
    says.textContent = !text.value.trim() ? ''
      : !rows.length ? 'No dates found yet. Each entry has to start on a line with its full date.'
        : `${noun(rows.length)}, from ${dates[0]} to ${dates.at(-1)}.${before ? ' What comes before the first date stays in the box.' : ''}`;
  };
  text.oninput = later(read, 200);

  const form = el('form', { autocomplete: 'off', onsubmit: async (ev) => {
    ev.preventDefault();
    const result = await save(form, rows.filter((r) => r.box.checked).map(({ entry }) => ({ kind, ...entry })), (s) => { says.textContent = s; });
    if (!result) return;
    text.value = undated;
    read();
    const loose = app.data.nodes.length && result.added.length;
    says.textContent = `${noun(result.added.length)} added${result.skipped.length ? `, ${result.skipped.length} already there` : ''}.${undated ? ' What had no date is still in the box.' : ''}`;
    if (loose) says.append(' The ones that aren\'t tied to anything wait on the outer ring. Make a page for someone who keeps coming back, and every dream with them in it moves over. ', el('button', { type: 'button', className: 'plain', textContent: 'See what comes back', onclick: () => turnTo('page') }));
  } },
  el('p', { className: 'facts', textContent: 'Each entry starts on a line with its date, like 2026-03-14, 14 March 2026 or March 14, 2026. A title, or the dream itself, can follow on the same line.' }),
  choice([['dream', 'Dreams'], ['session', 'Active imagination']], 'dream', (k) => { kind = k; read(); }),
  text, says, list, button,
  el('p', { className: 'facts', textContent: 'If you already keep each dream in its own Markdown file, put the files in your atlas\'s Dreams folder. They show up by themselves.' }));
  form.refresh = () => {};
  return form;
}

// ---------- a page for a figure, pattern or field ----------

function pageForm() {
  const name = el('input', { required: true });
  const words = el('input', { placeholder: 'horse, mare' });
  const hits = el('small');
  const under = el('select'), depth = el('select'), place = el('select');
  const text = el('textarea', { rows: 4, placeholder: 'What they do, how they treat you, what\'s changed since the first time.' });
  const button = el('button', { className: 'do', textContent: 'Make the page' });
  const note = el('p', { className: 'facts' });
  const back = el('div', { className: 'links' });
  const backRow = el('div', { hidden: true }, el('p', { className: 'facts', textContent: 'Words that come back in your dreams, and in how many. Pick one to start from it.' }), back);
  let touched = false; // whether you've changed the words yourself

  const search = later(async () => {
    const list = words.value.split(',').map((s) => s.trim()).filter(Boolean);
    if (!list.length) { hits.textContent = 'Every dream with one of these words is linked to the page. Commas between them.'; return; }
    const { ids } = await (await fetch(`/api/words?find=${encodeURIComponent(list.join(','))}`)).json();
    hits.textContent = ids.length ? `Found in ${count(ids.length, 'dream or session', 'dreams and sessions')}.` : 'Not in any dream yet.';
  }, 200);
  const suggest = () => { if (!touched) words.value = name.value.replace(/^the /i, '').toLowerCase(); search(); };
  name.oninput = suggest;
  words.oninput = () => { touched = true; search(); };

  const placing = el('div', {}, field('Under', under), field('Depth', depth), field('Field', place));
  const kind = choice([['figure', 'Figure'], ['pattern', app.word.pattern], ['field', app.word.field]], 'figure', (k) => { placing.hidden = k === 'field'; });

  const form = el('form', { autocomplete: 'off', onsubmit: async (ev) => {
    ev.preventDefault();
    const result = await save(form, [{ kind: kind.value, title: name.value, words: words.value.split(','), archetype: under.value, depth: depth.value, field: place.value, text: text.value }], (s) => { note.textContent = s; });
    if (!result) return;
    if (!result.added.length) { note.textContent = `There's already a page called ${name.value}.`; return; }
    form.reset();
    touched = false;
    note.textContent = '';
    app.show(result.added[0]);
  } }, backRow, kind, field('Name', name), field('Words to look for', words), placing, field('A few words about it', text), button, note);
  words.after(hits);

  form.refresh = async (start) => {
    const options = (select, list) => { const was = select.value; select.replaceChildren(new Option('Not sure yet', ''), ...list); select.value = was; };
    options(under, app.data.nodes.filter((n) => n.kind === 'self' || n.kind === 'archetype').map((n) => new Option(n.kind === 'self' ? 'The Self' : n.name)));
    options(depth, app.data.layers.map((l) => new Option(`${l.depth} · ${l.name}`, l.depth)));
    options(place, app.data.fields.map((f) => new Option(f.name)));
    if (start) { name.value = start.name; touched = false; kind.pick(start.kind === 'field' ? 'field' : 'figure'); suggest(); } else search();
    const { words: list } = await (await fetch('/api/words')).json();
    backRow.hidden = !list.length;
    back.replaceChildren(...list.map(({ word, count: n }) => el('button', { type: 'button', textContent: `${word} ${n}`, onclick: () => {
      name.value = `The ${word[0].toUpperCase()}${word.slice(1)}`;
      words.value = word;
      touched = true;
      search();
      name.focus();
      name.select();
    } })));
  };
  return form;
}

// ---------- the panel ----------

const FORMS = { dream: storyForm, session: storyForm, journal: journalForm, page: pageForm };
let tabs, body;

function turnTo(id, start) {
  tab = id;
  tabs.pick(id, true);
  const make = FORMS[id];
  parts[make.name] ??= make();
  body.replaceChildren(parts[make.name]);
  parts[make.name].refresh(start);
}

export function openForm({ section, start, ...rest }) {
  app = rest;
  if (!tabs) {
    tabs = choice([['dream', 'Dream'], ['session', 'Session'], ['journal', 'Whole journal'], ['page', 'Figure']], tab, turnTo);
    body = el('div');
    section.append(el('h2', { textContent: 'Add to the atlas' }), tabs, body);
  }
  turnTo(start ? 'page' : tab, start);
}
