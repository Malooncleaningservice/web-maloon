// Tests for the alerts sent to the iPhone apps, against the built app, a real
// database and a stand-in for Expo's push service. They delete all data.
//
//   TEST_ALERTS_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/indigo_alerts_test npm test
//
// Without its own database this file is skipped, because test files run side by side.

import { after, before, beforeEach, test as run } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import mysql from 'mysql2/promise';

const DB = process.env.TEST_ALERTS_DATABASE_URL;
if (DB && !new URL(DB).pathname.includes('test')) throw new Error('The database name must contain "test". The tests delete everything in it.');
const test = (name, fn) => run(name, { skip: DB ? false : 'TEST_ALERTS_DATABASE_URL is not set' }, fn);

const WRITE = 'w'.repeat(40);
const PORT = 4390;
const URL_ = `http://127.0.0.1:${PORT}`;
const PHONES = { office: 'ExponentPushToken[office]', office2: 'ExponentPushToken[office2]', ana: 'ExponentPushToken[ana]', bo: 'ExponentPushToken[bo]' };
const DAY = 24 * 60 * 60 * 1000;

let db, app, expo;
let sent = [];
let expoAnswer = null; // a test can replace the normal answer

before(async () => {
	if (!DB) return;
	execFileSync('npx', ['prisma', 'db', 'push'], { env: { ...process.env, DATABASE_URL: DB }, stdio: 'ignore' });
	db = await mysql.createConnection({ uri: DB, timezone: 'Z' });
	expo = createServer(async (req, res) => {
		let raw = '';
		for await (const part of req) raw += part;
		const messages = JSON.parse(raw);
		sent.push(...messages);
		const { status = 200, data = messages.map(() => ({ status: 'ok', id: randomUUID() })) } = expoAnswer ?? {};
		res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ data }));
	}).listen(0, '127.0.0.1');
	await new Promise(r => expo.once('listening', r));
	app = spawn('node', ['build'], {
		env: {
			...process.env, TZ: 'UTC', DATABASE_URL: DB, PORT: String(PORT), ORIGIN: URL_,
			AGENTSAM_BUSINESS_TIMEZONE: 'America/New_York', AGENTSAM_INTEGRATION_WRITE_TOKEN: WRITE,
			EXPO_PUSH_URL: `http://127.0.0.1:${expo.address().port}`,
		},
		stdio: ['ignore', 'pipe', 'inherit'],
	});
	await new Promise(r => app.stdout.on('data', d => String(d).includes('Listening') && r()));
});

after(async () => {
	app?.kill('SIGKILL');
	expo?.close();
	await db?.end();
});

beforeEach(async () => {
	if (!DB) return;
	expoAnswer = null;
	for (const t of ['AgentChange', 'JobAssignment', 'JobTask', 'JobSection', 'StartWithTask', 'Job', 'Quote', 'Session', 'PushDevice', 'ProfileChange', 'Notification', 'User', 'Worker', 'LineItem', 'Business']) {
		await db.query(`DELETE FROM ${t}`);
	}
	await db.query("INSERT INTO Business (id, name, slug, updatedAt) VALUES ('b', 'Test', 'test', NOW(3))");
	await db.query("INSERT INTO Worker (id, businessId, firstName, lastName, status, updatedAt) VALUES ('ana', 'b', 'Ana', 'A', 'active', NOW(3)), ('bo', 'b', 'Bo', 'B', 'active', NOW(3))");
	for (const [id, role, workerId] of [['office', 'admin', null], ['office2', 'admin', null], ['ana', 'worker', 'ana'], ['bo', 'worker', 'bo']]) {
		await db.query('INSERT INTO User (id, role, workerId, displayName, updatedAt) VALUES (?, ?, ?, ?, NOW(3))', [id, role, workerId, id]);
		await db.query('INSERT INTO Session (id, userId, token, expiresAt) VALUES (?, ?, ?, ?)', [`s-${id}`, id, `t-${id}`, new Date(Date.now() + DAY)]);
		assert.equal((await as(id, 'POST', '/api/push-devices', { token: PHONES[id], app: role })).status, 201);
	}
	await addJob('j');
	await settle();
	sent = [];
});

async function as(who, method, path, body, form) {
	const res = await fetch(URL_ + path, {
		method,
		headers: { cookie: `session=t-${who}`, origin: URL_, ...(form ? {} : { 'content-type': 'application/json' }) },
		body: form ?? (body && JSON.stringify(body)),
	});
	return { status: res.status, data: await res.json() };
}

const ada = (path, body) => fetch(`${URL_}/api/integrations/agentsam/${path}`, {
	method: 'POST',
	headers: { authorization: `Bearer ${WRITE}`, 'idempotency-key': body.key ?? randomUUID(), 'content-type': 'application/json' },
	body: JSON.stringify({ reason: 'test', ...body, key: undefined }),
}).then(async r => ({ status: r.status, data: await r.json() }));

