// Adds notes to the atlas, and answers questions about the words in it. It only creates files:
// a note that's already there is never changed.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dump } from 'js-yaml';
import { fileName, flat, matcher, recurring } from './words.mjs';

const FOLDER = { dream: 'Dreams', session: 'Active Imagination', figure: 'Figures', pattern: 'Patterns', field: 'Fields' };

const list = (v) => [...new Set((Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean))];
const names = (v) => list(v).map(fileName).filter((s) => s !== 'Untitled');
const some = (settings) => Object.fromEntries(Object.entries(settings).filter(([, v]) => (Array.isArray(v) ? v.length : v)));

function page({ kind, title, text, date, lucid, figures, patterns, fields, archetype, depth, field, words: find }) {
  const name = fileName(title);
  const isStory = kind === 'dream' || kind === 'session';
  const when = isStory && /^\d{4}(-\d{2}){0,2}$/.test(date ?? '') ? date : null;
  const about = isStory
    ? some({ lucid: kind === 'dream' && lucid === true, figures: names(figures), patterns: names(patterns), fields: names(fields) })
    : some({
      archetype: kind !== 'field' && archetype && fileName(archetype),
      depth: kind !== 'field' && /^[1-5]$/.test(depth ?? '') && Number(depth),
      field: kind !== 'field' && field && fileName(field),
      words: list(find),
    });
  // The date goes in by hand, without quotes, so Obsidian reads it as a date.
  const settings = (when ? `date: ${when}\n` : '') + (Object.keys(about).length ? dump(about, { flowLevel: 1, lineWidth: -1 }) : '');
  // A file name can't hold every title, so the whole of it goes in the heading.
  const heading = String(title ?? '').replace(/\s+/g, ' ').trim() || name;
  return {
    file: when ? `${when} — ${name}` : name,
    body: `${settings ? `---\n${settings}---\n` : ''}# ${heading}\n\n${String(text ?? '').replace(/\r\n/g, '\n').trim()}\n`,
  };
}

export async function add(atlas, notes) {
  if (!existsSync(atlas)) throw new Error(`there's no folder at ${atlas} any more`); // it was moved: don't start an empty one in its old place
  const added = [], skipped = [];
  for (const entry of notes) {
    const folder = Object.hasOwn(FOLDER, entry?.kind) ? join(atlas, FOLDER[entry.kind]) : null;
    if (!folder) continue;
    const { file, body } = page(entry);
    await mkdir(folder, { recursive: true });
    // Two different dreams on one day can share a title: the second becomes "… 2".
    for (let n = 1; ; n++) {
      const name = n > 1 ? `${file} ${n}` : file;
      try {
        await writeFile(join(folder, `${name}.md`), body, { flag: 'wx' }); // wx: never overwrite
        added.push(`${entry.kind}:${name}`);
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const same = await readFile(join(folder, `${name}.md`), 'utf8') === body;
        if (same || !entry.date || n > 50) { skipped.push(name); break; }
      }
    }
  }
  return { added, skipped };
}

// Without `find`: the words that come back and have no page yet. With it: the dreams and
// sessions that have one of those words, commas between them.
export function words({ texts, nodes }, find) {
  if (find) {
    const matches = matcher(find.split(','));
    return { ids: texts.filter(([, text]) => matches(text)).map(([id]) => id) };
  }
  const known = nodes.filter((n) => !['dream', 'session', 'self'].includes(n.kind)).map((n) => flat(n.name)).join(' ');
  return { words: recurring(texts, (word) => matcher([word])(known)) };
}
