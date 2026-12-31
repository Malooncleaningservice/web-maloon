// Tests for the routes Ada (AgentSam) uses, against the built app and a real
// database. They delete all data, so the database name must contain "test".
//
//   TEST_DATABASE_URL=mysql://user:pass@127.0.0.1:3306/indigo_test npm test

import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import mysql from 'mysql2/promise';

const DB = process.env.TEST_DATABASE_URL;
if (!DB || !new URL(DB).pathname.includes('test')) {
	throw new Error('Set TEST_DATABASE_URL to a database whose name contains "test". The tests delete everything in it.');
}

const READ = randomBytes(32).toString('hex');
const WRITE = randomBytes(32).toString('hex');
const ROOT = '/api/integrations/agentsam';
const WRITES = ['jobs/create', 'jobs/update', 'jobs/assign', 'quotes/create-draft', 'services/create', 'services/update'];
const PRIVATE = ['SECRET-phone', 'SECRET-email', 'SECRET street', 'SECRET note'];

let db;
let nextPort = 4310;
const servers = [];
let server;

/** Each server has its own rate limit, so tests that need a fresh one start one. */
async function start(env = {}) {
	const port = nextPort++;
	const child = spawn('node', ['build'], {
		env: {
			...process.env, TZ: 'UTC', DATABASE_URL: DB, PORT: String(port), ORIGIN: `http://127.0.0.1:${port}`,
			AGENTSAM_BUSINESS_TIMEZONE: 'America/New_York',
			AGENTSAM_INTEGRATION_TOKEN: READ, AGENTSAM_INTEGRATION_WRITE_TOKEN: WRITE, ...env,
		},
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	let log = '';
	child.stdout.on('data', d => (log += d));
	child.stderr.on('data', d => (log += d));
	servers.push(child);
	for (let i = 0; !log.includes('Listening'); i++) {
		assert.ok(i < 100, `server did not start: ${log}`);
		await new Promise(r => setTimeout(r, 100));
	}
	return { url: `http://127.0.0.1:${port}`, log: () => log };
}

async function call(path, { body, token = WRITE, key = randomUUID(), method = 'POST', on = server, headers = {} } = {}) {
	const res = await fetch(on.url + (path.startsWith('/') ? path : `${ROOT}/${path}`), {
		method,
		redirect: 'manual',
		headers: {
			...(token ? { authorization: `Bearer ${token}` } : {}),
			...(key ? { 'idempotency-key': key } : {}),
			...(body !== undefined ? { 'content-type': 'application/json' } : {}),
			...headers,
		},
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify({ reason: 'test', ...body }),
	});
	const raw = await res.text();
	for (const secret of PRIVATE) assert.ok(!raw.includes(secret), `${path} leaked ${secret}`);
	let data;
	try { data = JSON.parse(raw); } catch { data = raw; }
	return { status: res.status, data, code: data?.error?.code };
}

const rows = async (sql, values) => (await db.query(sql, values))[0];
// MySQL returns JSON columns parsed, MariaDB as text.
const parsed = value => (typeof value === 'string' ? JSON.parse(value) : value);
const count = async table => (await rows(`SELECT COUNT(*) n FROM ${table}`))[0].n;
const job = async id => (await rows('SELECT * FROM Job WHERE id = ?', [id]))[0];
const stamp = async (id, table = 'Job') => (await rows(`SELECT updatedAt FROM ${table} WHERE id = ?`, [id]))[0].updatedAt.toISOString();

async function addJob(id, { date = null, status = 'pending', notes = null } = {}) {
	await db.query(
		"INSERT INTO Job (id, businessId, clientName, address, status, scheduledDate, notes, updatedAt) VALUES (?, 'b', 'Other Client', 'SECRET street', ?, ?, ?, NOW(3))",
		[id, status, date && new Date(date), notes]
	);
}
const addAssignment = (id, jobId, workerId, date = null) =>
	db.query('INSERT INTO JobAssignment (id, jobId, workerId, scheduledDate) VALUES (?, ?, ?, ?)', [id, jobId, workerId, date && new Date(date)]);

before(async () => {
	execFileSync('npx', ['prisma', 'db', 'push'], { env: { ...process.env, DATABASE_URL: DB }, stdio: 'ignore' });
	db = await mysql.createConnection({ uri: DB, timezone: 'Z' });
});

beforeEach(async () => {
	for (const t of ['AgentChange', 'JobAssignment', 'WorkerAvailability', 'JobTask', 'JobSection', 'StartWithTask', 'Job', 'QuoteLineItem', 'QuoteAddon', 'Quote', 'Session', 'PushDevice', 'ProfileChange', 'Notification', 'User', 'Worker', 'Client', 'LineItem', 'Business']) {
		await db.query(`DELETE FROM ${t}`);
	}
	await db.query("INSERT INTO Business (id, name, slug, updatedAt) VALUES ('b', 'Test', 'test', NOW(3))");
	await db.query("INSERT INTO Client (id, businessId, name, phone, email, address, notes, updatedAt) VALUES ('c1', 'b', 'Test Client', 'SECRET-phone', 'SECRET-email', 'SECRET street', 'SECRET note', NOW(3))");
	await db.query("INSERT INTO Worker (id, businessId, firstName, lastName, status, updatedAt) VALUES ('w1', 'b', 'Ana', 'A', 'active', NOW(3)), ('w2', 'b', 'Bo', 'B', 'inactive', NOW(3))");
	// Tuesdays, 8:00 to 17:00 local time.
	await db.query("INSERT INTO WorkerAvailability (id, workerId, dayOfWeek, startTime, endTime, updatedAt) VALUES ('a1', 'w1', 2, '08:00', '17:00', NOW(3))");
	await db.query("INSERT INTO LineItem (id, businessId, name, basePrice, hasSizeMod, sizeSmall, sizeMedium, sizeLarge, isActive, updatedAt) VALUES ('l1', 'b', 'Break Room', 35, 0, NULL, NULL, NULL, 1, NOW(3)), ('l2', 'b', 'Bathroom', 35, 1, 25, 35, NULL, 1, NOW(3)), ('l3', 'b', 'Old', 5, 0, NULL, NULL, NULL, 0, NOW(3))");
	server = await start();
});

// SIGKILL, because a normal stop waits for idle connections to close.
afterEach(async () => {
	await Promise.all(servers.splice(0).map(child => {
		const exited = once(child, 'exit');
		child.kill('SIGKILL');
		return exited;
	}));
});

after(() => db?.end());

test('only the write token opens the write routes, and only those', async () => {
	for (const path of WRITES) {
		for (const token of [null, READ, `${WRITE}x`]) {
			assert.equal((await call(path, { token, body: {} })).status, 401, path);
		}
	}
	assert.equal((await call('snapshot', { method: 'GET' })).status, 401);
	assert.equal((await call('changes', { method: 'GET' })).status, 401);
	assert.equal((await call('/api/jobs', { method: 'GET' })).status, 401);
	const status = await call('write/status', { method: 'GET' });
	assert.equal(status.status, 200);
	assert.equal(status.data.actions.length, 6);
	assert.equal(await count('AgentChange'), 0);
	assert.ok(!server.log().includes(WRITE) && !server.log().includes(READ));
});

test('answers 503 until it is set up safely', async () => {
	for (const env of [
		{ AGENTSAM_INTEGRATION_WRITE_TOKEN: '' },
		{ AGENTSAM_INTEGRATION_WRITE_TOKEN: READ },
		{ AGENTSAM_BUSINESS_TIMEZONE: 'Nope/Zone' },
	]) {
		const on = await start(env);
		for (const path of WRITES) assert.equal((await call(path, { on, body: {}, token: env.AGENTSAM_INTEGRATION_WRITE_TOKEN || WRITE })).status, 503, path);
	}
	assert.equal(await count('AgentChange'), 0);
});

test('limits calls and size without filling the change log', async () => {
	assert.equal((await call('jobs/create', { body: JSON.stringify({ reason: 'x'.repeat(40000) }) })).status, 413);
	let last;
	for (let i = 0; i < 20; i++) last = await call('write/status', { method: 'GET' });
	assert.equal(last.status, 429);
	assert.equal(await count('AgentChange'), 0);
});

test('creates a job from a client, keeping private details out of the answer', async () => {
	const r = await call('jobs/create', { body: { clientId: 'c1', scheduledDate: '2027-07-06T09:00', total: 120, notes: 'SECRET note' } });
	assert.equal(r.status, 201);
	assert.deepEqual(r.data.after.address, { changed: true });
	assert.deepEqual(r.data.after.notes, { changed: true });
	assert.equal(r.data.after.scheduledDate, '2027-07-06T09:00:00-04:00');
	const saved = await job(r.data.entity.id);
	assert.equal(saved.scheduledDate.toISOString(), '2027-07-06T13:00:00.000Z');
	assert.equal(saved.address, 'SECRET street');
	assert.equal(saved.status, 'pending');
	assert.equal(saved.updatedAt.toISOString(), r.data.updatedAt);
	const [change] = await rows('SELECT * FROM AgentChange');
	assert.equal(change.id, r.data.changeId);
	assert.equal(parsed(change.after).address, 'SECRET street');
	assert.ok(!JSON.stringify(change).includes('SECRET-phone'));
});

test('refuses bad input, once per call in the change log', async () => {
	const cases = [
		[{ clientName: 'X', address: 'Y', status: 'completed' }, 422, 'unknown_field'],
		[{ clientName: 'X', address: 'Y', quoteId: 'q' }, 422, 'unknown_field'],
		[{ clientName: 'X', address: 'Y', total: -1 }, 422, 'validation'],
		[{ clientName: 'X', address: 'Y', scheduledDate: '2027-02-30' }, 422, 'validation'],
		[{ clientName: 'X' }, 422, 'validation'],
		[{ clientName: 'X', address: 'Y', reason: '' }, 422, 'validation'],
		[{ clientId: 'nope' }, 404, 'not_found'],
	];
	for (const [body, status, code] of cases) {
		const r = await call('jobs/create', { body });
		assert.deepEqual([r.status, r.code], [status, code], JSON.stringify(body));
	}
	assert.equal((await call('jobs/create', { body: { clientName: 'X', address: 'Y' }, key: null })).code, 'validation');
	assert.equal((await call('jobs/create', { body: '[' })).code, 'validation');
	assert.equal(await count('AgentChange'), cases.length + 2);
	assert.equal(await count('Job'), 0);
	const [row] = await rows("SELECT request FROM AgentChange WHERE errorCode = 'unknown_field' LIMIT 1");
	assert.ok(!('status' in parsed(row.request)) && !('quoteId' in parsed(row.request)));
});

test('a dry run writes nothing and reports the same errors', async () => {
	const ok = await call('jobs/create', { key: null, body: { clientId: 'c1', dryRun: true } });
	assert.equal(ok.status, 200);
	assert.equal(ok.data.dryRun, true);
	assert.equal(ok.data.entity.id, null);
	assert.ok(!('changeId' in ok.data));
	assert.equal((await call('jobs/create', { key: null, body: { clientId: 'nope', dryRun: true } })).code, 'not_found');
	assert.equal(await count('Job'), 0);
	assert.equal(await count('AgentChange'), 0);
});

test('a key applies once, replays after that, and cannot be reused for another change', async () => {
	const key = randomUUID();
	const body = { clientName: 'X', address: 'Y', total: 5 };
	const first = await call('jobs/create', { key, body });
	const again = await call('jobs/create', { key, body });
	assert.equal(again.status, 201);
	assert.deepEqual(again.data, { ...first.data, replayed: true });
	assert.equal((await call('jobs/create', { key, body: { ...body, total: 6 } })).code, 'idempotency_conflict');
	assert.equal((await call('jobs/create', { key, body })).data.replayed, true);
	assert.equal(await count('Job'), 1);
});

test('a refused call can be retried with the same key', async () => {
	await addJob('j1', { date: '2027-01-05T14:00:00Z' });
	await addJob('j2', { date: '2027-01-05T15:00:00Z' });
	await addAssignment('x', 'j2', 'w1');
	const key = randomUUID();
	const body = { jobId: 'j1', workerId: 'w1', expectedUpdatedAt: await stamp('j1') };
	assert.equal((await call('jobs/assign', { key, body })).code, 'schedule_conflict');
	await db.query("DELETE FROM JobAssignment WHERE id = 'x'");
	assert.equal((await call('jobs/assign', { key, body: { ...body, reason: 'other' } })).code, 'idempotency_conflict');
	assert.equal((await call('jobs/assign', { key, body })).status, 201);
	assert.deepEqual((await rows('SELECT outcome FROM AgentChange ORDER BY createdAt')).map(r => r.outcome), ['rejected', 'rejected', 'applied']);
});

test('calls at the same time apply once', async () => {
	await addJob('j1', { date: '2027-01-05T14:00:00Z' });
	await addJob('j2', { date: '2027-01-05T14:30:00Z' });
	const key = randomUUID();
	const update = { jobId: 'j1', total: 9, expectedUpdatedAt: await stamp('j1') };
	const same = await Promise.all([1, 2, 3].map(() => call('jobs/update', { key, body: update })));
	assert.deepEqual(same.map(r => r.status), [200, 200, 200]);
	assert.equal(same.filter(r => r.data.replayed).length, 2);

	// Two clashing jobs for one worker: only one can win.
	const both = await Promise.all(['j1', 'j2'].map(async jobId =>
		call('jobs/assign', { body: { jobId, workerId: 'w1', expectedUpdatedAt: await stamp(jobId) } })));
	assert.deepEqual(both.map(r => r.status).sort(), [201, 409]);
	assert.equal(await count('JobAssignment'), 1);
});

test('updates a job only if it has not changed since', async () => {
	await addJob('j1', { notes: 'SECRET note' });
	const preview = await call('jobs/update', { key: null, body: { jobId: 'j1', total: 80, dryRun: true } });
	assert.equal(preview.data.updatedAt, await stamp('j1'));
	const body = { jobId: 'j1', total: 80, notesAppend: 'more', expectedUpdatedAt: preview.data.updatedAt };
	assert.equal((await call('jobs/update', { body: { jobId: 'j1', total: 80 } })).code, 'validation');
	const r = await call('jobs/update', { body });
	assert.equal(r.status, 200);
	assert.deepEqual([r.data.before.total, r.data.after.total], [0, 80]);
	assert.equal((await job('j1')).notes, 'SECRET note\nmore');
	assert.equal((await call('jobs/update', { body })).code, 'stale');
	const next = { jobId: 'j1', expectedUpdatedAt: await stamp('j1') };
	assert.equal((await call('jobs/update', { body: next })).code, 'validation');
	assert.equal((await call('jobs/update', { body: { ...next, status: 'completed' } })).code, 'validation');
	assert.equal((await call('jobs/update', { body: { ...next, status: 'pending' } })).code, 'invalid_transition');
	assert.equal((await call('jobs/update', { body: { ...next, status: 'cancelled' } })).status, 200);
});

test('rescheduling moves the assignments that followed the job', async () => {
	const old = '2027-01-05T14:00:00Z';
	await db.query("UPDATE Worker SET status = 'active'");
	await addJob('j1', { date: old });
	await addAssignment('follows', 'j1', 'w1', old);
	await addAssignment('own', 'j1', 'w2', '2027-01-05T18:00:00Z');
	const r = await call('jobs/update', { body: { jobId: 'j1', scheduledDate: '2027-01-12T07:00', expectedUpdatedAt: await stamp('j1') } });
	assert.equal(r.status, 200);
	assert.deepEqual(r.data.warnings.sort(), [
		'Ana: Worker is not available at this time on this day',
		"Bo's assignment keeps its own time, 2027-01-05 13:00",
	]);
	const dates = Object.fromEntries((await rows('SELECT id, scheduledDate FROM JobAssignment')).map(a => [a.id, a.scheduledDate.toISOString()]));
	assert.deepEqual(dates, { follows: '2027-01-12T12:00:00.000Z', own: '2027-01-05T18:00:00.000Z' });
	assert.equal((await call('jobs/update', { body: { jobId: 'j1', scheduledDate: null, expectedUpdatedAt: await stamp('j1') } })).status, 200);
	assert.equal((await rows("SELECT scheduledDate FROM JobAssignment WHERE id = 'follows'"))[0].scheduledDate, null);
});

test('the staff route moves assignments the same way', async () => {
	await db.query("INSERT INTO User (id, email, role, updatedAt) VALUES ('u', 'a@example.test', 'admin', NOW(3))");
	await db.query("INSERT INTO Session (id, userId, token, expiresAt) VALUES ('s', 'u', 'staff', DATE_ADD(NOW(), INTERVAL 1 DAY))");
	await addJob('j1', { date: '2027-01-05T14:00:00Z' });
	await addAssignment('x', 'j1', 'w1', '2027-01-05T14:00:00Z');
	const patch = body => call('/api/jobs/j1', { method: 'PATCH', token: null, headers: { cookie: 'session=staff' }, body });
	const r = await fetch(`${server.url}/api/jobs/j1`, {
		method: 'PATCH', headers: { cookie: 'session=staff', 'content-type': 'application/json' },
		body: JSON.stringify({ scheduledDate: '2027-01-12T12:00:00.000Z' }),
	}).then(res => res.json());
	assert.deepEqual(r.warnings, ['Ana: Worker is not available at this time on this day']);
	const date = async () => (await rows("SELECT scheduledDate FROM JobAssignment WHERE id = 'x'"))[0].scheduledDate.toISOString();
	assert.equal(await date(), '2027-01-12T12:00:00.000Z');
	await db.query("UPDATE Job SET address = 'Y'");
	assert.deepEqual((await patch({ total: 5 })).data.warnings, []);
	assert.equal(await date(), '2027-01-12T12:00:00.000Z');
});

test('assigning uses the same rules as the staff route, in local time', async () => {
	await db.query("INSERT INTO User (id, email, role, updatedAt) VALUES ('u', 'a@example.test', 'admin', NOW(3))");
	await db.query("INSERT INTO Session (id, userId, token, expiresAt) VALUES ('s', 'u', 'staff', DATE_ADD(NOW(), INTERVAL 1 DAY))");
	await addJob('busy', { date: '2027-01-05T14:00:00Z' }); // Tuesday 9:00
	await addAssignment('x', 'busy', 'w1');
	const cases = [
		['2027-01-05T10:30', 'schedule_conflict', 'Worker has another job within 2 hours of this time'],
		['2027-01-05', 'schedule_conflict', 'Worker already assigned to another job on this date'],
		['2027-01-12T07:30', 'not_available', 'Worker is not available at this time on this day'],
		['2027-01-12T17:30', 'not_available', 'Worker is not available at this time on this day'],
		['2027-01-05T11:00', null],
		['2027-01-12', null],
		['2027-01-19T16:30', null],
	];
	for (const [i, [scheduledDate, code, message]] of cases.entries()) {
		for (const who of ['ada', 'staff']) {
			const id = `${who}${i}`;
			await addJob(id);
			const r = who === 'ada'
				? await call('jobs/assign', { body: { jobId: id, workerId: 'w1', scheduledDate, expectedUpdatedAt: await stamp(id) } })
				: await call(`/api/jobs/${id}/assign`, { token: null, headers: { cookie: 'session=staff' }, body: { workerId: 'w1', scheduledDate } });
			assert.equal(r.status, code ? 409 : 201, `${who} ${scheduledDate} ${JSON.stringify(r.data)}`);
			if (code) assert.equal(who === 'ada' ? r.data.error.message : r.data.error, message);
			if (code === 'schedule_conflict' && who === 'ada') {
				assert.equal(r.data.error.conflict.jobId, 'busy');
				assert.ok(!JSON.stringify(r.data).includes('Other Client'));
			}
			await db.query('DELETE FROM JobAssignment WHERE jobId = ?', [id]);
		}
	}
});

test('refuses assignments that make no sense', async () => {
	await addJob('j1');
	await addJob('gone', { status: 'cancelled' });
	const assign = async (jobId, workerId) =>
		call('jobs/assign', { body: { jobId, workerId, expectedUpdatedAt: jobId === 'nope' ? new Date().toISOString() : await stamp(jobId) } });
	assert.equal((await assign('j1', 'w2')).code, 'not_available');
	assert.equal((await assign('gone', 'w1')).code, 'invalid_transition');
	assert.equal((await assign('nope', 'w1')).code, 'not_found');
	assert.equal((await assign('j1', 'nope')).code, 'not_found');
	assert.equal((await assign('j1', 'w1')).status, 201);
	assert.equal((await assign('j1', 'w1')).code, 'already_assigned');
});

test('drafts a quote and works out the total itself', async () => {
	const r = await call('quotes/create-draft', {
		body: {
			clientId: 'c1', squareFootage: 1000, ratePerSqFt: 0.1,
			lineItems: [
				{ lineItemId: 'l1', quantity: 2 },
				{ lineItemId: 'l2', size: 'Small' },
				{ lineItemId: 'l1', price: 10.55 },
				{ name: 'Garage', price: 20 },
			],
			addons: [{ name: 'Rush', price: 5 }],
		},
	});
	assert.equal(r.status, 201);
	assert.equal(r.data.after.total, 230.55); // 100 + 70 + 25 + 10.55 + 20 + 5
	assert.deepEqual(r.data.after.lineItems[1], { name: 'Bathroom (Small)', price: 25, size: 'Small', quantity: 1 });
	const [quote] = await rows('SELECT * FROM Quote');
	assert.deepEqual([quote.status, quote.total, quote.clientPhone], ['draft', 230.55, 'SECRET-phone']);
	assert.equal(await count('QuoteLineItem'), 4);

	for (const [body, code] of [
		[{ total: 1 }, 'unknown_field'],
		[{ status: 'sent' }, 'unknown_field'],
		[{ lineItems: [{ lineItemId: 'l2' }] }, 'validation'],
		[{ lineItems: [{ lineItemId: 'l2', size: 'Large' }] }, 'validation'], // no price for that size
		[{ lineItems: [{ lineItemId: 'l3' }] }, 'validation'],
		[{ lineItems: [{ name: 'No price' }] }, 'validation'],
		[{ lineItems: [{ name: 'A', price: 1, total: 1 }] }, 'unknown_field'],
	]) {
		assert.equal((await call('quotes/create-draft', { body: { clientName: 'X', ...body } })).code, code, JSON.stringify(body));
	}
	assert.equal(await count('Quote'), 1);
});

test('edits the price list', async () => {
	const made = await call('services/create', { body: { name: 'Windows', price: 50, priceBySize: { small: 40, medium: 50, large: 80 } } });
	assert.equal(made.status, 201);
	assert.equal((await call('services/create', { body: { name: 'Windows', price: 1 } })).code, 'duplicate');
	const serviceId = made.data.entity.id;
	const update = await call('services/update', { body: { serviceId, price: 55, priceBySize: null, expectedUpdatedAt: made.data.updatedAt } });
	assert.deepEqual(update.data.before, { price: 50, priceBySize: { small: 40, medium: 50, large: 80 } });
	assert.deepEqual(update.data.after, { price: 55, priceBySize: null });
	assert.equal((await call('services/update', { body: { serviceId, price: 1, expectedUpdatedAt: made.data.updatedAt } })).code, 'stale');
	assert.equal((await call('services/update', { body: { serviceId, active: false, expectedUpdatedAt: update.data.updatedAt } })).status, 200);
	const [row] = await rows('SELECT * FROM LineItem WHERE id = ?', [serviceId]);
	assert.deepEqual([row.basePrice, row.hasSizeMod, row.sizeSmall, row.isActive], [55, 0, null, 0]);
	assert.equal((await call('services/update', { body: { serviceId: 'l1', name: 'Bathroom', expectedUpdatedAt: await stamp('l1', 'LineItem') } })).code, 'duplicate');
});

test('lists recent changes for Ada, redacted, and gives stale-check values in the snapshot', async () => {
	await call('jobs/create', { body: { clientId: 'c1', notes: 'SECRET note' } });
	await call('jobs/create', { body: { clientId: 'nope' } });
	const { status, data } = await call('changes?limit=10', { method: 'GET', token: READ });
	assert.equal(status, 200);
	assert.deepEqual(data.changes.map(c => c.outcome), ['rejected', 'applied']);
	assert.deepEqual(data.changes[1].after.notes, { changed: true });
	assert.equal(data.changes[1].after.status, 'pending');
	assert.ok(!('request' in data.changes[0]) && !('idempotencyKey' in data.changes[0]));
	assert.equal((await call('changes?limit=0', { method: 'GET', token: READ })).status, 422);
	const snapshot = (await call('snapshot', { method: 'GET', token: READ })).data;
	assert.equal(snapshot.jobs[0].updatedAt, await stamp(snapshot.jobs[0].id));
	assert.equal(snapshot.services[0].updatedAt, await stamp(snapshot.services[0].id, 'LineItem'));
});

test('only admins can open the page that lists the changes', async () => {
	await call('jobs/create', { body: { clientName: '<b>X</b>', address: 'Y', reason: 'Asked by phone' } });
	for (const role of ['admin', 'worker']) {
		await db.query('INSERT INTO User (id, email, role, updatedAt) VALUES (?, ?, ?, NOW(3))', [role, `${role}@example.test`, role]);
		await db.query('INSERT INTO Session (id, userId, token, expiresAt) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 1 DAY))', [role, role, role]);
	}
	const open = role => call('/admin/ada-changes', { method: 'GET', token: null, headers: role ? { cookie: `session=${role}` } : {} });
	const page = await open('admin');
	assert.equal(page.status, 200);
	assert.ok(page.data.includes('Asked by phone') && !page.data.includes('<b>X</b>'));
	assert.equal((await open('worker')).status, 302);
	assert.equal((await open(null)).status, 302);
});