/** 14:00 UTC is 9:00 AM in New York in January. */
async function addJob(id, { when = '2099-01-06T14:00:00Z', status = 'pending', crew = [] } = {}) {
	await db.query("INSERT INTO Job (id, businessId, clientName, address, status, scheduledDate, updatedAt) VALUES (?, 'b', 'Oak Dental', 'SECRET street', ?, ?, NOW(3))", [id, status, when && new Date(when)]);
	for (const w of crew) await db.query('INSERT INTO JobAssignment (id, jobId, workerId, scheduledDate) VALUES (?, ?, ?, ?)', [`${id}-${w}`, id, w, when && new Date(when)]);
}

const settle = () => new Promise(r => setTimeout(r, 250));
/** What was sent since the last call, as "phone: title | body | open". */
async function alerts() {
	await settle();
	const lines = sent.map(m => `${m.to.slice(18, -1)}: ${m.title} | ${m.body ?? ''} | ${m.data.open}`).sort();
	assert.ok(!JSON.stringify(sent).includes('SECRET'), 'private details were sent');
	sent = [];
	return lines;
}

test('workers hear about a new, moved, cancelled and reopened job', async () => {
	assert.equal((await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'ana' })).status, 201);
	assert.deepEqual(await alerts(), ['ana: New job: Oak Dental | Tue, Jan 6 at 9:00 AM | /job/j']);

	await as('office', 'PATCH', '/api/jobs/j', { scheduledDate: '2099-01-07T10:30' });
	assert.deepEqual(await alerts(), ['ana: New time: Oak Dental | Wed, Jan 7 at 10:30 AM | /job/j']);
	await as('office', 'PATCH', '/api/jobs/j', { notes: 'SECRET', scheduledDate: '2099-01-07T10:30' });
	assert.deepEqual(await alerts(), []);
	await as('office', 'PATCH', '/api/jobs/j', { status: 'cancelled' });
	assert.deepEqual(await alerts(), ['ana: Job cancelled: Oak Dental | Wed, Jan 7 at 10:30 AM | /job/j']);
	await as('office', 'PATCH', '/api/jobs/j', { status: 'pending' });
	assert.deepEqual(await alerts(), ['ana: Job back on: Oak Dental | Wed, Jan 7 at 10:30 AM | /job/j']);
});

test('workers hear when they are taken off a job or it is deleted', async () => {
	await addJob('k', { when: '2099-01-08T05:00:00Z', crew: ['ana', 'bo'] }); // midnight: a day without a time
	assert.equal((await as('office', 'DELETE', '/api/jobs/k/assign', { assignmentId: 'k-ana' })).status, 200);
	assert.deepEqual(await alerts(), ['ana: You’re off this job: Oak Dental | Thu, Jan 8 | /']);
	assert.equal((await as('office', 'DELETE', '/api/jobs/k')).status, 200);
	assert.deepEqual(await alerts(), ['bo: Job cancelled: Oak Dental | Thu, Jan 8 | /']);
});

test('old jobs, refused changes and inactive workers cause no alerts', async () => {
	await addJob('old', { when: '2020-01-06T14:00:00Z' });
	await as('office', 'POST', '/api/jobs/old/assign', { workerId: 'ana' });
	await as('office', 'PATCH', '/api/jobs/old', { status: 'cancelled' });
	assert.equal((await as('office', 'PATCH', '/api/jobs/nope', { notes: 'x' })).status, 404);
	await db.query("UPDATE Worker SET status = 'inactive' WHERE id = 'bo'");
	await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'bo' });
	assert.equal((await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'bo' })).status, 409);
	assert.deepEqual(await alerts(), []);
});

test('the office hears about finished jobs, except whoever finished it', async () => {
	await addJob('k', { status: 'in_progress', crew: ['ana'] });
	assert.equal((await as('ana', 'PATCH', '/api/worker/jobs/k', { status: 'completed' })).status, 200);
	assert.deepEqual(await alerts(), ['office2: Job finished: Oak Dental | Marked complete by Ana A | /job/k', 'office: Job finished: Oak Dental | Marked complete by Ana A | /job/k']);
	await addJob('l', { status: 'in_progress' });
	await as('office', 'PATCH', '/api/jobs/l', { status: 'completed' });
	assert.deepEqual(await alerts(), ['office2: Job finished: Oak Dental |  | /job/l']);
});

test('the office hears about name and W-9 requests, without the details', async () => {
	await as('ana', 'POST', '/api/worker/profile-changes', { field: 'lastName', newValue: 'SECRET' });
	assert.deepEqual(await alerts(), ['office2: Name change waiting for approval | Ana A | /crew', 'office: Name change waiting for approval | Ana A | /crew']);
	await as('ana', 'POST', '/api/worker/profile-changes', { field: 'w9ParsedTin', newValue: 'SECRET' });
	assert.equal((await alerts()).length, 2);
	const form = new FormData();
	form.append('file', new Blob(['SECRET']), 'SECRET.pdf');
	assert.equal((await as('ana', 'POST', '/api/upload?type=w9&workerId=ana', null, form)).status, 200);
	await settle();
	assert.equal(sent[0].collapseId, 'w9-ana');
	assert.deepEqual(await alerts(), ['office2: W-9 waiting for your review | Ana A | /crew', 'office: W-9 waiting for your review | Ana A | /crew']);
});

