// Words in dreams. A figure, pattern or field can list words, and every dream with one of them
// is linked to it. It's plain matching: whole words, a plural s allowed, case and accents ignored.
export const flat = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

export function matcher(words) {
  const list = words.map((w) => flat(w).trim()).filter(Boolean);
  if (!list.length) return () => false;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(escape).join('|')})s?(?![\\p{L}\\p{N}])`, 'u');
  return (flatText) => pattern.test(flatText);
}

// A name that's safe as a file name on any computer and inside a [[wikilink]].
export function fileName(text) {
  const letters = [...String(text ?? '').normalize('NFC').replace(/[\\/:*?"<>|#^[\]\p{C}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '')];
  while (Buffer.byteLength(letters.join('')) > 180) letters.pop();
  return letters.join('').replace(/[. ]+$/, '') || 'Untitled';
}

// Little words that say nothing about a dream. English only: in other languages a few will show.
const LITTLE = new Set(`about above across actually after again against ahead all almost alone along already also although always am an and
another answer any anybody anyone anything anyway are aren around as ask asked asking asks at away back be became because become been before began
begin behind being believe below beside best better between big both bring but by call called came can cannot care come comes coming could
couldn couple day days did didn different do does doesn doing don done down dream dreamed dreaming dreams dreamt during each eight either
else end ended enough even ever every everybody everyone everything exactly far feel feeling feels feet fell felt few find first five for found four
from front full gave get gets getting give gives go goes going gone good got great had half happen happened happens hard has hasn have haven having he
hear heard held her here hers herself him himself his hold hour hours how i if in inside instead into is isn it its
itself just keep keeps kept kind knew know knows large last later least leave leaves left less let lets like little ll long look looked
looking looks lot made make makes making many matter may maybe me mean middle might mine minute minutes moment more morning most much must my myself name near
nearly need needs never new next nice night no nobody none nor not nothing notice now of off often ok okay old on once one ones only onto open opens
or other others our ours out outside over own part people perhaps person place properly put quite rather re read real realize really remember right round
said same saw say saying says second see seem seemed seems seen seven several she should shouldn show side since sit sits sitting six small
so some somebody someone something sometimes somewhere soon sort stand standing stands start started starts still stop stopped strange such suddenly
sure take takes taking talk tell ten than that the their theirs them themselves then there these they
thing things think thinks third this those though thought three through time to today together told tomorrow too took toward towards tried try trying
turn turned turns two under until up upon us use used ve very wait waiting wake walk walked walking want wanted wants was wasn way we
well went were weren what when where which while who whole why will with without woke won word words would wouldn
write yes yesterday yet you your yours yourself`.split(/\s+/));

// Words that turn up in more than one dream and have no page yet, most dreams first.
export function recurring(texts, isKnown = () => false) {
  const seen = new Map(); // word -> the dreams it's in
  for (const [id, text] of texts) {
    for (const word of new Set(text.match(/\p{L}{3,}(?:-\p{L}+)*/gu))) {
      if (LITTLE.has(word)) continue;
      if (!seen.has(word)) seen.set(word, new Set());
      seen.get(word).add(id);
    }
  }
  for (const [word, ids] of [...seen]) { // horses count as horse
    const one = word.endsWith('s') && seen.get(word.slice(0, -1));
    if (one) { for (const id of ids) one.add(id); seen.delete(word); }
  }
  return [...seen].map(([word, ids]) => ({ word, count: ids.size }))
    .filter(({ word, count }) => count > 1 && count < Math.max(4, texts.length * 0.6) && !isKnown(word))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word)).slice(0, 30);
}
