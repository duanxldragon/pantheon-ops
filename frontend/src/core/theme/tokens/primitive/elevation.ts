/**
 * Primitive elevation shadows (light values). Dark semantic shadows are
 * defined in semantic/dark.ts to preserve existing dark-mode parity.
 */
export const primitiveElevation = {
  none: 'none',
  sm: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 18px rgba(15, 23, 42, 0.03)',
  md: '0 12px 28px rgba(15, 23, 42, 0.055)',
  lg: '0 18px 42px rgba(15, 23, 42, 0.14)',
} as const;

export type PrimitiveElevation = typeof primitiveElevation;
