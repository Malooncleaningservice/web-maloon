import { pickLang } from '$lib/i18n/translate';
import { prisma } from '$lib/prisma';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { apiHandler } from '$lib/api-error';

// The iPhone apps call this each time they open, to say where alerts should go.
// Signing out removes the phone again (see deleteSession).
export const POST: RequestHandler = apiHandler(async ({ request, locals }) => {
	const user = locals.user!;
	const { token, app, language: asked } = await request.json();

	if (typeof token !== 'string' || !/^Expo(nent)?PushToken\[[\w-]{1,100}\]$/.test(token)) {
		return json({ error: 'Invalid token' }, { status: 400 });
	}
	if (app !== 'admin' && app !== 'worker') {
		return json({ error: 'Invalid app' }, { status: 400 });
	}
	if (app === 'admin' ? user.role !== 'admin' : !user.workerId) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	// A phone that changes hands belongs to whoever signed in last.
	const language = pickLang(asked, request.headers.get('accept-language'));
	const owner = { app, language, userId: user.id, sessionId: locals.sessionId };
	await prisma.pushDevice.upsert({ where: { token }, create: { token, ...owner }, update: owner });
	return json({ success: true }, { status: 201 });
});
