/**
 * Shell component tokens. Values match the existing shell layout so the
 * canonical tokens can replace legacy --shell-* variables without visual drift.
 */
export const shellTokens = {
  default: {
    sidebarWidth: '224px',
    sidebarCollapsedWidth: '64px',
    headerHeight: '52px',
    brandHeight: '52px',
    pageGap: '16px',
    pageHeaderGap: '12px',
    panelBodyPadding: '18px',
    panelHeadMinHeight: '56px',
    pageSplitGap: '16px',
    pageMainGap: '16px',
    pageSideGap: '12px',
    listActionsGap: '8px 12px',
    actionBarGap: '8px 12px',
    actionBarMinHeight: '32px',
    governanceSelectWidth: '200px',
  },
  compact: {
    pageGap: '12px',
    pageHeaderGap: '10px',
    panelBodyPadding: '14px',
    panelHeadMinHeight: '52px',
    pageSplitGap: '12px',
    pageMainGap: '12px',
    pageSideGap: '10px',
    listActionsGap: '6px 10px',
    actionBarGap: '6px 10px',
    actionBarMinHeight: '28px',
  },
} as const;

export type ShellTokens = typeof shellTokens;
