import * as obsidian from 'obsidian';

import en, { Lang } from './locale/en';
import zhCN from './locale/zh-cn';

export type LocaleCode = 'zh' | 'en';
export type PluginLanguageSetting = 'auto' | 'zh' | 'en';

let languageOverride: PluginLanguageSetting = 'auto';

export function setPluginLanguage(lang?: PluginLanguageSetting | string | null): void {
  if (lang === 'zh' || lang === 'en' || lang === 'auto') {
    languageOverride = lang;
  } else {
    languageOverride = 'auto';
  }
}

function detectObsidianLanguage(): string {
  const getLanguageFn = (obsidian as unknown as { getLanguage?: () => string }).getLanguage;
  if (typeof getLanguageFn === 'function') {
    const lang = getLanguageFn();
    if (lang) return lang;
  }

  if (typeof window !== 'undefined') {
    const stored = window.localStorage?.getItem('language');
    if (stored) return stored;
  }

  if (typeof obsidian.moment?.locale === 'function') {
    const momentLocale = obsidian.moment.locale();
    if (momentLocale) return momentLocale;
  }

  if (typeof document !== 'undefined' && document.documentElement?.lang) {
    return document.documentElement.lang;
  }

  return 'en';
}

export function isChineseLocale(): boolean {
  if (languageOverride === 'zh') return true;
  if (languageOverride === 'en') return false;
  const normalized = detectObsidianLanguage().trim().toLowerCase();
  return normalized === 'zh' || normalized.startsWith('zh-');
}

export function getLocaleCode(): LocaleCode {
  return isChineseLocale() ? 'zh' : 'en';
}

export function bi(zh: string, enStr: string): string {
  return isChineseLocale() ? zh : enStr;
}

function resolveLocale(): Partial<Lang> {
  return isChineseLocale() ? zhCN : en;
}

export function t(str: keyof typeof en): string {
  const locale = resolveLocale();
  return (locale && locale[str]) || en[str];
}
