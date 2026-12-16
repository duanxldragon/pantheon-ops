/**
 * Primitive spacing scale (4px base grid, with a 0 token).
 * Special fine-tuned legacy values are intentionally NOT part of this base
 * scale; they live in legacyFineTunedSpacing as component-only compatibility
 * sizes until their consumers migrate (P1-05).
 */
export const primitiveSpacing = {
  '0': '0px',
  '1': '4px',
  '2': '8px',
  '3': '12px',
  '4': '16px',
  '6': '24px',
  '8': '32px',
  '10': '40px',
  '12': '48px',
  '16': '64px',
} as const;

/**
 * Component-only fine tuning kept for visual parity while legacy CSS is
 * migrated. Do not add new base steps here.
 */
export const legacyFineTunedSpacing = {
  '2xs': '2px',
  '3xs': '3px',
  'xs-plus': '6px',
  'sm-alt': '9px',
  'sm-plus': '10px',
  'sm-large': '11px',
  'md-alt': '13px',
  'md-plus': '14px',
  'lg-alt': '18px',
  'lg-plus': '20px',
  'lg-large': '22px',
  'xl-alt': '26px',
  'xl-plus': '28px',
  '2xl-alt': '34px',
  '2xl-plus': '36px',
  '3xl-alt': '56px',
  '3xl-plus': '64px',
  '4xl': '84px',
  '4xl-plus': '88px',
} as const;

export type PrimitiveSpacing = typeof primitiveSpacing;
