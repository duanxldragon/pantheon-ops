export const tableTokens = {
  default: {
    rowHeight: '40px',
    headerHeight: '44px',
    cellPaddingY: '10px',
    cellPaddingX: '14px',
    headerGap: '8px 12px',
    actionMinHeight: '32px',
    cardPadding: '12px 14px 6px',
    paginationPadding: '12px 14px 2px',
  },
  compact: {
    cellPaddingY: '8px',
    cellPaddingX: '12px',
    headerGap: '6px 10px',
    actionMinHeight: '28px',
    cardPadding: '10px 12px 2px',
    paginationPadding: '8px 12px 0',
  },
} as const;

export type TableTokens = typeof tableTokens;
