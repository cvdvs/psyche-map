// Splits a pasted journal into dreams. An entry starts at a line that opens with a date: 2026-03-14,
// 14 March 2026 or March 14, 2026, with or without a weekday, a # or a title around it. Dates such
// as 03/04/2026 are left alone, because they mean two different days in different countries.
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f.]/g, '').toLowerCase();

// Month and weekday names. Some languages change a name inside a date, so both ways of writing it
// are in.
function read(languages) {
  const months = new Map(), twice = new Set(), days = new Set(), longDays = new Set();
  for (const language of new Set(languages)) for (const width of ['long', 'short']) {
    const say = (type, options = {}) => {
      const format = new Intl.DateTimeFormat(language, { [type]: width, ...options, timeZone: 'UTC' });
      return (...date) => plain(format.formatToParts(new Date(Date.UTC(...date))).find((p) => p.type === type)?.value ?? '');
    };
    const monthNames = [say('month', { day: 'numeric' }), say('month')], dayNames = [say('weekday', { day: 'numeric', month: 'long', year: 'numeric' }), say('weekday')];
    for (let m = 0; m < 12; m++) for (const month of monthNames) {
      const name = month(2026, m, 1).replace(/^d(e |['’])/, ''); // Catalan: "de març", "d’abril"
      if (!name || /\d/.test(name)) continue;
      if ((months.get(name) ?? m + 1) !== m + 1) twice.add(name); else months.set(name, m + 1);
    }
    for (let d = 4; d < 11; d++) for (const weekday of dayNames) { days.add(weekday(2026, 0, d)); if (width === 'long') longDays.add(weekday(2026, 0, d)); }
  }
  return { months, twice, days, longDays };
}

// A journal is often in another language than the computer, so these count besides your browser's.
// A word that's a different month in two of them, like listopad, counts only if it's in yours.
const MORE = 'en ro fr es ca pt it de nl sv da nb fi is et pl cs sk sl hr sr bs mk bg ru uk be el tr az hu gl sq cy id ms sw af hi bn ta ar'.split(' ');
let kept = null;
function names(languages) {
  if (kept?.for === languages.join()) return kept;
  const [yours, more] = [read([...languages, 'en']), read(MORE)];
  for (const name of more.twice) more.months.delete(name);
  const both = (what, Kind) => new Kind([...more[what], ...yours[what]]);
  kept = { for: languages.join(), months: both('months', Map), days: both('days', Set), longDays: both('longDays', Set) };
  return kept;
}

const pad = (n) => String(n).padStart(2, '0');
function dayOf(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === Number(d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

const WORD = "[\\p{L}\\p{M}][\\p{L}\\p{M}.'’-]*";
const DAY = '(?<d>\\d{1,2})(?:st|nd|rd|th|er|[.ºª])?';
const MONTH = `(?:(?:of|del?)\\s+|d['’])?(?<m>${WORD}),?`;
const YEAR = '(?:del?\\s+)?(?<y>\\d{4})(?!\\d)(?:\\s*[гр]\\.)?';
const regex = (...parts) => new RegExp(`^${parts.join('')}`, 'u');
const DATES = [
  regex('(?<y>\\d{4})(?<s>[-/.])(?<m>\\d{1,2})\\k<s>(?<d>\\d{1,2})(?!\\d)'), // 2026-03-14
  regex('(?<y>\\d{4})\\s*[年년]\\s*(?<m>\\d{1,2})\\s*[月월]\\s*(?<d>\\d{1,2})\\s*[日일]'),
  regex('(?:den\\s+)?', DAY, '[\\s/-]+', MONTH, '[\\s/-]+', YEAR), // 14 March 2026
  regex(MONTH, '\\s+', DAY, ',?\\s+', YEAR), // March 14, 2026
  regex('(?<y>\\d{4})[.,]?\\s+', MONTH, '\\s+', DAY, '(?!\\d)'), // 2026 March 14
];
const FIRST_WORD = regex(`(${WORD})[,،]?\\s+`), BEFORE_COMMA = regex(`(${WORD}(?:\\s+${WORD})?)[,،]\\s+`);
const WEEKDAY = regex(`(?:\\((${WORD})\\)|(${WORD})(?=$|\\s*[—–:,|-]))[\\s—–:,|-]*`);

function heading(line, { months, days, longDays }) {
  const [lead, marks] = line.match(/^[\s#>•-]*([*_]*)\s*/);
  const whole = line.slice(lead.length);
  // A weekday can come first, or a word or two with a comma. Those stay in the title: they may be a place.
  const starts = [[whole, '']];
  const word = whole.match(FIRST_WORD), place = whole.match(BEFORE_COMMA);
  if (word && days.has(plain(word[1]))) starts.push([whole.slice(word[0].length), '']);
  if (place) starts.push([whole.slice(place[0].length), days.has(plain(place[1])) ? '' : place[1]]);
  for (const [text, before] of starts) for (const pattern of DATES) {
    const m = text.match(pattern);
    const month = m && (/\d/.test(m.groups.m) ? m.groups.m : months.get(plain(m.groups.m)));
    const date = month && dayOf(m.groups.y, month, m.groups.d);
    if (!date) continue;
    const after = text.slice(m[0].length);
    let title = after.replace(marks ? /^[\s*_—–:.,|-]+/ : /^[\s—–:.,|-]+/, '').trim();
    if (marks && !after.trimStart().startsWith(marks)) title = title.replace(/[*_]+$/, ''); // the whole line was bold
    const weekday = title.match(WEEKDAY); // or it follows the date
    if (weekday && (weekday[1] ? days : longDays).has(plain(weekday[1] ?? weekday[2]))) title = title.slice(weekday[0].length);
    return { date, title: [before, title].filter(Boolean).join(', ') };
  }
  return null;
}

// The first few words stand in for a missing title, up to the end of the sentence and without a
// little word left hanging at the end.
export function firstWords(text) {
  const words = text.trim().split(/(?<=[.!?…])\s|\n/)[0].split(/\s+/);
  const some = words.length > 7 ? words.slice(0, 7).join(' ').replace(/(?<=\S+ \S+ \S+)(?: \p{L}{1,3})+$/u, '') : words.join(' ');
  return [...some.replace(/[,;:.…—–-]+$/, '')].slice(0, 60).join('') || 'Untitled';
}

// `before` is what comes ahead of the first date. It belongs to no entry, so it's handed back.
export function entries(text, languages = []) {
  const known = names(languages);
  const found = [], before = [];
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const start = heading(line, known);
    if (start) found.push({ ...start, lines: [] });
    else (found.at(-1)?.lines ?? before).push(line);
  }
  return {
    before: before.join('\n').trim(),
    found: found.map(({ date, title, lines }) => {
      const rest = lines.join('\n').trim();
      // A long first line, or one with nothing under it, is the dream itself and not its title.
      if (title && (!rest || title.length > 100)) return { date, title: firstWords(title), text: rest ? `${title}\n${rest}` : title };
      return { date, title: title || firstWords(rest), text: rest };
    }).filter((e) => e.text),
  };
}
