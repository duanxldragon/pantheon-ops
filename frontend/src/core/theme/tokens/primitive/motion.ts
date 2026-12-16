export const primitiveMotion = {
  duration: {
    fast: '120ms',
    base: '200ms',
    slow: '320ms',
  },
  ease: {
    standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
    emphasized: 'cubic-bezier(0.2, 0, 0, 1)',
  },
} as const;

export const primitiveZIndex = {
  base: '1',
  sticky: '100',
  dropdown: '1000',
  overlay: '1200',
  modal: '1300',
  notification: '1400',
} as const;

export type PrimitiveMotion = typeof primitiveMotion;
export type PrimitiveZIndex = typeof primitiveZIndex;
