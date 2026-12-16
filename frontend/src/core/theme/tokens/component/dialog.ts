export const dialogTokens = {
  width: {
    sm: '560px',
    md: '640px',
    lg: '760px',
    xl: '920px',
    detail: '880px',
  },
  drawerWidth: {
    sm: '560px',
    md: '720px',
    lg: '860px',
    xl: '1000px',
    detail: '960px',
  },
} as const;

export type DialogTokens = typeof dialogTokens;
