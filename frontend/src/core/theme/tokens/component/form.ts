export const formTokens = {
  default: {
    controlHeight: '32px',
    filterControlHeight: '34px',
    controlRadius: 'var(--p-radius-md)',
    actionRadius: 'var(--p-radius-sm)',
    filterBodyPadding: '14px 16px 6px',
    filterFormItemMarginBottom: '12px',
    filterLabelPaddingBottom: '4px',
    labelLineHeight: '22px',
    itemGap: '16px',
  },
  compact: {
    controlHeight: '30px',
    filterControlHeight: '32px',
    filterBodyPadding: '12px 14px 4px',
    filterFormItemMarginBottom: '10px',
    filterLabelPaddingBottom: '2px',
  },
} as const;

export type FormTokens = typeof formTokens;
