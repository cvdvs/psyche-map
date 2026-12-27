import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entries, firstWords } from '../public/journal.js';

const dates = (text, languages) => entries(text, languages).found.map((e) => e.date);

test('finds entries by their dates, however the date is written', () => {
  const text = ['2024-03-12 One', '# March 13, 2024', 'Two', '14 March 2024: Three', 'Tuesday, March 5th, 2024', 'Four', '**6 Mar 2024**', 'Five'].join('\n');
  assert.deepEqual(dates(text), ['2024-03-12', '2024-03-13', '2024-03-14', '2024-03-05', '2024-03-06']);
});
test('reads month names in the browser\'s language', () => {
  assert.deepEqual(dates('3 noiembrie 2025 Casa bunicii\nApă pe scări.\n4 août 2025\nLa mer.\n5 de marzo de 2025\nEl tren.', ['ro-RO', 'fr-FR', 'es-ES']), ['2025-11-03', '2025-08-04', '2025-03-05']);
});
test('reads them in another language than the browser\'s, but never guesses', () => {
  assert.deepEqual(dates('14 martie 2026\na\n15 марта 2026 г.\nb\n16 मार्च 2026\nc\n2026. március 17.\nd\n18 d’abril de 2026\ne', ['en-US']), ['2026-03-14', '2026-03-15', '2026-03-16', '2026-03-17', '2026-04-18']);
  assert.deepEqual(dates('14 listopada 2026\nx', ['en']), []); // November in Polish, October in Croatian
  assert.deepEqual([dates('14 listopada 2026\nx', ['pl']), dates('14 listopada 2026\nx', ['hr'])], [['2026-11-14'], ['2026-10-14']]);
  assert.equal(entries('15 марта 2026 г.\nСон.', []).found[0].title, 'Сон');
});
test('takes a weekday in front or behind, with or without a comma', () => {
  for (const line of ['Saturday 14 March 2026', 'Sat, 14 March 2026', 'Saturday March 14, 2026', '14 March 2026 (Saturday)', '2026-03-14, Saturday', 'Samstag, den 14. März 2026', 'sábado 14 de marzo de 2026', '**Saturday 14 March 2026**']) {
    assert.deepEqual(entries(`${line}\nA boat.`, ['en']).found, [{ date: '2026-03-14', title: 'A boat', text: 'A boat.' }], line);
  }
  assert.equal(entries('Saturday 14 March 2026: Saturday night train\nx', ['en']).found[0].title, 'Saturday night train');
  assert.equal(entries('Mar 14, 2026 — Mar\nx', ['es']).found[0].title, 'Mar'); // the sea, not Tuesday
  assert.equal(entries('Paris, 14 March 2026 — The bridge\nx').found[0].title, 'Paris, The bridge');
});
test('a dream that starts on the line of its date is kept whole, however long', () => {
  const long = `I was in the old house again and ${'every door opened on the same room, '.repeat(9)}and *then I woke up*`;
  const { found } = entries(Array.from({ length: 300 }, (_, i) => `${new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10)} ${long}`).join('\n'));
  assert.equal(found.length, 300);
  assert.deepEqual(found[0], { date: '2025-01-01', title: 'I was in the old house again', text: long });
  assert.equal(entries(`2025-01-01 ${long}\nThen it rained.`).found[0].text, `${long}\nThen it rained.`);
});
test('leaves impossible and ambiguous dates alone', () => {
  assert.deepEqual(dates('2026-02-30 no such day\n03/04/2024 which month?\n12 dogs in 2024\n2024-01-01 ok'), ['2024-01-01']);
});
test('keeps title and text apart, and makes a title when there is none', () => {
  const { found, before } = entries('My dream book\n\n2024-01-01 — The house\nIt had a second floor.\n\n2024-01-02\nA horse stands in the kitchen and will not move.\n2024-01-03 Only a line');
  assert.equal(before, 'My dream book'); // handed back, not lost
  assert.deepEqual(found, [
    { date: '2024-01-01', title: 'The house', text: 'It had a second floor.' },
    { date: '2024-01-02', title: 'A horse stands in the kitchen', text: 'A horse stands in the kitchen and will not move.' },
    { date: '2024-01-03', title: 'Only a line', text: 'Only a line' },
  ]);
});
test('a made title stops at the end of the sentence', () => {
  assert.equal(firstWords('Teeth again. All of them this time, in a bowl.'), 'Teeth again');
  assert.equal(firstWords('Who are you? I asked.'), 'Who are you?');
  assert.equal(firstWords('…'), 'Untitled');
});
