export const primitiveRadius = {
  none: '0px',
  sm: '4px',
  md: '6px',
  lg: '8px',
  xl: '12px',
  full: '999px',
} as const;

export type PrimitiveRadius = typeof primitiveRadius;
