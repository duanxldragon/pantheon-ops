/**
 * Semantic tokens — Dark mode (default indigo brand).
 * Status colors keep their semantic meaning and hue family; only soft
 * backgrounds gain more opacity on dark surfaces. Section tuple order is
 * defined in semanticMode.ts.
 */
import { defineSemanticMode } from './semanticMode.ts';

export const semanticDark = defineSemanticMode({
  surface: [
    'var(--p-color-night-800)',
    'var(--p-color-night-725)',
    'var(--p-color-night-650)',
    'var(--p-color-night-600)',
    'var(--p-color-night-725)',
    'var(--p-color-gray-50)',
    'var(--p-color-night-875)',
  ],
  text: [
    'var(--p-color-night-100)',
    'var(--p-color-night-300)',
    'var(--p-color-night-400)',
    'var(--p-color-night-500)',
    'var(--p-color-night-800)',
    'var(--ds-action-primary)',
  ],
  border: [
    'rgba(255, 255, 255, 0.1)',
    'rgba(255, 255, 255, 0.18)',
    'var(--ds-action-primary)',
    'rgba(255, 255, 255, 0.06)',
  ],
  action: [
    'var(--p-color-blue-400)',
    'var(--p-color-blue-300)',
    'var(--p-color-blue-500)',
    'rgba(91, 136, 255, 0.22)',
    'rgba(91, 136, 255, 0.14)',
    'var(--p-color-night-850)',
    'var(--p-color-red-500)',
  ],
  status: [
    'var(--p-color-green-400)',
    'rgba(0, 180, 42, 0.2)',
    'var(--p-color-orange-500)',
    'rgba(255, 125, 0, 0.2)',
    'var(--p-color-red-400)',
    'rgba(245, 63, 63, 0.2)',
    'var(--p-color-info-400)',
    'rgba(52, 145, 250, 0.2)',
    'var(--p-color-night-400)',
  ],
  sidebar: ['var(--p-color-night-775)', 'var(--p-color-night-700)'],
  elevation: [
    '0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 18px rgba(0, 0, 0, 0.32)',
    '0 12px 28px rgba(0, 0, 0, 0.45)',
    '0 18px 42px rgba(0, 0, 0, 0.58)',
  ],
});

export type SemanticDark = typeof semanticDark;
