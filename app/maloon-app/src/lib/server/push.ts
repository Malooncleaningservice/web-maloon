import { pickLang, type Lang } from '$lib/i18n/translate';
import { prisma } from '$lib/prisma';

// ---------------------------------------------------------------------------
// Sends alerts to the iPhone apps through Expo's push service.
// https://docs.expo.dev/push-notifications/sending-notifications/
//
// Alerts pass through Expo and Apple and show on locked phones. Send only names
// of jobs and people, and times: no addresses, notes, prices or W-9 details.
// ---------------------------------------------------------------------------

export type Alert = {
	title: string;
	body?: string;
	/** The screen a tap opens. The apps only accept the ones they know. */
	open?: string;
	/** A later alert with the same key replaces this one on the phone. */
	replaces?: string;
};

type PhoneApp = 'admin' | 'worker';
type Result = { status: 'ok' | 'error'; id?: string; details?: { error?: string } };

const BATCH = 100;
const RECEIPT_DELAY_MS = 15 * 60 * 1000;

/** Writes an alert in the language of the phone it goes to. */
export type AlertText = (lang: Lang) => Alert;

/** Call without waiting. It never throws, so a lost alert can't undo or slow down a change. */
export async function sendAlert(app: PhoneApp, userIds: string[], alert: AlertText): Promise<void> {
	try {
		if (userIds.length === 0) return;
		const devices: { token: string; language: string }[] = await prisma.pushDevice.findMany({
			where: { app, userId: { in: userIds } },
			select: { token: true, language: true },
		});
		for (const lang of ['en', 'es'] as const) {
			const tokens = devices.filter(d => pickLang(d.language, null) === lang).map(d => d.token);
			for (let i = 0; i < tokens.length; i += BATCH) {
				await sendBatch(tokens.slice(i, i + BATCH), alert(lang));
			}
		}
	} catch (err) {
		console.error('[push] not sent:', err instanceof Error ? err.message : err);
	}
}

async function sendBatch(tokens: string[], alert: Alert) {
	const tickets: Result[] = await expo('send', tokens.map(to => ({
		to,
		title: alert.title,
		body: alert.body,
		sound: 'default',
		data: { open: alert.open ?? '/' },
		...(alert.replaces ? { collapseId: alert.replaces } : {}),
	})));

	const receipts = new Map<string, string>(); // receipt id -> token
	for (const [i, ticket] of tickets.entries()) {
		if (ticket.status === 'ok' && ticket.id) receipts.set(ticket.id, tokens[i]);
		else await handleProblem(ticket, tokens[i]);
	}
	if (receipts.size === 0) return;

	// Apple's answer arrives later. Missing this after a restart only means that
	// a phone without the app is cleaned up by a later alert instead.
	setTimeout(() => {
		checkReceipts(receipts).catch(err => console.error('[push] receipts:', err instanceof Error ? err.message : err));
	}, RECEIPT_DELAY_MS).unref();
}

async function checkReceipts(receipts: Map<string, string>) {
	const results: Record<string, Result> = await expo('getReceipts', { ids: [...receipts.keys()] });
	for (const [id, result] of Object.entries(results)) {
		const token = receipts.get(id);
		if (token && result.status === 'error') await handleProblem(result, token);
	}
}

async function handleProblem(result: Result, token: string) {
	const code = result.details?.error ?? 'unknown';
	if (code === 'DeviceNotRegistered') {
		await prisma.pushDevice.deleteMany({ where: { token } }); // the app was deleted
	} else {
		console.error('[push] refused:', code);
	}
}

async function expo(path: 'send' | 'getReceipts', body: unknown) {
	const base = process.env.EXPO_PUSH_URL ?? 'https://exp.host/--/api/v2/push';
	// Only needed if "enhanced security for push notifications" is on in the Expo account.
	const access = process.env.EXPO_ACCESS_TOKEN?.trim();
	for (let attempt = 1; ; attempt++) {
		const res = await fetch(`${base}/${path}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json',
				...(access ? { Authorization: `Bearer ${access}` } : {}),
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(10_000),
		});
		if (res.ok) return (await res.json()).data;
		if (attempt >= 3 || (res.status !== 429 && res.status < 500)) {
			const code = (await res.json().catch(() => null))?.errors?.[0]?.code;
			throw new Error(`Expo answered ${res.status}${code ? ` ${code}` : ''}`);
		}
		await new Promise(resolve => setTimeout(resolve, attempt * 1000));
	}
}
