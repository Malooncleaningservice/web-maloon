// Indigo's two languages. English text is the key, so anything without a Spanish
// entry still reads correctly in English.
import es from './es.json' with { type: 'json' };

export type Lang = 'en' | 'es';
export const LANG_COOKIE = 'lang';

const spanish: Record<string, string> = es;

export function translate(lang: Lang | undefined, english: string, vars?: Record<string, unknown>): string {
	const text = lang === 'es' ? (spanish[english] ?? english) : english;
	return vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text;
}

/** The person's own choice first, then the first language their device asks for that we have. */
export function pickLang(choice: string | null | undefined, acceptLanguage: string | null | undefined): Lang {
	if (choice === 'en' || choice === 'es') return choice;
	for (const part of (acceptLanguage ?? '').split(',')) {
		const code = part.trim().slice(0, 2).toLowerCase();
		if (code === 'en' || code === 'es') return code;
	}
	return 'en';
}

export const localeFor = (lang: Lang | undefined) => (lang === 'es' ? 'es-US' : 'en-US');
