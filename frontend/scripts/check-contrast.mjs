/**
 * WCAG contrast self-check for Pantheon design tokens across all 4 built-in themes
 * (`indigo`, `emerald`, `violet`, `slate`) and both color modes (`light`, `dark`).
 *
 * Parses real token values from `src/index.css` and asserts that primary/secondary
 * text, brand link text, and primary button foreground (`--brand-on-primary` on
 * `--brand-primary`) meet WCAG AA (4.5:1).
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const cssPath = path.join(process.cwd(), 'src', 'index.css');
const css = fs.readFileSync(cssPath, 'utf8');

function extractBlock(selectorRegex) {
  const match = css.match(selectorRegex);
  if (!match) return {};
  const start = match.index + match[0].length;
  const end = css.indexOf('}', start);
  const body = css.slice(start, end);
  const vars = {};
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(--[\w-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/);
    if (m) vars[m[1]] = m[2];
  }
  return vars;
}

const lightBase = extractBlock(/:root,\s*\n?\s*:root\[data-pantheon-theme='indigo'\]\s*\{/);
const darkNeutral = extractBlock(/:root\[data-color-mode='dark'\]\s*\{/);

const THEMES = ['indigo', 'emerald', 'violet', 'slate'];

function getThemeVars(theme, mode) {
  const lightTheme =
    theme === 'indigo'
      ? {}
      : extractBlock(new RegExp(`:root\\[data-pantheon-theme='${theme}'\\]\\s*\\{`));
  if (mode === 'light') {
    return { ...lightBase, ...lightTheme };
  }
  const darkTheme = extractBlock(
    new RegExp(`:root\\[data-color-mode='dark'\\]\\[data-pantheon-theme='${theme}'\\][^{]*\\{`),
  );
  return { ...lightBase, ...lightTheme, ...darkNeutral, ...darkTheme };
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
  ['primary text / panel', '--text-primary', '--panel-bg-solid', 4.5, true],
  ['primary text / app bg', '--text-primary', '--app-bg', 4.5, true],
  ['secondary text / panel', '--text-secondary', '--panel-bg-solid', 4.5, true],
  ['brand link / panel', '--brand-primary', '--panel-bg-solid', 4.5, true],
  ['brand link / app bg', '--brand-primary', '--app-bg', 4.5, true],
  ['primary button fg / brand bg', '--brand-on-primary', '--brand-primary', 4.5, true],
  ['tertiary text / panel', '--text-tertiary', '--panel-bg-solid', 3.0, false],
];

let failed = 0;
for (const mode of ['light', 'dark']) {
  for (const theme of THEMES) {
    const vars = getThemeVars(theme, mode);
    console.log(`\n${mode.toUpperCase()} [${theme}]`);
    for (const [label, fgKey, bgKey, threshold, hard] of PAIRS) {
      const fg = vars[fgKey];
      const bg = vars[bgKey];
      if (!fg || !bg) {
        console.log(`  ? ${label}: missing token (${fgKey}/${bgKey})`);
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
console.log('\nContrast check passed (AA across 4 themes x light/dark, including primary buttons).');
