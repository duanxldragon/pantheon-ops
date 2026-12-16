export const logTokens = {
  rowHeight: '28px',
  rowPaddingY: '4px',
  rowPaddingX: '8px',
  maxHeight: '420px',
  fontSize: 'var(--p-font-size-code)',
  lineHeight: '20px',
  toolbarHeight: '36px',
} as const;

export type LogTokens = typeof logTokens;
