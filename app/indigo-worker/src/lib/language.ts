// Follows the iPhone's language, including the one chosen for Indigo alone in
// Settings. iOS restarts the app when either changes.
import { getLocales } from 'expo-localization';
import { setLang } from './i18n.ts';

setLang(getLocales()[0]?.languageCode);
