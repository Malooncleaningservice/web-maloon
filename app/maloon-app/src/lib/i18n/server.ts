// Puts the server's English messages into Spanish as they leave. The code, the
// database and Ada's routes stay in English.
import { translate, type Lang } from './translate.ts';

// Messages with a changing part. A captured part is looked up too, so statuses
// and field names come out in Spanish, while names and numbers stay as they are.
const PATTERNS = [
	'Cannot transition from "{from}" to "{to}"',
	'Cannot move job from "{from}" to "{to}"',
	'Field "{field}" is not editable',
	'Field "{field}" is not a valid profile change field',
	"You're about {distance} m from the job site — photos can only be taken within {limit} m. Please move closer and try again.",
	'A new access code has been generated: {code}. Give this to the worker so they can log in and set a new password.',
	'{name} requested a change to "{field}"',
	'Your change to "{field}" was {status}',
	"{name}'s assignment keeps its own time, {time}",
	'{name}: {problem}',
].map(template => ({
	template,
	names: [...template.matchAll(/\{(\w+)\}/g)].map(m => m[1]),
	regex: new RegExp(`^${template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '(.+?)')}$`),
}));

export function translateMessage(lang: Lang | undefined, message: string): string {
	if (lang !== 'es') return message;
	const exact = translate(lang, message);
	if (exact !== message) return exact;
	for (const { template, names, regex } of PATTERNS) {
		const found = message.match(regex);
		if (!found) continue;
		const out = translate(lang, template, Object.fromEntries(names.map((name, i) => [name, translate(lang, found[i + 1])])));
		if (out !== message) return out;
	}
	return message;
}

/** Translates the messages in a JSON answer: errors, notes to the person and warnings. */
export async function translateResponse(lang: Lang, response: Response): Promise<Response> {
	if (lang !== 'es' || !response.headers.get('content-type')?.includes('application/json')) return response;
	const body = await response.clone().json().catch(() => null);
	if (!body || typeof body !== 'object' || Array.isArray(body)) return response;
	for (const key of ['error', 'message'] as const) {
		if (typeof body[key] === 'string') body[key] = translateMessage(lang, body[key]);
	}
	if (Array.isArray(body.warnings)) body.warnings = body.warnings.map((w: string) => translateMessage(lang, w));
	const headers = new Headers(response.headers);
	headers.delete('content-length');
	return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers });
}
