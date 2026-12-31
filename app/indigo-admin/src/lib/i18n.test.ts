import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { es } from './es.ts';
import { setLang, tr } from './i18n.ts';
import { crewLine, inSentence, plainWarning, whenLabel } from './schedule.ts';

const src = new URL('..', import.meta.url);
const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('es.ts'));
const literal = /\btr\((?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

test('every string the app shows has Spanish, with the same blanks', () => {
  const used = files.flatMap((f) => [...readFileSync(new URL(f, src), 'utf8').matchAll(literal)].map((m) => (m[1] ?? m[2]).replace(/\\(.)/g, '$1')));
  assert.ok(used.length > 50);
  assert.deepEqual(used.filter((s) => !(s in es)), []);
  for (const [english, spanish] of Object.entries(es)) assert.deepEqual(holes(spanish), holes(english), english);
});

test('Spanish dates, names and server warnings', () => {
  setLang('es');
  const now = new Date(2026, 11, 30, 10, 40);
  const soon = whenLabel(new Date(2026, 11, 31, 8, 30).toISOString(), now);
  assert.match(soon, /^Mañana a las 8:30/);
  assert.match(inSentence(soon), /^mañana a las/);
  const person = (firstName: string) => ({ worker: { firstName } });
  assert.equal(crewLine({ assignments: [person('Ana'), person('Luis')] } as never), 'Ana y Luis');
  assert.equal(plainWarning('Ana: El trabajador no está disponible a esta hora ese día.'), 'Ana no está disponible a esta hora ese día.');
  setLang('fr');
  assert.equal(tr('Today'), 'Today');
});