test('the office hears once about each change Ada saves, and the crew about theirs', async () => {
	const office = line => [`office2: ${line}`, `office: ${line}`];
	const key = randomUUID();
	const create = { key, clientName: 'Elm Cafe', address: 'SECRET street', total: 90 };
	const made = await ada('jobs/create', create);
	assert.equal(made.status, 201);
	const id = made.data.entity.id;
	assert.deepEqual(await alerts(), office(`Ada added a job | Elm Cafe. No date yet | /job/${id}`));

	assert.equal((await ada('jobs/create', create)).data.replayed, true);
	assert.equal((await ada('jobs/create', { ...create, dryRun: true, key: undefined })).data.dryRun, true);
	assert.equal((await ada('jobs/create', { clientName: 'x' })).status, 422);
	assert.deepEqual(await alerts(), []);

	const version = async () => (await db.query("SELECT updatedAt FROM Job WHERE id = 'j'"))[0][0].updatedAt.toISOString();
	assert.equal((await ada('jobs/assign', { jobId: 'j', workerId: 'ana', expectedUpdatedAt: await version() })).status, 201);
	assert.deepEqual(await alerts(), ['ana: New job: Oak Dental | Tue, Jan 6 at 9:00 AM | /job/j', ...office('Ada assigned Ana A | Oak Dental. Tue, Jan 6 at 9:00 AM | /job/j')]);
	assert.equal((await ada('jobs/update', { jobId: 'j', scheduledDate: '2099-01-07T13:00', notesAppend: 'SECRET', expectedUpdatedAt: await version() })).status, 200);
	assert.deepEqual(await alerts(), ['ana: New time: Oak Dental | Wed, Jan 7 at 1:00 PM | /job/j', ...office('Ada changed a job | Oak Dental. Changed: notes, time | /job/j')]);
	assert.equal((await ada('jobs/update', { jobId: 'j', status: 'cancelled', expectedUpdatedAt: await version() })).status, 200);
	assert.deepEqual(await alerts(), ['ana: Job cancelled: Oak Dental | Wed, Jan 7 at 1:00 PM | /job/j', ...office('Ada cancelled a job | Oak Dental | /job/j')]);
	assert.equal((await ada('quotes/create-draft', { clientName: 'Elm Cafe' })).status, 201);
	assert.deepEqual(await alerts(), office('Ada drafted a quote | Elm Cafe | /quotes'));
	assert.equal((await ada('services/create', { name: 'Windows', price: 20 })).status, 201);
	assert.deepEqual(await alerts(), office('Ada added a service | Windows | /'));
});

test('a change is saved even if alerts fail', async () => {
	expoAnswer = { status: 400 };
	assert.equal((await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'ana' })).status, 201);
	assert.equal((await ada('services/create', { name: 'Windows', price: 20 })).status, 201);
	await settle();
	assert.equal((await as('office', 'GET', '/api/auth/me')).status, 200);
});

test('a phone is forgotten on sign-out and when the app is deleted', async () => {
	const phones = async () => (await db.query('SELECT token FROM PushDevice ORDER BY token'))[0].map(r => r.token.slice(18, -1));
	await as('ana', 'POST', '/api/auth/logout', {});
	assert.deepEqual(await phones(), ['bo', 'office', 'office2']);
	expoAnswer = { data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] };
	await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'bo' });
	await settle();
	assert.deepEqual(await phones(), ['office', 'office2']);
});

test('only signs up phones for the right people', async () => {
	const add = (who, body) => as(who, 'POST', '/api/push-devices', body).then(r => r.status);
	assert.equal(await add('nobody', { token: PHONES.ana, app: 'worker' }), 401);
	assert.equal(await add('ana', { token: PHONES.ana, app: 'admin' }), 403);
	assert.equal(await add('office', { token: PHONES.office, app: 'worker' }), 403);
	assert.equal(await add('ana', { token: 'https://example.com', app: 'worker' }), 400);
	assert.equal(await add('bo', { token: PHONES.ana, app: 'worker' }), 201); // the phone changed hands
	await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'ana' });
	assert.deepEqual(await alerts(), []);
});

test('a phone set to Spanish gets its alerts and its errors in Spanish', async () => {
	assert.equal((await as('ana', 'POST', '/api/push-devices', { token: PHONES.ana, app: 'worker', language: 'es' })).status, 201);
	await as('office', 'POST', '/api/jobs/j/assign', { workerId: 'ana' });
	const [alert] = await alerts();
	assert.match(alert, /^ana: Trabajo nuevo: Oak Dental \| mar, 6 (de )?ene, 9:00/);

	const res = await fetch(`${URL_}/api/worker/jobs/nope`, {
		method: 'PATCH',
		headers: { cookie: 'session=t-bo', origin: URL_, 'content-type': 'application/json', 'accept-language': 'es-US' },
		body: JSON.stringify({ status: 'completed' }),
	});
	assert.equal((await res.json()).error, 'No se encontró o no está asignado a ti.');
});
