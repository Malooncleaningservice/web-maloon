// The app's two languages. English text is the key, so anything without a Spanish
// entry still reads correctly in English. Kept free of React so it can be tested.
import { es } from './es.ts';

export type Lang = 'en' | 'es';

export let lang: Lang = 'en';

export function setLang(code: string | null | undefined) {
  lang = code === 'es' ? 'es' : 'en';
}

export function tr(english: string, vars?: Record<string, unknown>): string {
  const text = lang === 'es' ? (es[english] ?? english) : english;
  const filled = vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text;
  // Spanish says "a la 1:00", and "a las" for every other hour.
  return lang === 'es' ? filled.replace(/\b(a|A) las (?=1:)/g, '$1 la ') : filled;
}

export const locale = () => (lang === 'es' ? 'es-US' : 'en-US');
