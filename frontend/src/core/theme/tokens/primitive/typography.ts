export const primitiveTypography = {
  fontFamily: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
  fontSize: {
    display: '24px',
    pageTitle: '20px',
    sectionTitle: '16px',
    body: '14px',
    small: '13px',
    caption: '12px',
    code: '13px',
  },
  lineHeight: {
    display: '32px',
    pageTitle: '28px',
    sectionTitle: '24px',
    body: '22px',
    small: '20px',
    caption: '18px',
    code: '20px',
  },
  'fontWeight': {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;

export type PrimitiveTypography = typeof primitiveTypography;
