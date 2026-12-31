// Every English string that can reach a person has Spanish beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { translate, pickLang } from '../src/lib/i18n/translate.ts';
import { translateMessage } from '../src/lib/i18n/server.ts';

const spanish = JSON.parse(readFileSync(new URL('../src/lib/i18n/es.json', import.meta.url), 'utf8'));
const root = new URL('../src/', import.meta.url);
const files = readdirSync(root, { recursive: true }).filter(f => /\.(ts|svelte)$/.test(f));
const source = f => readFileSync(new URL(f, root), 'utf8');

const LITERAL = String.raw`(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")`;
const unquote = m => (m[1] ?? m[2]).replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');
const found = (text, pattern) => [...text.matchAll(new RegExp(pattern + LITERAL, 'g'))].map(unquote);

test('every translated string has a Spanish entry', () => {
	const missing = files.flatMap(f => found(source(f), String.raw`(?<![\w.])(?:tr|translate\(lang,)\s*\(?\s*`))
		.filter(key => !(key in spanish));
	assert.deepEqual(missing, []);
});

test('every error the staff and iPhone routes send has a Spanish entry', () => {
	const missing = files.filter(f => f.startsWith('routes/api/') && !f.includes('integrations'))
		.flatMap(f => found(source(f), String.raw`\berror:\s*`))
		.filter(key => !(key in spanish));
	assert.deepEqual(missing, []);
});

test('the Spanish keeps every value the English has', () => {
	const values = text => (text.match(/\{\w+\}/g) ?? []).sort();
	for (const [english, es] of Object.entries(spanish)) assert.deepEqual(values(es), values(english), english);
});

test('messages with a changing part are translated', () => {
	assert.equal(translateMessage('es', 'Cannot move job from "pending" to "completed"'), 'No se puede pasar el trabajo de "pendiente" a "terminado".');
	assert.equal(translateMessage('es', 'Ana: Worker already assigned to another job on this date'), 'Ana: El trabajador ya tiene otro trabajo en esta fecha.');
	assert.equal(translateMessage('es', 'Ana Ruiz requested a change to "lastName"'), 'Ana Ruiz pidió un cambio de "apellido"');
	assert.equal(translateMessage('en', 'Job not found'), 'Job not found');
	assert.equal(translateMessage('es', 'Something nobody listed'), 'Something nobody listed');
});

test('a choice wins over the device, and English is the fallback', () => {
	assert.equal(pickLang('en', 'es-US,es;q=0.9'), 'en');
	assert.equal(pickLang(undefined, 'es-US,es;q=0.9,en;q=0.8'), 'es');
	assert.equal(pickLang(undefined, 'fr-FR,en;q=0.8'), 'en');
	assert.equal(pickLang(undefined, null), 'en');
	assert.equal(translate('es', 'Delete {name}?', { name: 'Ana' }), '¿Eliminar a Ana?');
});
