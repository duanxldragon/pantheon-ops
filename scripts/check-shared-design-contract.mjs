#!/usr/bin/env node
/**
 * Ops shared design contract gate.
 *
 * Verifies pantheon-ops consumes Base-owned design tokens/theme/components
 * through the locked Foundation snapshot rather than maintaining a parallel
 * global Design System:
 * - lock releaseVersion matches VERSION and carries Base shared design paths
 * - canonical core/theme token/theme files exist; legacy design system directory removed
 * - index.css imports generated tokens before utilities
 * - active Ops source/scripts/config/tests contain no legacy design system path
 * - only frontend/src/core/theme may declare canonical --ds-* / --p-* tokens
 * - business modules do not drive global theme/mode attributes, duplicate token
 *   sources or declare global canonical tokens
 * - frontend prebuild runs token/architecture gates and overlay manifest does
 *   not claim Base design system paths
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEGACY_DIR = ['src', ['design', 'system'].join('-')].join('/');
const LEGACY_FRONTEND_DIR = ['frontend', LEGACY_DIR].join('/');
const rootIndex = process.argv.indexOf('--root');
const root = rootIndex >= 0 ? path.resolve(process.argv[rootIndex + 1] ?? '') : defaultRoot;
const selfPath = fileURLToPath(import.meta.url);

const findings = [];
const addFinding = (file, line, rule, message) => {
  findings.push({
    file: path.relative(root, file).replaceAll('\\', '/'),
    line,
    rule,
    message,
  });
};
const rel = (file) => path.relative(root, file).replaceAll('\\', '/');
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const lineNumberAt = (text, index) => text.slice(0, index).split(/\r?\n/u).length;
const stripComments = (source) =>
  source
    .replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, ' '))
    .replace(/^\s*\/\/.*$/gmu, '');

const relativeFiles = (directory) => {
  const absolute = path.join(root, directory);
  if (!fs.existsSync(absolute)) return [];
  const output = [];
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
        visit(full);
      } else if (entry.isFile()) {
        output.push(full);
      }
    }
  };
  visit(absolute);
  return output;
};

// ---- Lock and version binding ---------------------------------------------
const lockPath = path.join(root, 'foundation-release.lock.json');
if (!fs.existsSync(lockPath)) {
  addFinding(lockPath, 1, 'lock-missing', 'foundation-release.lock.json is required');
} else {
  const lock = readJson('foundation-release.lock.json');
  const versionPath = path.join(root, 'VERSION');
  const versionText = fs.existsSync(versionPath) ? fs.readFileSync(versionPath, 'utf8').trim() : '';
  const stableMatch = /^pantheon-base-v(\d+\.\d+\.\d+)$/u.exec(lock.releaseVersion ?? '');
  if (!stableMatch) {
    addFinding(lockPath, 1, 'lock-release-version', 'lock releaseVersion must be a stable pantheon-base-vX.Y.Z release');
  } else {
    if (versionText !== stableMatch[1]) {
      addFinding(lockPath, 1, 'version-lock-mismatch', `VERSION (${versionText}) must match lock releaseVersion (${lock.releaseVersion})`);
    }
    if (lock.releaseLine !== `release/${stableMatch[1].split('.').slice(0, 2).join('.')}`) {
      addFinding(lockPath, 1, 'release-line-mismatch', `lock releaseLine (${lock.releaseLine}) must match release/X.Y of ${lock.releaseVersion}`);
    }
  }
  if (!/^[a-f0-9]{40}$/u.test(lock.baseCommit ?? '')) {
    addFinding(lockPath, 1, 'lock-base-commit', 'lock baseCommit must be a full 40-character commit SHA');
  }
  const sharedFrontend = lock.sharedPaths?.frontend ?? [];
  for (const required of [
    'frontend/src/core',
    'frontend/config/design-token-baseline.json',
    'frontend/scripts/check-design-tokens.mjs',
    'frontend/scripts/check-frontend-architecture.mjs',
  ]) {
    if (!sharedFrontend.includes(required)) {
      addFinding(lockPath, 1, 'lock-shared-path', `lock sharedPaths.frontend must include ${required}`);
    }
  }
  if (sharedFrontend.includes(LEGACY_FRONTEND_DIR)) {
    addFinding(lockPath, 1, 'legacy-shared-path', 'lock sharedPaths.frontend must not include legacy design system directory');
  }
}

// ---- Canonical Base design files and legacy removal -----------------------
const requiredFiles = [
  'frontend/src/core/theme/index.ts',
  'frontend/src/core/theme/theme.ts',
  'frontend/src/core/theme/colorMode.ts',
  'frontend/src/core/theme/utilities.css',
  'frontend/src/core/theme/tokens/index.ts',
  'frontend/src/core/theme/tokens/tokenSource.ts',
  'frontend/src/core/theme/tokens/tokens.generated.css',
  'frontend/config/design-token-baseline.json',
  'frontend/scripts/check-design-tokens.mjs',
  'frontend/scripts/check-frontend-architecture.mjs',
  'frontend/scripts/check-contrast.mjs',
  'frontend/scripts/generate-design-tokens.mjs',
];
for (const relative of requiredFiles) {
  if (!fs.existsSync(path.join(root, relative))) {
    addFinding(path.join(root, relative), 1, 'canonical-design-file', `missing Base-owned design file ${relative}`);
  }
}
if (fs.existsSync(path.join(root, LEGACY_FRONTEND_DIR))) {
  addFinding(path.join(root, LEGACY_FRONTEND_DIR), 1, 'legacy-directory-removed', 'legacy design system directory must not exist; tokens live in frontend/src/core/theme');
}

// ---- CSS entry order ------------------------------------------------------
const indexCssPath = path.join(root, 'frontend/src/index.css');
if (fs.existsSync(indexCssPath)) {
  const css = fs.readFileSync(indexCssPath, 'utf8');
  const imports = [...css.matchAll(/^\s*@import\s+[^;]+;/gmu)].map((match) => match[0].trim());
  if (imports[0] !== "@import './core/theme/tokens/tokens.generated.css';")
    addFinding(indexCssPath, 1, 'theme-import-order', 'index.css must import ./core/theme/tokens/tokens.generated.css first');
  if (imports[1] !== "@import './core/theme/utilities.css';")
    addFinding(indexCssPath, 1, 'theme-import-order', 'index.css must import ./core/theme/utilities.css second');
}

// ---- Active old-path references and canonical token ownership -------------
const textExtensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.json', '.yml', '.yaml']);
const scanFiles = [];
for (const directory of ['frontend/src', 'frontend/scripts', 'frontend/config', 'frontend/tests']) {
  scanFiles.push(
    ...relativeFiles(directory).filter((file) => {
      if (path.resolve(file) === path.resolve(selfPath)) return false;
      const ext = path.extname(file);
      return textExtensions.has(ext) || path.basename(file) === '.prettierignore';
    }),
  );
}
for (const rootFile of ['package.json', 'business-overlay.json']) {
  const absolute = path.join(root, rootFile);
  if (fs.existsSync(absolute)) scanFiles.push(absolute);
}
const legacyPathPattern = new RegExp(
  `(?:^|['"\`\\s/@.])src\\/${['design', 'system'].join('-')}(?:\\/|['"\`\\s]|$)|(?<!docs\\/)\\b${['design', 'system'].join('-')}\\/`,
  'iu',
);
const canonicalTokenDeclaration = /(?<![\w-])(--(?:ds|p)-[a-z0-9-]+)\s*:/u;
const inlineTokenStyleKey = /['"`](--(?:ds|p)-[a-z0-9-]+)['"`]\s*:/gu;
const inlineTokenSetProperty = /setProperty\(\s*['"`](--(?:ds|p)-[a-z0-9-]+)['"`]/gu;
const themeBypassPattern =
  /data-pantheon-theme|data-color-mode|pantheon_theme|pantheon_color_mode|dataset\s*(?:\.\s*(?:pantheonTheme|colorMode)\b|\[\s*['"`](?:pantheonTheme|colorMode)['"`]\s*\])/gu;
const sharedGateSelf = path.resolve(root, 'frontend/scripts/check-frontend-architecture.mjs');
for (const file of scanFiles) {
  if (path.resolve(file) === path.resolve(selfPath) || path.resolve(file) === sharedGateSelf) continue;
  const relative = rel(file);
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.split(/\r?\n/u);
  lines.forEach((line, index) => {
    const normalized = line.replaceAll('\\', '/');
    if (legacyPathPattern.test(normalized) && !relative.includes('frontend/tests/')) {
      addFinding(file, index + 1, 'legacy-design-system-path', 'active source/script/config still references design-system');
    }
  });
  if (relative.startsWith('frontend/src/') && /\.(ts|tsx|css|scss)$/u.test(relative) && !relative.startsWith('frontend/src/core/theme/')) {
    const sanitized = stripComments(raw);
    for (const match of sanitized.matchAll(new RegExp(canonicalTokenDeclaration.source, 'gu'))) {
      addFinding(file, lineNumberAt(sanitized, match.index), 'global-token-declaration', `canonical token ${match[1]} may only be declared under frontend/src/core/theme`);
    }
    if (!relative.startsWith('frontend/src/components/')) {
      for (const pattern of [inlineTokenStyleKey, inlineTokenSetProperty]) {
        for (const match of sanitized.matchAll(new RegExp(pattern.source, 'gu'))) {
          addFinding(file, lineNumberAt(sanitized, match.index), 'global-token-declaration', `canonical token ${match[1]} may only be injected by frontend/src/core/theme`);
        }
      }
    }
  }
}

// ---- Business module design boundary --------------------------------------
for (const file of relativeFiles('frontend/src/modules/business')) {
  const relative = rel(file);
  if (!/\.(ts|tsx|css|scss)$/u.test(relative)) continue;
  const raw = fs.readFileSync(file, 'utf8');
  const sanitized = stripComments(raw);
  for (const match of sanitized.matchAll(new RegExp(themeBypassPattern.source, 'gu'))) {
    addFinding(file, lineNumberAt(sanitized, match.index), 'business-theme-bypass', 'business modules must not write or duplicate Base global theme/mode state');
  }
  if (path.basename(file) === 'tokens.generated.css' || path.basename(file) === 'theme.ts' || path.basename(file) === 'colorMode.ts') {
    addFinding(file, 1, 'business-design-copy', 'business modules must not duplicate Base token/theme sources');
  }
}

// ---- Frontend prebuild wiring and overlay ownership -----------------------
const frontendPackagePath = path.join(root, 'frontend/package.json');
if (fs.existsSync(frontendPackagePath)) {
  const frontendPackage = readJson('frontend/package.json');
  const prebuild = frontendPackage.scripts?.prebuild ?? '';
  for (const requiredScript of ['tokens:check', 'check:design-tokens', 'check:frontend-architecture']) {
    if (!prebuild.includes(`npm run ${requiredScript}`)) {
      addFinding(frontendPackagePath, 1, 'prebuild-design-gate', `frontend prebuild must run ${requiredScript}`);
    }
    if (!frontendPackage.scripts?.[requiredScript]) {
      addFinding(frontendPackagePath, 1, 'design-script-missing', `frontend package must define ${requiredScript}`);
    }
  }
}
const overlayPath = path.join(root, 'business-overlay.json');
if (fs.existsSync(overlayPath)) {
  const overlay = readJson('business-overlay.json');
  const protectedPaths = [
    'frontend/src/core',
    LEGACY_FRONTEND_DIR,
    'frontend/src/index.css',
    'frontend/package.json',
    'frontend/config/design-token-baseline.json',
    'frontend/scripts/check-design-tokens.mjs',
    'frontend/scripts/check-frontend-architecture.mjs',
    'frontend/scripts/generate-design-tokens.mjs',
  ];
  for (const declaredPath of [...(overlay.businessPaths ?? []), ...(overlay.repositoryOverlayPaths ?? [])]) {
    const normalized = String(declaredPath).replaceAll('\\', '/').replace(/\/$/u, '');
    for (const protectedPath of protectedPaths) {
      if (normalized === protectedPath || normalized.startsWith(`${protectedPath}/`)) {
        addFinding(overlayPath, 1, 'overlay-claims-base-design', `business-overlay must not claim Base design path ${protectedPath}`);
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`Ops shared design contract check FAILED: ${findings.length} finding(s)`);
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line} [${finding.rule}] ${finding.message}`);
  }
  process.exit(1);
}
const lockSummary = fs.existsSync(lockPath) ? readJson('foundation-release.lock.json') : {};
console.log(
  `Ops shared design contract check passed (${scanFiles.length} files scanned, ${relativeFiles('frontend/src/modules/business').length} business files, lock ${lockSummary.releaseVersion ?? 'missing'}).`,
);
