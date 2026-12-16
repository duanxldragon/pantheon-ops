import type { PantheonThemeKey } from '../../../core/theme/theme.ts';

/**
 * Brand themes override only brand-owned semantic tokens (primary action,
 * canvas tint, sidebar tint). Status tokens are never overridden by a brand.
 */
export interface BrandThemeTokens {
  light: {
    surface: { canvas: string };
    action: {
      'primary': string;
      'primary-hover': string;
      'primary-active': string;
      'primary-soft': string;
      'primary-muted': string;
    };
    sidebar: { bg: string; elevated: string };
  };
  dark: {
    action: {
      'primary': string;
      'primary-hover': string;
      'primary-active': string;
      'primary-soft': string;
      'primary-muted': string;
    };
  };
}

export const brandThemes: Record<PantheonThemeKey, BrandThemeTokens> = {
  indigo: {
    light: {
      surface: { canvas: 'var(--p-color-gray-50)' },
      action: {
        'primary': 'var(--p-color-blue-600)',
        'primary-hover': 'var(--p-color-blue-500)',
        'primary-active': 'var(--p-color-blue-700)',
        'primary-soft': 'rgba(22, 93, 255, 0.12)',
        'primary-muted': 'rgba(22, 93, 255, 0.08)',
      },
      sidebar: { bg: 'var(--p-color-night-750)', elevated: 'var(--p-color-night-900)' },
    },
    dark: {
      action: {
        'primary': '#5b88ff',
        'primary-hover': '#7aa0ff',
        'primary-active': '#4775eb',
        'primary-soft': 'rgba(91, 136, 255, 0.22)',
        'primary-muted': 'rgba(91, 136, 255, 0.14)',
      },
    },
  },
  emerald: {
    light: {
      surface: { canvas: '#f6faf8' },
      action: {
        'primary': '#007f56',
        'primary-hover': 'var(--p-color-emerald-500)',
        'primary-active': 'var(--p-color-emerald-700)',
        'primary-soft': 'rgba(0, 127, 86, 0.13)',
        'primary-muted': 'rgba(0, 127, 86, 0.08)',
      },
      sidebar: { bg: 'var(--p-color-emerald-35)', elevated: 'var(--p-color-emerald-45)' },
    },
    dark: {
      action: {
        'primary': '#1fc78f',
        'primary-hover': '#3dd9a3',
        'primary-active': '#12a878',
        'primary-soft': 'rgba(31, 199, 143, 0.22)',
        'primary-muted': 'rgba(31, 199, 143, 0.14)',
      },
    },
  },
  violet: {
    light: {
      surface: { canvas: '#f7f6fb' },
      action: {
        'primary': '#722ed1',
        'primary-hover': 'var(--p-color-violet-500)',
        'primary-active': 'var(--p-color-violet-700)',
        'primary-soft': 'rgba(114, 46, 209, 0.13)',
        'primary-muted': 'rgba(114, 46, 209, 0.08)',
      },
      sidebar: { bg: 'var(--p-color-violet-35)', elevated: 'var(--p-color-violet-45)' },
    },
    dark: {
      action: {
        'primary': '#a378f4',
        'primary-hover': '#b692f7',
        'primary-active': '#8d5ee8',
        'primary-soft': 'rgba(163, 120, 244, 0.22)',
        'primary-muted': 'rgba(163, 120, 244, 0.14)',
      },
    },
  },
  slate: {
    light: {
      surface: { canvas: '#f6f8fb' },
      action: {
        'primary': '#334155',
        'primary-hover': 'var(--p-color-slate-500)',
        'primary-active': 'var(--p-color-slate-700)',
        'primary-soft': 'rgba(51, 65, 85, 0.12)',
        'primary-muted': 'rgba(51, 65, 85, 0.08)',
      },
      sidebar: { bg: 'var(--p-color-slate-35)', elevated: 'var(--p-color-slate-45)' },
    },
    dark: {
      action: {
        'primary': '#8796ae',
        'primary-hover': '#9aa8bd',
        'primary-active': '#74839b',
        'primary-soft': 'rgba(135, 150, 174, 0.24)',
        'primary-muted': 'rgba(135, 150, 174, 0.16)',
      },
    },
  },
};
