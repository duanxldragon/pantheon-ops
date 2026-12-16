import { primitiveColors } from './primitive/color.ts';
import { primitiveElevation } from './primitive/elevation.ts';
import { primitiveMotion, primitiveZIndex } from './primitive/motion.ts';
import { primitiveRadius } from './primitive/radius.ts';
import { legacyFineTunedSpacing, primitiveSpacing } from './primitive/spacing.ts';
import { primitiveTypography } from './primitive/typography.ts';
import { brandThemes } from './semantic/brands.ts';
import { semanticDark } from './semantic/dark.ts';
import { semanticLight } from './semantic/light.ts';
import { dialogTokens } from './component/dialog.ts';
import { formTokens } from './component/form.ts';
import { graphTokens } from './component/graph.ts';
import { logTokens } from './component/log.ts';
import { shellTokens } from './component/shell.ts';
import { tableTokens } from './component/table.ts';

export const primitiveTokens = {
  color: primitiveColors,
  spacing: primitiveSpacing,
  radius: primitiveRadius,
  typography: primitiveTypography,
  elevation: primitiveElevation,
  motion: primitiveMotion,
  zIndex: primitiveZIndex,
} as const;

export const legacyTokens = {
  spacing: legacyFineTunedSpacing,
} as const;

export const semanticTokens = {
  light: semanticLight,
  dark: semanticDark,
  brands: brandThemes,
} as const;

export const componentTokens = {
  shell: shellTokens,
  table: tableTokens,
  form: formTokens,
  dialog: dialogTokens,
  graph: graphTokens,
  log: logTokens,
} as const;

export const requiredSemanticPaths = [
  'surface.canvas',
  'surface.base',
  'surface.subtle',
  'surface.elevated',
  'surface.overlay',
  'surface.inverse',
  'text.primary',
  'text.secondary',
  'text.tertiary',
  'text.disabled',
  'text.inverse',
  'text.link',
  'border.default',
  'border.strong',
  'border.focus',
  'border.disabled',
  'action.primary',
  'action.primary-hover',
  'action.primary-active',
  'action.danger',
  'status.success',
  'status.warning',
  'status.error',
  'status.info',
  'status.neutral',
] as const;

export type { BrandThemeTokens } from './semantic/brands.ts';
export type { SemanticDark } from './semantic/dark.ts';
export type { SemanticLight } from './semantic/light.ts';
export type { PrimitiveColors } from './primitive/color.ts';
export type { PrimitiveElevation } from './primitive/elevation.ts';
export type { PrimitiveMotion, PrimitiveZIndex } from './primitive/motion.ts';
export type { PrimitiveRadius } from './primitive/radius.ts';
export type { PrimitiveSpacing } from './primitive/spacing.ts';
export type { PrimitiveTypography } from './primitive/typography.ts';
export type { DialogTokens } from './component/dialog.ts';
export type { FormTokens } from './component/form.ts';
export type { GraphTokens } from './component/graph.ts';
export type { LogTokens } from './component/log.ts';
export type { ShellTokens } from './component/shell.ts';
export type { TableTokens } from './component/table.ts';

export {
  primitiveColors,
  primitiveElevation,
  primitiveMotion,
  primitiveRadius,
  primitiveSpacing,
  primitiveTypography,
  primitiveZIndex,
  legacyFineTunedSpacing,
  semanticLight,
  semanticDark,
  brandThemes,
  shellTokens,
  tableTokens,
  formTokens,
  dialogTokens,
  graphTokens,
  logTokens,
};
