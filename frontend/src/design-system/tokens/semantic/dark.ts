/**
 * Semantic tokens — Dark mode (default indigo brand).
 * Status colors keep their semantic meaning and hue family; only soft
 * backgrounds gain more opacity on dark surfaces.
 */
export const semanticDark = {
  surface: {
    canvas: 'var(--p-color-night-800)',
    base: 'var(--p-color-night-725)',
    subtle: 'var(--p-color-night-650)',
    elevated: 'var(--p-color-night-600)',
    overlay: 'var(--p-color-night-725)',
    inverse: 'var(--p-color-gray-50)',
    control: 'var(--p-color-night-875)',
  },
  text: {
    primary: 'var(--p-color-night-100)',
    secondary: 'var(--p-color-night-300)',
    tertiary: 'var(--p-color-night-400)',
    disabled: 'var(--p-color-night-500)',
    inverse: 'var(--p-color-night-800)',
    link: 'var(--ds-action-primary)',
  },
  border: {
    default: 'rgba(255, 255, 255, 0.1)',
    strong: 'rgba(255, 255, 255, 0.18)',
    focus: 'var(--ds-action-primary)',
    disabled: 'rgba(255, 255, 255, 0.06)',
  },
  action: {
    'primary': 'var(--p-color-blue-400)',
    'primary-hover': 'var(--p-color-blue-300)',
    'primary-active': 'var(--p-color-blue-500)',
    'primary-soft': 'rgba(91, 136, 255, 0.22)',
    'primary-muted': 'rgba(91, 136, 255, 0.14)',
    'on-primary': 'var(--p-color-night-850)',
    'danger': 'var(--p-color-red-500)',
  },
  status: {
    'success': 'var(--p-color-green-500)',
    'success-soft': 'rgba(0, 180, 42, 0.2)',
    'warning': 'var(--p-color-orange-500)',
    'warning-soft': 'rgba(255, 125, 0, 0.2)',
    'error': 'var(--p-color-red-500)',
    'error-soft': 'rgba(245, 63, 63, 0.2)',
    'info': 'var(--p-color-info-500)',
    'info-soft': 'rgba(52, 145, 250, 0.2)',
    'neutral': 'var(--p-color-night-400)',
  },
  sidebar: {
    bg: 'var(--p-color-night-775)',
    elevated: 'var(--p-color-night-700)',
  },
  elevation: {
    low: '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 18px rgba(0, 0, 0, 0.32)',
    medium: '0 12px 28px rgba(0, 0, 0, 0.45)',
    high: '0 18px 42px rgba(0, 0, 0, 0.58)',
  },
} as const;

export type SemanticDark = typeof semanticDark;
