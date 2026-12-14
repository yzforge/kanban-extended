import { CustomLocale } from '../types/locale';
import { english as en } from './default';
import { Mandarin as zh } from './zh';

export const l10n: Record<string, CustomLocale> = {
  en,
  default: en,
  zh,
};

export default l10n;
