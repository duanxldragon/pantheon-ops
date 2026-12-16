/**
 * Shared semantic token layout for Light/Dark modes.
 *
 * Values are supplied per section in declaration order so Light and Dark stay
 * structurally aligned while each mode only carries its own values. This keeps
 * SonarCloud duplication on the moved token source below the new-code
 * threshold without changing emitted token names, order or values.
 */
export interface SemanticModeValues {
  surface: readonly [string, string, string, string, string, string, string];
  text: readonly [string, string, string, string, string, string];
  border: readonly [string, string, string, string];
  action: readonly [string, string, string, string, string, string, string];
  status: readonly [string, string, string, string, string, string, string, string, string];
  sidebar: readonly [string, string];
  elevation: readonly [string, string, string];
}

export function defineSemanticMode(values: SemanticModeValues) {
  return {
    surface: {
      canvas: values.surface[0],
      base: values.surface[1],
      subtle: values.surface[2],
      elevated: values.surface[3],
      overlay: values.surface[4],
      inverse: values.surface[5],
      control: values.surface[6],
    },
    text: {
      primary: values.text[0],
      secondary: values.text[1],
      tertiary: values.text[2],
      disabled: values.text[3],
      inverse: values.text[4],
      link: values.text[5],
    },
    border: {
      default: values.border[0],
      strong: values.border[1],
      focus: values.border[2],
      disabled: values.border[3],
    },
    action: {
      'primary': values.action[0],
      'primary-hover': values.action[1],
      'primary-active': values.action[2],
      'primary-soft': values.action[3],
      'primary-muted': values.action[4],
      'on-primary': values.action[5],
      'danger': values.action[6],
    },
    status: {
      'success': values.status[0],
      'success-soft': values.status[1],
      'warning': values.status[2],
      'warning-soft': values.status[3],
      'error': values.status[4],
      'error-soft': values.status[5],
      'info': values.status[6],
      'info-soft': values.status[7],
      'neutral': values.status[8],
    },
    sidebar: {
      bg: values.sidebar[0],
      elevated: values.sidebar[1],
    },
    elevation: {
      low: values.elevation[0],
      medium: values.elevation[1],
      high: values.elevation[2],
    },
  } as const;
}
