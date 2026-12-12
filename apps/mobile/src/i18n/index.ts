import * as SecureStore from 'expo-secure-store';
import { en } from './en';
import { sr } from './sr';

export type AppLanguage = 'en' | 'sr';
export type FutureLanguage = 'ru' | 'fr' | 'de';

type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};

export type CopyDictionary = DeepStringify<typeof en>;

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  code: AppLanguage;
  nativeLabel: string;
  englishLabel: string;
}> = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English' },
  { code: 'sr', nativeLabel: 'Srpski', englishLabel: 'Serbian' },
];

export const PLANNED_LANGUAGES: ReadonlyArray<{ code: FutureLanguage; nativeLabel: string }> = [
  { code: 'ru', nativeLabel: 'Русский' },
  { code: 'fr', nativeLabel: 'Français' },
  { code: 'de', nativeLabel: 'Deutsch' },
];

const DICTIONARIES: Record<AppLanguage, CopyDictionary> = {
  en,
  sr,
};

const LANGUAGE_STORAGE_KEY = 'bandtime.app_language.v1';

export function getDictionary(language: AppLanguage): CopyDictionary {
  return DICTIONARIES[language] ?? en;
}

export async function getStoredLanguage(): Promise<AppLanguage> {
  try {
    const val = await SecureStore.getItemAsync(LANGUAGE_STORAGE_KEY);
    if (val === 'sr' || val === 'en') return val;
    return 'en';
  } catch {
    return 'en';
  }
}

export async function setStoredLanguage(language: AppLanguage): Promise<void> {
  try {
    await SecureStore.setItemAsync(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Non-fatal
  }
}
