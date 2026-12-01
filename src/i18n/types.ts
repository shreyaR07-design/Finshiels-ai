export type AppLanguage = 'en' | 'kn' | 'hi';

export interface LanguageOptionMeta {
  code: AppLanguage;
  nativeName: string;
  englishName: string;
  flag: string;
  speechLocale: string;
  dateLocale: string;
}

export const SUPPORTED_LANGUAGES: LanguageOptionMeta[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    flag: '🇬🇧',
    speechLocale: 'en-IN',
    dateLocale: 'en-IN',
  },
  {
    code: 'kn',
    nativeName: 'ಕನ್ನಡ',
    englishName: 'Kannada',
    flag: '🇮🇳',
    speechLocale: 'kn-IN',
    dateLocale: 'kn-IN',
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    flag: '🇮🇳',
    speechLocale: 'hi-IN',
    dateLocale: 'hi-IN',
  },
];

export const LANGUAGE_STORAGE_KEY = 'finshield_language';
export const LANGUAGE_ONBOARDED_KEY = 'finshield_lang_onboarded';

export function normalizeAppLanguage(input: unknown): AppLanguage {
  if (typeof input !== 'string') return 'en';
  const cleaned = input.trim().toLowerCase();
  if (cleaned === 'kn' || cleaned.startsWith('kn-') || cleaned === 'kannada') return 'kn';
  if (cleaned === 'hi' || cleaned.startsWith('hi-') || cleaned === 'hindi') return 'hi';
  return 'en';
}

export function getStoredAppLanguage(): AppLanguage {
  try {
    if (typeof localStorage !== 'undefined') {
      return normalizeAppLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY));
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function getLanguageMeta(lang: AppLanguage): LanguageOptionMeta {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang) || SUPPORTED_LANGUAGES[0];
}
