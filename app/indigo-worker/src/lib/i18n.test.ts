import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { es } from './es.ts';
import { setLang, tr } from './i18n.ts';
import { whenLabel } from './jobs.ts';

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

test('Spanish dates and counts', () => {
  setLang('es');
  const now = new Date(2026, 11, 30, 10, 40);
  assert.match(whenLabel({ scheduledDate: new Date(2026, 11, 31, 8, 30).toISOString() } as never, now), /^Mañana a las 8:30/);
  assert.match(whenLabel({ scheduledDate: new Date(2026, 11, 31, 13, 0).toISOString() } as never, now), /^Mañana a la 1:00/);
  assert.equal(tr('Finished'), 'Terminado');
  setLang('fr');
  assert.equal(tr('Finished'), 'Finished');
});
