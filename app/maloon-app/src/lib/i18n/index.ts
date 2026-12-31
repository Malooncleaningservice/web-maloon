// Translation for components. The language comes from the page's data, so it is
// right for each request while the server renders and after the page loads.
import { page } from '$app/state';
import { LANG_COOKIE, localeFor, translate, type Lang } from './translate';

export const tr = (english: string, vars?: Record<string, unknown>) => translate(page.data.lang, english, vars);

export const locale = () => localeFor(page.data.lang);

/** A stored status such as "in_progress", as words. */
export const statusText = (status: string | undefined) => tr((status ?? '').replace('_', ' '));

export function setLanguage(lang: Lang) {
	document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
	location.reload();
}
