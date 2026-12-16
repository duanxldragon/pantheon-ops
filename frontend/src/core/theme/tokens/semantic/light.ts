/**
 * Semantic tokens — Light mode (default indigo brand).
 * Brand-specific overrides live in semantic/brands.ts; status semantics are
 * intentionally brand-independent. Section tuple order is defined in semanticMode.ts.
 */
import { defineSemanticMode } from './semanticMode.ts';

export const semanticLight = defineSemanticMode({
  surface: [
    'var(--p-color-gray-50)',
    'var(--p-color-white)',
    'var(--p-color-gray-50)',
    'var(--p-color-white)',
    'var(--p-color-white)',
    'var(--p-color-night-750)',
    'var(--p-color-white)',
  ],
  text: [
    'var(--p-color-gray-800)',
    'var(--p-color-gray-500)',
    'var(--p-color-gray-400)',
    'var(--p-color-gray-300)',
    'var(--p-color-white)',
    'var(--ds-action-primary)',
  ],
  border: [
    'rgba(229, 230, 235, 0.82)',
    'rgba(209, 213, 219, 0.78)',
    'var(--ds-action-primary)',
    'var(--p-color-gray-200)',
  ],
  action: [
    'var(--p-color-blue-600)',
    'var(--p-color-blue-500)',
    'var(--p-color-blue-700)',
    'rgba(22, 93, 255, 0.12)',
    'rgba(22, 93, 255, 0.08)',
    'var(--p-color-white)',
    'var(--p-color-red-500)',
  ],
  status: [
    'var(--p-color-green-500)',
    'rgba(0, 180, 42, 0.12)',
    'var(--p-color-orange-500)',
    'rgba(255, 125, 0, 0.12)',
    'var(--p-color-red-500)',
    'rgba(245, 63, 63, 0.12)',
    'var(--p-color-info-500)',
    'rgba(52, 145, 250, 0.12)',
    'var(--p-color-gray-400)',
  ],
  sidebar: ['var(--p-color-night-750)', 'var(--p-color-night-900)'],
  elevation: ['var(--p-elevation-sm)', 'var(--p-elevation-md)', 'var(--p-elevation-lg)'],
});

export type SemanticLight = typeof semanticLight;
