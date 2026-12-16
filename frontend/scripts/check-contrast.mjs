/**
 * WCAG contrast self-check for Pantheon design tokens across all 4 built-in themes
 * (`indigo`, `emerald`, `violet`, `slate`) and both color modes (`light`, `dark`).
 *
 * Reads the generated canonical token CSS (Primitive -> Semantic -> Component),
 * resolves var() references, composites translucent backgrounds over the panel
 * surface (real text/background combinations) and asserts that semantic
 * foreground/background pairs meet WCAG AA thresholds.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const tokenCssPath = path.join(root, 'src', 'core', 'theme', 'tokens', 'tokens.generated.css');
const fallbackCssPath = path.join(root, 'src', 'index.css');
const css = fs.readFileSync(fs.existsSync(tokenCssPath) ? tokenCssPath : fallbackCssPath, 'utf8');

function extractBlock(selectorRegex) {
  const match = css.match(selectorRegex);
  if (!match) return {};
  const start = match.index + match[0].length;
  const end = css.indexOf('}', start);
  const body = css.slice(start, end);
  const vars = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

function resolveValue(value, vars, depth = 0) {
  if (!value || depth > 8) return value;
  return value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_, name, fallback) => {
    const resolved = vars[name] ?? fallback?.trim() ?? '';
    return resolveValue(resolved, vars, depth + 1);
  });
}

const primitives = extractBlock(/:root\s*\{/);
const lightBase = {
  ...primitives,
  ...extractBlock(/:root,\s*\n?\s*:root\[data-pantheon-theme='indigo'\]\s*\{/),
};
const darkNeutral = extractBlock(/:root\[data-color-mode='dark'\]\s*\{/);

const THEMES = ['indigo', 'emerald', 'violet', 'slate'];

function getThemeVars(theme, mode) {
  const lightTheme =
    theme === 'indigo'
      ? {}
      : extractBlock(new RegExp(`:root\\[data-pantheon-theme='${theme}'\\]\\s*\\{`));
  let merged;
  if (mode === 'light') {
    merged = { ...lightBase, ...lightTheme };
  } else {
    const darkTheme = extractBlock(
      new RegExp(`:root\\[data-color-mode='dark'\\]\\[data-pantheon-theme='${theme}'\\][^{]*\\{`),
    );
    merged = { ...lightBase, ...lightTheme, ...darkNeutral, ...darkTheme };
  }
  const resolved = {};
  for (const [key, value] of Object.entries(merged)) resolved[key] = resolveValue(value, merged);
  return resolved;
}

function parseColor(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const hex = /^#([0-9a-fA-F]{3,8})$/.exec(trimmed);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) {
      h = h
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (h.length !== 6 && h.length !== 8) return null;
    return {
      r: Number.parseInt(h.slice(0, 2), 16),
      g: Number.parseInt(h.slice(2, 4), 16),
      b: Number.parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
    trimmed,
  );
  if (!rgb) return null;
  return {
    r: Number(rgb[1]),
    g: Number(rgb[2]),
    b: Number(rgb[3]),
    a: rgb[4] === undefined ? 1 : Number(rgb[4]),
  };
}

function compositeOver(color, backdrop) {
  if (color.a >= 1 || !backdrop) return [color.r, color.g, color.b];
  const a = Math.max(0, Math.min(1, color.a));
  return [
    color.r * a + backdrop.r * (1 - a),
    color.g * a + backdrop.g * (1 - a),
    color.b * a + backdrop.b * (1 - a),
  ];
}

function relLum([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a, b) {
  const l1 = relLum(a);
  const l2 = relLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const toHex = (rgb) =>
  `#${rgb
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('')}`;

// [label, fg token, bg token, threshold, hard(fail)|soft(warn)]
const PAIRS = [
  ['primary text / panel', '--ds-text-primary', '--ds-surface-base', 4.5, true],
  ['primary text / app bg', '--ds-text-primary', '--ds-surface-canvas', 4.5, true],
  ['secondary text / panel', '--ds-text-secondary', '--ds-surface-base', 4.5, true],
  ['brand action / panel', '--ds-action-primary', '--ds-surface-base', 4.5, true],
  ['brand action / app bg', '--ds-action-primary', '--ds-surface-canvas', 4.5, true],
  ['primary button fg / action bg', '--ds-action-on-primary', '--ds-action-primary', 4.5, true],
  ['tertiary text / panel', '--ds-text-tertiary', '--ds-surface-base', 3.0, false],
  ['status success / panel', '--ds-status-success', '--ds-surface-base', 3.0, false],
  ['status warning / panel', '--ds-status-warning', '--ds-surface-base', 3.0, false],
  ['status error / panel', '--ds-status-error', '--ds-surface-base', 3.0, false],
  ['status info / panel', '--ds-status-info', '--ds-surface-base', 3.0, false],
  ['status success text / soft bg', '--ds-status-success', '--ds-status-success-soft', 4.5, false],
  ['status warning text / soft bg', '--ds-status-warning', '--ds-status-warning-soft', 4.5, false],
  ['status error text / soft bg', '--ds-status-error', '--ds-status-error-soft', 4.5, false],
  ['status info text / soft bg', '--ds-status-info', '--ds-status-info-soft', 4.5, false],
];

let failed = 0;
let advisory = 0;
for (const mode of ['light', 'dark']) {
  for (const theme of THEMES) {
    const vars = getThemeVars(theme, mode);
    const panelBackdrop = parseColor(vars['--ds-surface-base']);
    console.log(`\n${mode.toUpperCase()} [${theme}]`);
    for (const [label, fgKey, bgKey, threshold, hard] of PAIRS) {
      const fgColor = parseColor(vars[fgKey]);
      const bgColor = parseColor(vars[bgKey]);
      if (!fgColor || !bgColor) {
        console.log(
          `  ? ${label}: non-color or missing token (${fgKey}=${vars[fgKey] ?? 'missing'}/${bgKey}=${vars[bgKey] ?? 'missing'})`,
        );
        failed += 1;
        continue;
      }
      const background = bgColor.a < 1 ? compositeOver(bgColor, panelBackdrop) : compositeOver(bgColor, null);
      const foreground = compositeOver(fgColor, { r: background[0], g: background[1], b: background[2], a: 1 });
      const ratio = contrast(foreground, background);
      const ok = ratio >= threshold;
      let tag = 'PASS';
      if (!ok && hard) {
        tag = 'FAIL';
        failed += 1;
      } else if (!ok) {
        tag = 'warn';
        advisory += 1;
      }
      console.log(
        `  ${tag} ${label}: ${ratio.toFixed(2)}:1 (need ${threshold}) ${toHex(foreground)} on ${toHex(background)}`,
      );
    }
  }
}

if (failed > 0) {
  console.error(`\nContrast check FAILED: ${failed} pair(s) below AA.`);
  process.exit(1);
}
if (advisory > 0) {
  console.log(`\nAdvisory (non-blocking) contrast warnings: ${advisory}`);
}
console.log(
  '\nContrast check passed (AA across 4 themes x light/dark, including primary buttons).',
);
