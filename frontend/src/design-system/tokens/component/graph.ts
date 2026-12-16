export const graphTokens = {
  nodeWidth: '240px',
  nodeHeight: '96px',
  stageHeight: '34rem',
  stageMinHeight: '24rem',
  nodeRadius: 'var(--p-radius-lg)',
  toolbarHeight: '36px',
} as const;

export type GraphTokens = typeof graphTokens;
