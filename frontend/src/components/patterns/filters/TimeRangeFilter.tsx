import React, { useCallback, useMemo, useState } from 'react';
import { Button, DatePicker, Space, Typography } from '@arco-design/web-react';
import { IconCalendar } from '@arco-design/web-react/icon';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import './TimeRangeFilter.css';

const RangePicker = DatePicker.RangePicker;

export const TIME_RANGE_FILTER_FORMAT = 'YYYY-MM-DD HH:mm';
// Query payload keeps seconds so `endOf('minute')` really includes the whole
// minute — the display format above would truncate :59 back to :00 and the
// backend's inclusive <= compare would drop the freshest events.
const TIME_RANGE_PAYLOAD_FORMAT = 'YYYY-MM-DD HH:mm:ss';

export interface TimeRangeFilterValue {
  startedAt?: string;
  endedAt?: string;
}

export interface TimeRangePreset {
  labelKey: string;
  fallbackLabelKey?: string;
  minutes?: number;
  hours?: number;
  preset?: 'today' | 'yesterday';
}

export interface TimeRangeFilterProps {
  value: TimeRangeFilterValue;
  onChange: (value: Required<TimeRangeFilterValue>) => void;
  presets?: readonly TimeRangePreset[];
  allowClear?: boolean;
  onClear?: () => void;
}

const DEFAULT_TIME_PRESETS: readonly TimeRangePreset[] = [
  {
    labelKey: 'common.timeRange.preset.last5Minutes',
    fallbackLabelKey: 'auth.login_log.time_preset.last_5_minutes',
    minutes: 5,
  },
  {
    labelKey: 'common.timeRange.preset.last30Minutes',
    fallbackLabelKey: 'auth.login_log.time_preset.last_30_minutes',
    minutes: 30,
  },
  {
    labelKey: 'common.timeRange.preset.last1Hour',
    fallbackLabelKey: 'auth.login_log.time_preset.last_1_hour',
    hours: 1,
  },
  {
    labelKey: 'common.timeRange.preset.last3Hours',
    fallbackLabelKey: 'auth.login_log.time_preset.last_3_hours',
    hours: 3,
  },
  {
    labelKey: 'common.timeRange.preset.last12Hours',
    fallbackLabelKey: 'auth.login_log.time_preset.last_12_hours',
    hours: 12,
  },
  {
    labelKey: 'common.timeRange.preset.last24Hours',
    fallbackLabelKey: 'auth.login_log.time_preset.last_24_hours',
    hours: 24,
  },
  {
    labelKey: 'common.timeRange.preset.last2Days',
    fallbackLabelKey: 'auth.login_log.time_preset.last_2_days',
    hours: 48,
  },
  {
    labelKey: 'common.timeRange.preset.last7Days',
    fallbackLabelKey: 'auth.login_log.time_preset.last_7_days',
    hours: 24 * 7,
  },
  {
    labelKey: 'common.timeRange.preset.last30Days',
    fallbackLabelKey: 'auth.login_log.time_preset.last_30_days',
    hours: 24 * 30,
  },
  {
    labelKey: 'common.timeRange.preset.today',
    fallbackLabelKey: 'auth.login_log.time_preset.today',
    preset: 'today',
  },
  {
    labelKey: 'common.timeRange.preset.yesterday',
    fallbackLabelKey: 'auth.login_log.time_preset.yesterday',
    preset: 'yesterday',
  },
] as const;

function buildTimePresetRange(preset: TimeRangePreset): [dayjs.Dayjs, dayjs.Dayjs] {
  const now = dayjs();
  if (preset.preset === 'today') {
    return [now.startOf('day'), now.endOf('day')];
  }
  if (preset.preset === 'yesterday') {
    const yesterday = now.subtract(1, 'day');
    return [yesterday.startOf('day'), yesterday.endOf('day')];
  }
  if (preset.minutes) {
    return [now.subtract(preset.minutes, 'minute').startOf('minute'), now.endOf('minute')];
  }
  return [now.subtract(preset.hours || 0, 'hour').startOf('minute'), now.endOf('minute')];
}

