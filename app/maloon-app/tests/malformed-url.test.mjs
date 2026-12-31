// A path that can't be decoded must get a plain 400.
// Needs a build, but no database.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 4390;
const URL_ROOT = `http://127.0.0.1:${PORT}`;
let server;

before(async () => {
	server = spawn('node', ['build'], {
		env: { ...process.env, DATABASE_URL: 'mysql://none:none@127.0.0.1:1/none', PORT: String(PORT), ORIGIN: URL_ROOT },
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	let log = '';
	server.stdout.on('data', d => (log += d));
	server.stderr.on('data', d => (log += d));
	for (let i = 0; !log.includes('Listening'); i++) {
		assert.ok(i < 100, `server did not start: ${log}`);
		await new Promise(r => setTimeout(r, 100));
	}
});

after(() => server?.kill());

test('malformed paths get a 400 and later requests still work', async () => {
	for (const path of ['/%E0%A4%A', '/%', '/jobs/%E0', '/api/jobs/%ZZ']) {
		// With a session cookie the hook would also query the database.
		for (const headers of [{}, { cookie: 'session=x' }]) {
			const res = await fetch(URL_ROOT + path, { redirect: 'manual', headers });
			assert.equal(res.status, 400, path);
		}
	}
	const res = await fetch(`${URL_ROOT}/login`);
	assert.equal(res.status, 200);
	assert.equal(server.exitCode, null);
});
