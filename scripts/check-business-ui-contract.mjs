#!/usr/bin/env node
/**
 * Ops Business UI Contract Gate.
 *
 * Enforces Pantheon Base + Ops UI consistency rules specifically across
 * `frontend/src/modules/business/**` — closing the governance gap where
 * Base's system-scoped checkers did not inspect Ops business modules.
 *
 * Rule tiers:
 * 1. Zero-tolerance rules (always fail closed, no baseline allowed):
 *    - no-raw-arco-modal
 *    - no-raw-arco-drawer
 *    - no-hardcoded-white-in-color-mix
 *    - no-raw-rgb-arco-token
 *    - no-undefined-color-token
 *    - no-orphaned-ops-shared-class
 *
 * 2. Ratcheted rules (cannot regress above config/business-ui-contract-baseline.json;
 *    burned down to 0 across Phase 5 layout remediation):
 *    - no-vacuous-search-toolbar
 *    - no-cross-module-css-import
 *    - require-table-card-class
 *    - require-system-list-table-class
 *    - inline-style-budget (default max 2 per new file)
 *
 * Escape hatch: append `business-ui-allow: <rule-id>` on the line with PR justification.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BASELINE_REL = 'config/business-ui-contract-baseline.json';
const DEFAULT_INLINE_STYLE_LIMIT = 2;

function parseArgs(argv) {
  const options = {
    root: DEFAULT_ROOT,
    baseline: null,
    writeBaseline: false,
    strict: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      options.root = path.resolve(argv[++i] ?? '');
    } else if (arg === '--baseline') {
      options.baseline = argv[++i] ?? '';
    } else if (arg === '--write-baseline') {
      options.writeBaseline = true;
    } else if (arg === '--strict') {
      options.strict = true;
    } else if (arg === '--json') {
      options.json = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function normalize(filePath) {
  return filePath.replaceAll(path.sep, '/');
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function collectDefinedOpsClasses(cssSource) {
  const classes = new Set();
  const pattern = /\.(ops-[a-z0-9_-]+)/gi;
  let match;
  while ((match = pattern.exec(cssSource)) !== null) {
    classes.add(match[1]);
  }
  return classes;
}

function isAllowed(line, ruleId) {
  return line.includes(`business-ui-allow: ${ruleId}`);
}

export function scanBusinessUi(rootDir, baselineData = null) {
  const businessRoot = path.join(rootDir, 'frontend', 'src', 'modules', 'business');
  const opsSharedCssPath = path.join(businessRoot, 'shared', 'ops-shared.css');
  const opsCssSource = fs.existsSync(opsSharedCssPath) ? fs.readFileSync(opsSharedCssPath, 'utf8') : '';
  const definedOpsClasses = collectDefinedOpsClasses(opsCssSource);

  const files = walkFiles(businessRoot).filter((file) => /\.(tsx|ts|css)$/.test(file));
  const hardFindings = [];
  const ratchetedFindings = [];
  const inlineStyleCounts = {};

  for (const file of files) {
    const rel = normalize(path.relative(rootDir, file));
    const ext = path.extname(file);
    const source = fs.readFileSync(file, 'utf8');
    const lines = source.split(/\r?\n/);

    // 1. Line-level zero-tolerance & ratcheted checks
    lines.forEach((line, index) => {
      const lineNo = index + 1;

      if (ext === '.tsx') {
        if (/<Modal\b/.test(line) && !isAllowed(line, 'no-raw-arco-modal')) {
          hardFindings.push({
            rule: 'no-raw-arco-modal',
            file: rel,
            line: lineNo,
            detail: 'Use AppModal instead of raw Arco <Modal> to preserve .app-dialog framing and maskClosable=false safety.',
          });
        }
        if (/<Drawer\b/.test(line) && !isAllowed(line, 'no-raw-arco-drawer')) {
          hardFindings.push({
            rule: 'no-raw-arco-drawer',
            file: rel,
            line: lineNo,
            detail: 'Use AppDrawer instead of raw Arco <Drawer> to preserve .app-drawer framing and maskClosable=false safety.',
          });
        }
        if (/onClearAll=\{\(\)\s*=>\s*(?:undefined|\{\s*\})\}/.test(line) && !isAllowed(line, 'no-vacuous-search-toolbar')) {
          ratchetedFindings.push({
            rule: 'no-vacuous-search-toolbar',
            file: rel,
            line: lineNo,
            detail: 'SearchToolbar must not use a no-op onClearAll placeholder; wire real filters or use ListHeaderActions.',
          });
        }

        // Check static ops-context-bar__* / ops-log-* class usage against ops-shared.css
        if (opsCssSource) {
          const classMatches = line.matchAll(/\b(ops-(?:context-bar|log)[-_][a-z0-9_-]+)\b/g);
          for (const match of classMatches) {
            const cls = match[1];
            // Ignore template prefix like ops-log-row-- where suffix is dynamic; check prefix match instead.
            if (cls.endsWith('--')) {
              const hasPrefix = [...definedOpsClasses].some((defined) => defined.startsWith(cls));
              if (!hasPrefix && !isAllowed(line, 'no-orphaned-ops-shared-class')) {
                hardFindings.push({
                  rule: 'no-orphaned-ops-shared-class',
                  file: rel,
                  line: lineNo,
                  detail: `Class prefix ".${cls}*" has no matching rule in ops-shared.css.`,
                });
              }
            } else if (!definedOpsClasses.has(cls) && !isAllowed(line, 'no-orphaned-ops-shared-class')) {
              hardFindings.push({
                rule: 'no-orphaned-ops-shared-class',
                file: rel,
                line: lineNo,
                detail: `Class ".${cls}" is not defined in ops-shared.css.`,
              });
            }
          }
        }

        // Cross-module CSS import check (e.g. k8s importing ../cmdb/cmdb.css)
        const cssImportMatch = line.match(/import\s+['"](\.\.\/[^'"]+\.css)['"]/);
        if (cssImportMatch && !cssImportMatch[1].includes('/shared/') && !isAllowed(line, 'no-cross-module-css-import')) {
          const importedPath = normalize(path.resolve(path.dirname(file), cssImportMatch[1]));
          const importedRel = normalize(path.relative(rootDir, importedPath));
          if (importedRel.startsWith('frontend/src/modules/business/')) {
            const fileSubmodule = rel.split('/')[4];
            const importedSubmodule = importedRel.split('/')[4];
            if (fileSubmodule && importedSubmodule && fileSubmodule !== importedSubmodule) {
              ratchetedFindings.push({
                rule: 'no-cross-module-css-import',
                file: rel,
                line: lineNo,
                detail: `Module "${fileSubmodule}" must not import sibling module CSS "${cssImportMatch[1]}"; move shared styles to business/shared/ops-shared.css.`,
              });
            }
          }
        }
      }

      if (ext === '.css') {
        if (/color-mix\([^;]*#(?:fff|ffffff|000|000000)\b/i.test(line) && !isAllowed(line, 'no-hardcoded-white-in-color-mix')) {
          hardFindings.push({
            rule: 'no-hardcoded-white-in-color-mix',
            file: rel,
            line: lineNo,
            detail: 'Avoid #fff/#000 inside color-mix() in business CSS; use semantic surface tokens (e.g. var(--panel-bg-solid)) so dark mode remains legible.',
          });
        }
        if (/\btransition\s*:\s*all\b/i.test(line) && !isAllowed(line, 'no-transition-all')) {
          hardFindings.push({
            rule: 'no-transition-all',
            file: rel,
            line: lineNo,
            detail: 'Do not use transition: all in business CSS; specify explicit properties.',
          });
        }
      }

      if (/rgb\(\s*var\(--(?:primary|gray|red|green|orange|arcoblue)-\d+\)\s*\)/i.test(line) && !isAllowed(line, 'no-raw-rgb-arco-token')) {
        hardFindings.push({
          rule: 'no-raw-rgb-arco-token',
          file: rel,
          line: lineNo,
          detail: 'Do not use raw Arco rgb(var(--primary-6)) tokens; use Pantheon semantic tokens (e.g. var(--brand-primary)).',
        });
      }

      if (/var\(\s*--color-text-secondary\s*\)/.test(line) && !isAllowed(line, 'no-undefined-color-token')) {
        hardFindings.push({
          rule: 'no-undefined-color-token',
          file: rel,
          line: lineNo,
          detail: 'Token --color-text-secondary does not exist; use var(--text-secondary).',
        });
      }
    });

    // 2. File-level list page anatomy & inline style budget checks
    if (ext === '.tsx') {
      const inlineMatches = source.match(/\bstyle=\{\{/g);
      const inlineCount = inlineMatches ? inlineMatches.length : 0;
      if (inlineCount > DEFAULT_INLINE_STYLE_LIMIT) {
        inlineStyleCounts[rel] = inlineCount;
      }

      const baseName = path.basename(file);
      const isListPage = /List\.tsx$/.test(baseName);
      if (isListPage && /<AppTable\b/.test(source)) {
        if (!source.includes('system-list__table-card') && !source.includes('business-ui-allow: require-table-card-class')) {
          ratchetedFindings.push({
            rule: 'require-table-card-class',
            file: rel,
            line: 1,
            detail: 'Business *List page rendering AppTable must wrap the table in <Card className="page-panel system-list__table-card">.',
          });
        }
        if (!source.includes('system-list__table"') && !source.includes("system-list__table'") && !source.includes('system-list__table ') && !source.includes('business-ui-allow: require-system-list-table-class')) {
          ratchetedFindings.push({
            rule: 'require-system-list-table-class',
            file: rel,
            line: 1,
            detail: 'Business *List page rendering AppTable should attach className="system-list__table" for unified table padding and rhythm.',
          });
        }
      }
    }
  }

  // Evaluate ratcheted rules against baseline (if provided)
  const baselineRatchetSet = new Set(
    (baselineData?.ratchetedFindings ?? []).map((item) => `${item.rule}|${item.file}`),
  );
  const baselineInlineBudgets = baselineData?.inlineStyleBudgets ?? {};

  const ratchetedRegressions = [];
  for (const finding of ratchetedFindings) {
    const key = `${finding.rule}|${finding.file}`;
    if (!baselineData || !baselineRatchetSet.has(key)) {
      ratchetedRegressions.push(finding);
    }
  }

  const inlineRegressions = [];
  for (const [file, count] of Object.entries(inlineStyleCounts)) {
    const allowedLimit = baselineData ? (baselineInlineBudgets[file] ?? DEFAULT_INLINE_STYLE_LIMIT) : DEFAULT_INLINE_STYLE_LIMIT;
    if (count > allowedLimit) {
      inlineRegressions.push({
        rule: 'inline-style-budget',
        file,
        line: 1,
        detail: `File has ${count} inline style={{...}} blocks (budget: ${allowedLimit}). Move layout/visual rules to CSS classes.`,
      });
    }
  }

  return {
    scannedFiles: files.length,
    hardFindings,
    ratchetedFindings,
    inlineStyleCounts,
    ratchetedRegressions,
    inlineRegressions,
  };
}

function buildBaselinePayload(scanResult) {
  const uniqueRatcheted = new Map();
  for (const item of scanResult.ratchetedFindings) {
    uniqueRatcheted.set(`${item.rule}|${item.file}`, { rule: item.rule, file: item.file });
  }
  const sortedRatcheted = [...uniqueRatcheted.values()].sort((a, b) =>
    `${a.rule}|${a.file}`.localeCompare(`${b.rule}|${b.file}`),
  );
  const sortedBudgets = Object.fromEntries(
    Object.entries(scanResult.inlineStyleCounts).sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    schemaVersion: 1,
    defaultInlineStyleLimit: DEFAULT_INLINE_STYLE_LIMIT,
    note: 'Ratchet baseline captured at Phase 2. New violations fail CI; Phase 5 burns this baseline down to zero.',
    ratchetedFindings: sortedRatcheted,
    inlineStyleBudgets: sortedBudgets,
  };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const baselinePath = path.resolve(options.root, options.baseline || DEFAULT_BASELINE_REL);

  if (options.writeBaseline) {
    const result = scanBusinessUi(options.root, null);
    if (result.hardFindings.length > 0) {
      console.error(`Cannot write baseline while ${result.hardFindings.length} zero-tolerance finding(s) exist.`);
      for (const f of result.hardFindings) {
        console.error(`  [${f.rule}] ${f.file}:${f.line} — ${f.detail}`);
      }
      return 1;
    }
    const payload = buildBaselinePayload(result);
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote business UI contract baseline (${payload.ratchetedFindings.length} ratcheted entries, ${Object.keys(payload.inlineStyleBudgets).length} inline-style budgets) to ${normalize(path.relative(options.root, baselinePath))}`,
    );
    return 0;
  }

  let baselineData = null;
  if (!options.strict && fs.existsSync(baselinePath)) {
    baselineData = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  }

  const result = scanBusinessUi(options.root, baselineData);
  const blocking = [
    ...result.hardFindings,
    ...result.ratchetedRegressions,
    ...result.inlineRegressions,
  ];

  if (options.json) {
    console.log(JSON.stringify({ ...result, blockingCount: blocking.length }, null, 2));
  } else if (blocking.length === 0) {
    console.log(
      `Business UI contract check: PASS (0 blocking findings across ${result.scannedFiles} file(s); ${result.ratchetedFindings.length} baseline-tracked legacy entries, ${Object.keys(result.inlineStyleCounts).length} tracked inline-style files)`,
    );
  } else {
    console.error(`Business UI contract check: FAIL (${blocking.length} blocking finding(s))`);
    for (const f of blocking) {
      console.error(`  [${f.rule}] ${f.file}:${f.line} — ${f.detail}`);
    }
  }

  return blocking.length === 0 ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