const TRIGGER_PROPS = {
  className: 'time-range-filter__popup',
  autoAlignPopupWidth: false,
  popupAlign: { bottom: 6 },
  popupStyle: {
    // 弹层按内容自适应（双月日历 ~540px + 外壳），只约束不超出视口
    maxWidth: 'calc(100vw - 32px)',
    maxHeight: 640,
  },
} as const;

/**
 * 共享时间范围筛选器：快捷预设 + 双月日历 + 时分选择。
 * 空值表示不过滤；应用后通过 onChange 回传 'YYYY-MM-DD HH:mm:ss' 起止串。
 */
const TimeRangeFilter: React.FC<TimeRangeFilterProps> = ({
  value,
  onChange,
  presets = DEFAULT_TIME_PRESETS,
  allowClear = false,
  onClear,
}) => {
  const { t } = useTranslation();
  const [popupVisible, setPopupVisible] = useState(false);
  const [draft, setDraft] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<TimeRangePreset | null>(null);

  const durationPresets = useMemo(
    () => presets.filter((preset) => !preset.preset),
    [presets],
  );
  const calendarPresets = useMemo(
    () => presets.filter((preset) => Boolean(preset.preset)),
    [presets],
  );

  const translatePreset = useCallback(
    (preset: TimeRangePreset) =>
      preset.fallbackLabelKey
        ? t([preset.labelKey, preset.fallbackLabelKey])
        : t(preset.labelKey),
    [t],
  );

  const rangeValue = useMemo<[dayjs.Dayjs, dayjs.Dayjs]>(() => {
    if (value.startedAt && value.endedAt) {
      const start = dayjs(value.startedAt);
      const end = dayjs(value.endedAt);
      if (start.isValid() && end.isValid()) {
        return [start, end];
      }
    }
    return [dayjs().subtract(24, 'hour').startOf('minute'), dayjs().endOf('minute')];
  }, [value.endedAt, value.startedAt]);

  const displayValue = draft ?? rangeValue;
  const hasValue = Boolean(value.startedAt && value.endedAt);
  let triggerLabel = t(['common.timeRange.label', 'auth.login_log.time_range.label']);
  if (hasValue) {
    triggerLabel = selectedPreset
      ? translatePreset(selectedPreset)
      : t(['common.timeRange.custom', 'auth.login_log.time_range.custom']);
  }

  const closePopup = useCallback(() => {
    setPopupVisible(false);
    setDraft(null);
  }, []);

  const applyRange = useCallback(
    (start: dayjs.Dayjs, end: dayjs.Dayjs, preset: TimeRangePreset | null) => {
      setSelectedPreset(preset);
      onChange({
        startedAt: start.format(TIME_RANGE_PAYLOAD_FORMAT),
        endedAt: end.format(TIME_RANGE_PAYLOAD_FORMAT),
      });
    },
    [onChange],
  );

  const handleShortcutApply = useCallback(
    (preset: TimeRangePreset) => {
      const [start, end] = buildTimePresetRange(preset);
      applyRange(start, end, preset);
      closePopup();
    },
    [applyRange, closePopup],
  );

  const handleClear = useCallback(() => {
    setSelectedPreset(null);
    if (onClear) {
      onClear();
    } else {
      onChange({ startedAt: '', endedAt: '' });
    }
    closePopup();
  }, [closePopup, onChange, onClear]);

  const handlePopupVisibleChange = useCallback(
    (visible?: boolean) => {
      const nextVisible = Boolean(visible);
      setPopupVisible(nextVisible);
      setDraft(nextVisible ? rangeValue : null);
    },
    [rangeValue],
  );

  const handleSelect = useCallback(
    (_dateStrings: string[], dateValues: dayjs.Dayjs[]) => {
      if (!dateValues || dateValues.length < 2) {
        return;
      }
      const nextStart = dateValues[0] ? dateValues[0].startOf('minute') : rangeValue[0];
      const nextEnd = dateValues[1] ? dateValues[1].endOf('minute') : rangeValue[1];
      setDraft([nextStart, nextEnd]);
    },
    [rangeValue],
  );

  const handleChange = useCallback(
    (_dateStrings: string[], dateValues: dayjs.Dayjs[]) => {
      if (!dateValues || dateValues.length < 2 || !dateValues[0] || !dateValues[1]) {
        return;
      }
      applyRange(dateValues[0].startOf('minute'), dateValues[1].endOf('minute'), null);
      setDraft(null);
    },
    [applyRange],
  );

  const renderShortcutRow = useCallback(
    (items: readonly TimeRangePreset[]) => {
      if (items.length === 0) {
        return null;
      }
      return (
        <div className="time-range-filter__shortcut-row">
          {items.map((preset) => (
            <Button
              key={preset.labelKey}
              size="mini"
              type="outline"
              className={`time-range-filter__shortcut ${
                selectedPreset?.labelKey === preset.labelKey && hasValue
                  ? 'time-range-filter__shortcut--active'
                  : ''
              }`}
              onClick={() => {
                handleShortcutApply(preset);
              }}
            >
              {translatePreset(preset)}
            </Button>
          ))}
        </div>
      );
    },
    [handleShortcutApply, hasValue, selectedPreset?.labelKey, translatePreset],
  );

  const renderPanel = useCallback(
    (panelNode: React.ReactNode) => {
      const [displayStart, displayEnd] = [
        displayValue[0].format(TIME_RANGE_FILTER_FORMAT),
        displayValue[1].format(TIME_RANGE_FILTER_FORMAT),
      ];

      return (
        <div className="time-range-filter__shell">
          <div className="time-range-filter__shortcuts">
            {renderShortcutRow(durationPresets)}
            {renderShortcutRow(calendarPresets)}
          </div>

          <div className="time-range-filter__summary">
            <div className="time-range-filter__summary-item">
              <Typography.Text type="secondary" className="time-range-filter__summary-label">
                {t(['common.timeRange.start', 'auth.login_log.time_range.start'])}
              </Typography.Text>
              <Typography.Text className="time-range-filter__summary-value">
                {displayStart}
              </Typography.Text>
            </div>
            <Typography.Text type="secondary" className="time-range-filter__summary-separator">
              {t(['common.timeRange.to', 'auth.login_log.time_range.to'])}
            </Typography.Text>
            <div className="time-range-filter__summary-item time-range-filter__summary-item--end">
              <Typography.Text type="secondary" className="time-range-filter__summary-label">
                {t(['common.timeRange.end', 'auth.login_log.time_range.end'])}
              </Typography.Text>
              <Typography.Text className="time-range-filter__summary-value">
                {displayEnd}
              </Typography.Text>
            </div>
          </div>

          <div className="time-range-filter__panel-body">{panelNode}</div>
        </div>
      );
    },
    [calendarPresets, displayValue, durationPresets, renderShortcutRow, t],
  );

  return (
    <RangePicker
      allowClear={allowClear}
      dayStartOfWeek={1}
      format={TIME_RANGE_FILTER_FORMAT}
      extra={
        <Space size={4}>
          {allowClear && hasValue ? (
            <Button type="text" size="mini" onClick={handleClear}>
              {t('common.clear')}
            </Button>
          ) : null}
          <Button
            type="text"
            size="mini"
            onClick={() => {
              closePopup();
            }}
          >
            {t('common.cancel')}
          </Button>
        </Space>
      }
      showTime={{ format: 'HH:mm' }}
      value={rangeValue}
      popupVisible={popupVisible}
      position="bl"
      triggerElement={
        <Button className="time-range-filter__trigger" htmlType="button" type="outline">
          <span className="time-range-filter__trigger-label">{triggerLabel}</span>
          <IconCalendar className="time-range-filter__trigger-icon" />
        </Button>
      }
      triggerProps={TRIGGER_PROPS}
      panelRender={renderPanel}
      onChange={handleChange}
      onSelect={handleSelect}
      onVisibleChange={handlePopupVisibleChange}
    />
  );
};

export default TimeRangeFilter;
