import en, { Lang } from './locale/en';
import zhCN from './locale/zh-cn';

export type LocaleCode = 'zh' | 'en';

export function isChineseLocale(): boolean {
  const raw =
    typeof window !== 'undefined' ? window.localStorage?.getItem('language') || '' : '';
  const normalized = raw.trim().toLowerCase();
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
