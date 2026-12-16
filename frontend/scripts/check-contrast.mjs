/**
 * WCAG contrast self-check for Pantheon design tokens across all 4 built-in themes
 * (`indigo`, `emerald`, `violet`, `slate`) and both color modes (`light`, `dark`).
 *
 * Reads the generated canonical token CSS (Primitive -> Semantic -> Component),
 * resolves var() references, and asserts that semantic foreground/background
 * pairs meet WCAG AA thresholds.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const tokenCssPath = path.join(root, 'src', 'design-system', 'tokens', 'tokens.generated.css');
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

function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}

function relLum([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a, b) {
  const l1 = relLum(hexToRgb(a));
  const l2 = relLum(hexToRgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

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
];

let failed = 0;
for (const mode of ['light', 'dark']) {
  for (const theme of THEMES) {
    const vars = getThemeVars(theme, mode);
    console.log(`\n${mode.toUpperCase()} [${theme}]`);
    for (const [label, fgKey, bgKey, threshold, hard] of PAIRS) {
      const fg = vars[fgKey];
      const bg = vars[bgKey];
      const isHex = (value) => typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value);
      if (!isHex(fg) || !isHex(bg)) {
        console.log(
          `  ? ${label}: non-hex or missing token (${fgKey}=${fg ?? 'missing'}/${bgKey}=${bg ?? 'missing'})`,
        );
        if (hard) failed += 1;
        continue;
      }
      const ratio = contrast(fg, bg);
      const ok = ratio >= threshold;
      let tag = 'warn';
      if (ok) {
        tag = 'PASS';
      } else if (hard) {
        tag = 'FAIL';
      }
      console.log(`  ${tag} ${label}: ${ratio.toFixed(2)}:1 (need ${threshold}) ${fg} on ${bg}`);
      if (!ok && hard) failed += 1;
    }
  }
}

if (failed > 0) {
  console.error(`\nContrast check FAILED: ${failed} pair(s) below AA.`);
  process.exit(1);
}
console.log(
  '\nContrast check passed (AA across 4 themes x light/dark, including primary buttons).',
);
