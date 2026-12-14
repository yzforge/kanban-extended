import { StateManager } from 'src/StateManager';
import { isChineseLocale } from 'src/lang/helpers';

import l10n from './flatpickr/l10n';
import { CustomLocale } from './flatpickr/types/locale';

export function getDefaultLocale(stateManager?: StateManager): CustomLocale {
  const firstDayOfWeek = stateManager?.getSetting('date-picker-week-start');
  const curLocale = isChineseLocale() ? l10n.zh : l10n.en;

  if (firstDayOfWeek !== undefined && firstDayOfWeek !== null) {
    return {
      ...curLocale,
      firstDayOfWeek,
    };
  }

  return curLocale;
}
