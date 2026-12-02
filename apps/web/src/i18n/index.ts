import 'dayjs/locale/bg';
import dayjs from 'dayjs';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { bg } from './bg';
import { en } from './en';

export const LANGUAGES = [
  { value: 'bg', label: 'BG' },
  { value: 'en', label: 'EN' },
] as const;
export type Language = (typeof LANGUAGES)[number]['value'];

const STORAGE_KEY = 'garage-crm.language';
const saved = localStorage.getItem(STORAGE_KEY);

/** Bulgarian unless the user picked English before. */
i18n.use(initReactI18next).init({
  resources: { bg: { translation: bg }, en: { translation: en } },
  lng: saved === 'en' ? 'en' : 'bg',
  fallbackLng: 'bg',
  interpolation: { escapeValue: false }, // React escapes already
});

function apply(lng: string) {
  localStorage.setItem(STORAGE_KEY, lng);
  document.documentElement.lang = lng;
  dayjs.locale(lng); // day and month names in the calendar and date pickers
}
apply(i18n.language);
i18n.on('languageChanged', apply);

/** The Intl locale for numbers, money and dates in the current language. */
export const intlLocale = () => (i18n.language === 'en' ? 'en-GB' : 'bg-BG');

export default i18n;
