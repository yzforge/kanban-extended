import classcat from 'classcat';
import { render, unmountComponentAtNode, useState } from 'preact/compat';
import { Icon } from 'src/components/Icon/Icon';
import {
  PRIORITY_COLOR_KEYS,
  PriorityColorKey,
  PriorityConfigItem,
  SIMPLE_PRIORITY_LEVELS_EN,
  SIMPLE_PRIORITY_LEVELS_ZH,
  getDefaultPriorityLevels,
  sanitizePriorityConfig,
  sanitizePriorityId,
} from 'src/helpers/taskMetadata';
import { bi, getLocaleCode, isChineseLocale } from 'src/lang/helpers';

const COLOR_LABELS_ZH: Record<PriorityColorKey, string> = {
  red: '红色',
  orange: '橙色',
  yellow: '黄色',
  green: '绿色',
  blue: '蓝色',
  purple: '紫色',
  gray: '灰色',
};

const COLOR_LABELS_EN: Record<PriorityColorKey, string> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
  gray: 'Gray',
};

interface PrioritySettingsEditorProps {
  initialLevels: PriorityConfigItem[];
  onChange: (next: PriorityConfigItem[]) => void;
  onReset: () => PriorityConfigItem[];
}

function PrioritySettingsEditor({
  initialLevels,
  onChange,
  onReset,
}: PrioritySettingsEditorProps) {
  const [levels, setLevels] = useState<PriorityConfigItem[]>(() =>
    initialLevels.map((item) => ({ ...item }))
  );
  const isZh = isChineseLocale();

  const commit = (next: PriorityConfigItem[]) => {
    setLevels(next);
    const sanitized = sanitizePriorityConfig(next, getLocaleCode());
    onChange(sanitized);
  };

  const applyPreset = (preset: readonly PriorityConfigItem[]) => {
    const cloned = preset.map((p) => ({ ...p }));
    commit(cloned);
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= levels.length) return;
    const next = [...levels];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    commit(next);
  };

  const handleFieldChange = (
    idx: number,
    field: keyof PriorityConfigItem,
    value: string
  ) => {
    const next = levels.map((item, i) => {
      if (i !== idx) return item;
      if (field === 'id') {
        return { ...item, id: value };
      }
      if (field === 'color') {
        return { ...item, color: value as PriorityColorKey };
      }
      return { ...item, label: value };
    });
    setLevels(next);
    const sanitized = sanitizePriorityConfig(next, getLocaleCode());
    if (sanitized.length > 0) {
      onChange(sanitized);
    }
  };

  const handleIdBlur = (idx: number) => {
    const cleaned = sanitizePriorityId(levels[idx]?.id);
    if (!cleaned) return;
    const next = levels.map((item, i) => (i === idx ? { ...item, id: cleaned } : item));
    commit(next);
  };

  const handleDelete = (idx: number) => {
    if (levels.length <= 1) return;
    const next = levels.filter((_, i) => i !== idx);
    commit(next);
  };

  const handleAdd = () => {
    if (levels.length >= 8) return;
    const usedIds = new Set(levels.map((l) => l.id.toLocaleLowerCase()));
    let candidate = `P${levels.length}`;
    let counter = levels.length;
    while (usedIds.has(candidate.toLocaleLowerCase())) {
      counter++;
      candidate = `P${counter}`;
    }
    const nextColor = PRIORITY_COLOR_KEYS[levels.length % PRIORITY_COLOR_KEYS.length];
    commit([...levels, { id: candidate, label: '', color: nextColor }]);
  };

  return (
    <div className="kp-priority-settings">
      <div className="kp-priority-presets">
        <span className="kp-priority-presets-label">{bi('快速预设:', 'Presets:')}</span>
        <button
          type="button"
          className="kp-preset-btn"
          onClick={() => applyPreset(getDefaultPriorityLevels(getLocaleCode()))}
        >
          {bi('开发四级 (P0–P3)', 'Dev 4-level (P0–P3)')}
        </button>
        <button
          type="button"
          className="kp-preset-btn"
          onClick={() => applyPreset(SIMPLE_PRIORITY_LEVELS_ZH)}
        >
          {bi('简洁三级 (高/中/低)', '3-level (高/中/低)')}
        </button>
        <button
          type="button"
          className="kp-preset-btn"
          onClick={() => applyPreset(SIMPLE_PRIORITY_LEVELS_EN)}
        >
          High / Medium / Low
        </button>
        <button
          type="button"
          className="kp-preset-btn"
          onClick={() => {
            const restored = onReset();
            setLevels(restored.map((p) => ({ ...p })));
          }}
        >
          {bi('恢复默认', 'Reset')}
        </button>
      </div>

      <div className="kp-priority-rows">
        {levels.map((item, idx) => (
          <div key={`${idx}-${item.color}`} className="kp-priority-row">
            <div className="kp-priority-row-order">
              <button
                type="button"
                className="kp-priority-order-btn clickable-icon"
                disabled={idx === 0}
                aria-label={bi('上移', 'Move up')}
                onClick={() => handleMove(idx, -1)}
              >
                <Icon name="lucide-chevron-up" />
              </button>
              <button
                type="button"
                className="kp-priority-order-btn clickable-icon"
                disabled={idx === levels.length - 1}
                aria-label={bi('下移', 'Move down')}
                onClick={() => handleMove(idx, 1)}
              >
                <Icon name="lucide-chevron-down" />
              </button>
            </div>

            <span className={classcat(['kp-pill', 'kp-priority-pill', `kp-tone-${item.color}`])}>
              #{sanitizePriorityId(item.id) || '?'}
            </span>

            <input
              type="text"
              className="kp-priority-id-input"
              value={item.id}
              placeholder={bi('标签名 (如 P0 / 高)', 'Tag (e.g. P0 / High)')}
              aria-label={bi('优先级标签名', 'Priority tag')}
              onInput={(e) => handleFieldChange(idx, 'id', (e.target as HTMLInputElement).value)}
              onBlur={() => handleIdBlur(idx)}
            />

            <input
              type="text"
              className="kp-priority-label-input"
              value={item.label}
              placeholder={bi('说明（可选，如 紧急）', 'Subtitle (optional)')}
              aria-label={bi('优先级说明', 'Priority subtitle')}
              onInput={(e) => handleFieldChange(idx, 'label', (e.target as HTMLInputElement).value)}
            />

            <select
              className="kp-priority-color-select dropdown"
              value={item.color}
              aria-label={bi('优先级颜色', 'Priority color')}
              onChange={(e) =>
                handleFieldChange(idx, 'color', (e.target as HTMLSelectElement).value)
              }
            >
              {PRIORITY_COLOR_KEYS.map((colorKey) => (
                <option key={colorKey} value={colorKey}>
                  {isZh ? COLOR_LABELS_ZH[colorKey] : COLOR_LABELS_EN[colorKey]}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="kp-priority-delete-btn clickable-icon"
              disabled={levels.length <= 1}
              aria-label={bi('删除此优先级', 'Delete priority level')}
              onClick={() => handleDelete(idx)}
            >
              <Icon name="lucide-trash-2" />
            </button>
          </div>
        ))}
      </div>

      {levels.length < 8 && (
        <button type="button" className="kp-btn-secondary kp-btn-sm" onClick={handleAdd}>
          <Icon name="lucide-plus" />
          <span>{bi('添加优先级', 'Add priority level')}</span>
        </button>
      )}
    </div>
  );
}

export function renderPrioritySettings(
  containerEl: HTMLElement,
  initialLevels: PriorityConfigItem[],
  onChange: (next: PriorityConfigItem[]) => void,
  onReset: () => PriorityConfigItem[]
) {
  render(
    <PrioritySettingsEditor
      initialLevels={initialLevels}
      onChange={onChange}
      onReset={onReset}
    />,
    containerEl
  );
}

export function cleanupPrioritySettings(containerEl: HTMLElement) {
  unmountComponentAtNode(containerEl);
}
