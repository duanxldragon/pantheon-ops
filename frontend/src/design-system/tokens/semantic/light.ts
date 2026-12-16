/**
 * Semantic tokens — Light mode (default indigo brand).
 * Brand-specific overrides live in semantic/brands.ts; status semantics are
 * intentionally brand-independent.
 */
export const semanticLight = {
  surface: {
    canvas: 'var(--p-color-gray-50)',
    base: 'var(--p-color-white)',
    subtle: 'var(--p-color-gray-50)',
    elevated: 'var(--p-color-white)',
    overlay: 'var(--p-color-white)',
    inverse: 'var(--p-color-night-750)',
    control: 'var(--p-color-white)',
  },
  text: {
    primary: 'var(--p-color-gray-800)',
    secondary: 'var(--p-color-gray-500)',
    tertiary: 'var(--p-color-gray-400)',
    disabled: 'var(--p-color-gray-300)',
    inverse: 'var(--p-color-white)',
    link: 'var(--ds-action-primary)',
  },
  border: {
    default: 'rgba(229, 230, 235, 0.82)',
    strong: 'rgba(209, 213, 219, 0.78)',
    focus: 'var(--ds-action-primary)',
    disabled: 'var(--p-color-gray-200)',
  },
  action: {
    'primary': 'var(--p-color-blue-600)',
    'primary-hover': 'var(--p-color-blue-500)',
    'primary-active': 'var(--p-color-blue-700)',
    'primary-soft': 'rgba(22, 93, 255, 0.12)',
    'primary-muted': 'rgba(22, 93, 255, 0.08)',
    'on-primary': 'var(--p-color-white)',
    'danger': 'var(--p-color-red-500)',
  },
  status: {
    'success': 'var(--p-color-green-500)',
    'success-soft': 'rgba(0, 180, 42, 0.12)',
    'warning': 'var(--p-color-orange-500)',
    'warning-soft': 'rgba(255, 125, 0, 0.12)',
    'error': 'var(--p-color-red-500)',
    'error-soft': 'rgba(245, 63, 63, 0.12)',
    'info': 'var(--p-color-info-500)',
    'info-soft': 'rgba(52, 145, 250, 0.12)',
    'neutral': 'var(--p-color-gray-400)',
  },
  sidebar: {
    bg: 'var(--p-color-night-750)',
    elevated: 'var(--p-color-night-900)',
  },
  elevation: {
    low: 'var(--p-elevation-sm)',
    medium: 'var(--p-elevation-md)',
    high: 'var(--p-elevation-lg)',
  },
} as const;

export type SemanticLight = typeof semanticLight;
