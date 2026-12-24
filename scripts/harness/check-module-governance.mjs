#!/usr/bin/env node
/**
 * Ops module governance static checker (taskbook P3-2).
 *
 * Checks that stay Ops-specific and zero-baseline:
 *  - every backend business module directory is registered in business-overlay.json
 *  - business migrations are paired up/down and registered in businessMigrations
 *  - overlay component keys exist in both frontend and backend registries
 *  - visible modulegovernance catalog IDs map to an existing registered module
 *  - businessPaths never claim Base-owned platform/system paths
 *  - background Start(ctx) methods in business modules ship a Stop/Shutdown method
 *
 * Usage: node scripts/harness/check-module-governance.mjs [--root <path>] [--strict]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

function parseArgs(argv) {
  const options = { root: process.cwd() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      options.root = path.resolve(argv[i + 1] || '.');
      i += 1;
    } else if (arg === '--strict') {
      options.strict = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

function normalize(value) {
  return value.replaceAll('\\', '/');
}

function walk(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function readOverlay(root) {
  const overlayPath = path.join(root, 'business-overlay.json');
  if (!fs.existsSync(overlayPath)) {
    return { overlay: null, error: 'business-overlay.json is missing' };
  }
  try {
    return { overlay: JSON.parse(fs.readFileSync(overlayPath, 'utf8')), error: null };
  } catch (error) {
    return { overlay: null, error: `business-overlay.json is invalid JSON: ${error.message}` };
  }
}

function checkRegisteredModuleDirs(root, overlay) {
  const violations = [];
  const businessRoot = path.join(root, 'backend', 'modules', 'business');
  if (!fs.existsSync(businessRoot)) return violations;
  const registered = new Set(
    (overlay.businessPaths || []).map((item) => normalize(item).replace(/\/$/, '')),
  );
  for (const entry of fs.readdirSync(businessRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const relative = `backend/modules/business/${entry.name}`;
    if (!registered.has(relative)) {
      violations.push(`${relative}: business module directory is not registered in businessPaths`);
    }
  }
  return violations;
}

function checkBaseOwnedPaths(overlay) {
  const violations = [];
  for (const item of overlay.businessPaths || []) {
    const normalized = normalize(item);
    if (normalized.startsWith('backend/modules/system') || normalized.startsWith('backend/pkg/')) {
      violations.push(`business-overlay.json businessPaths: Ops must not claim Base-owned path ${item}`);
    }
  }
  return violations;
}

function checkMigrations(root, overlay) {
  const violations = [];
  const businessRoot = path.join(root, 'backend', 'modules', 'business');
  const files = walk(businessRoot, (file) => file.endsWith('.sql'))
    .map((file) => normalize(path.relative(root, file)))
    .sort();
  const registered = new Set((overlay.businessMigrations || []).map(normalize));
  const byBase = new Map();
  for (const relative of files) {
    if (!registered.has(relative)) {
      violations.push(`${relative}: business migration is not registered in businessMigrations`);
    }
    const base = relative.replace(/\.(up|down)\.sql$/, '');
    const set = byBase.get(base) || new Set();
    if (relative.endsWith('.up.sql')) set.add('up');
    if (relative.endsWith('.down.sql')) set.add('down');
    byBase.set(base, set);
  }
  for (const [base, sides] of byBase) {
    if (!sides.has('up') || !sides.has('down')) {
      violations.push(`${base}: migration must ship paired .up.sql and .down.sql files`);
    }
  }
  for (const relative of registered) {
    if (!files.includes(relative)) {
      violations.push(`${relative}: businessMigrations entry has no file on disk`);
    }
  }
  return violations;
}

function checkComponentRegistries(root, overlay) {
  const violations = [];
  const frontendRegistry = path.join(
    root,
    'frontend',
    'src',
    'core',
    'router',
    'businessOverlayComponentRegistry.ts',
  );
  const backendRegistry = path.join(
    root,
    'backend',
    'modules',
    'system',
    'iam',
    'menu',
    'business_overlay_component_registry.go',
  );
  if (!fs.existsSync(frontendRegistry) || !fs.existsSync(backendRegistry)) {
    return violations;
  }
  const frontendText = fs.readFileSync(frontendRegistry, 'utf8');
  const backendText = fs.readFileSync(backendRegistry, 'utf8');
  for (const component of overlay.components || []) {
    const key = typeof component === 'string' ? component : component.key;
    if (!key) continue;
    if (!frontendText.includes(`'${key}'`) && !frontendText.includes(`"${key}"`)) {
      violations.push(`overlay component ${key}: missing from frontend businessOverlayComponentRegistry.ts`);
    }
    if (!backendText.includes(`"${key}"`) && !backendText.includes(`'${key}'`)) {
      violations.push(`overlay component ${key}: missing from backend business_overlay_component_registry.go`);
    }
  }
  return violations;
}

function checkFrontendRegistryAgainstCatalog(root, overlay, catalogIds) {
  const violations = [];
  const overlayFile = path.join(root, 'frontend', 'src', 'modules', 'businessOverlay.ts');
  if (!fs.existsSync(overlayFile)) return violations;
  const overlayText = fs.readFileSync(overlayFile, 'utf8');
  const importedByDir = new Map();
  for (const match of overlayText.matchAll(/import\s*\{\s*(\w+)\s*\}\s*from\s*'\.\/business\/([^']+)'/g)) {
    importedByDir.set(match[2], match[1]);
  }
  for (const id of catalogIds) {
    if (!id.startsWith('business.')) continue;
    const dir = id.slice('business.'.length);
    const importName = importedByDir.get(dir);
    if (!importName) {
      violations.push(`module ${id}: frontend businessOverlay.ts has no module registry import for ./business/${dir}`);
      continue;
    }
    const arrayBlock = overlayText.match(/overlayBusinessModules[^=]*=\s*\[([\s\S]*?)\];/)?.[1] ?? '';
    if (!new RegExp(`\\b${importName}\\s*,`).test(arrayBlock)) {
      violations.push(`module ${id}: frontend module ${importName} is imported but not listed in overlayBusinessModules`);
    }
    const indexFile = path.join(root, 'frontend', 'src', 'modules', 'business', dir, 'index.ts');
    if (!fs.existsSync(indexFile)) {
      violations.push(`module ${id}: frontend module registry file ${normalize(path.relative(root, indexFile))} is missing`);
    } else {
      const indexText = fs.readFileSync(indexFile, 'utf8');
      if (!/export\s+const\s+\w+\s*(?::\s*ModuleConfig)?\s*=\s*defineModule\(/.test(indexText)) {
        violations.push(`module ${id}: frontend module index.ts does not export a defineModule definition`);
      }
    }
  }
  return violations;
}

function checkRouteStateAlignment(root) {
  const violations = [];
  const opsinitPath = path.join(root, 'backend', 'modules', 'business', 'opsinit', 'opsinit.go');
  const planPath = path.join(root, 'backend', 'modules', 'business', 'opsinit', 'module_plan.go');
  if (!fs.existsSync(opsinitPath) || !fs.existsSync(planPath)) return violations;
  const planText = fs.readFileSync(planPath, 'utf8');
  const opsText = fs.readFileSync(opsinitPath, 'utf8');
  const constantMap = new Map();
  for (const match of planText.matchAll(/(module\w+)\s*=\s*"(business\.[a-z]+)"/g)) {
    constantMap.set(match[2], match[1]);
  }
  const metadataBlock = planText.match(/var modulePlanMetadata = map\[string\]modulePlanMeta\{([\s\S]*?)\n\}/);
  if (!metadataBlock) {
    violations.push('module_plan.go: modulePlanMetadata map is missing');
    return violations;
  }
  const taskNames = [];
  for (const line of metadataBlock[1].split('\n')) {
    if (!/backgroundTasks\s*:/.test(line)) continue;
    for (const m of line.matchAll(/"([a-z0-9]+-[a-z0-9-]+)"/g)) taskNames.push(m[1]);
  }
  const backendRoot = path.join(root, 'backend', 'modules', 'business');
  const goFiles = walk(backendRoot, (file) => file.endsWith('.go') && !file.endsWith('_test.go'));
  const combined = goFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
  for (const task of taskNames) {
    if (!combined.includes(`"${task}"`)) {
      violations.push(`module_plan.go: background task ${task} has no registration in backend/modules/business`);
      continue;
    }
    const lifecycleRegistered = new RegExp(`Add(?:Starter|Runner)\\(\\s*"${task}"`).test(combined) ||
      new RegExp(`RegisterShutdownHook\\(\\s*"${task}"`).test(combined);
    if (!lifecycleRegistered) {
      violations.push(`module_plan.go: background task ${task} is not registered with the lifecycle manager or shutdown hook`);
    }
  }
  for (const [moduleID, constantName] of constantMap) {
    if (!new RegExp(`plan\\.ModuleEnabled\\(${constantName}\\)`).test(opsText)) {
      violations.push(`opsinit.go: module ${moduleID} (${constantName}) is not gated by plan.ModuleEnabled`);
    }
  }
  return violations;
}

function checkCatalogAgainstOverlay(root, overlay) {
  const violations = [];
  const catalogPath = path.join(
    root,
    'backend',
    'modules',
    'business',
    'modulegovernance',
    'catalog.go',
  );
  if (!fs.existsSync(catalogPath)) return violations;
  const catalogText = fs.readFileSync(catalogPath, 'utf8');
  const ids = [...catalogText.matchAll(/ID:\s*"([^"]+)"/g)].map((match) => match[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) {
      violations.push(`modulegovernance catalog: duplicate module id ${id}`);
    }
    seen.add(id);
  }
  const registered = new Set(
    (overlay.businessPaths || []).map((item) => normalize(item).replace(/\/$/, '')),
  );
  for (const id of ids) {
    if (!id.startsWith('business.')) continue;
    const dir = id.slice('business.'.length);
    const relative = `backend/modules/business/${dir}`;
    if (!fs.existsSync(path.join(root, relative))) {
      violations.push(`modulegovernance catalog: module ${id} has no directory ${relative}`);
    } else if (!registered.has(relative)) {
      violations.push(`modulegovernance catalog: module ${id} directory ${relative} is not in businessPaths`);
    }
  }
  const visibleIds = [];
  for (const block of catalogText.split(/\n\s*\{\s*\n/)) {
    if (!/Visible:\s*true/.test(block)) continue;
    const idMatch = block.match(/ID:\s*"([^"]+)"/);
    if (idMatch) visibleIds.push(idMatch[1]);
  }
  violations.push(...checkFrontendRegistryAgainstCatalog(root, overlay, visibleIds));
  return violations;
}

function readVisibleCatalogIds(root) {
  const catalogPath = path.join(
    root,
    'backend',
    'modules',
    'business',
    'modulegovernance',
    'catalog.go',
  );
  if (!fs.existsSync(catalogPath)) return [];
  const catalogText = fs.readFileSync(catalogPath, 'utf8');
  const visibleIds = [];
  for (const block of catalogText.split(/\n\s*\{\s*\n/)) {
    if (!/Visible:\s*true/.test(block)) continue;
    const idMatch = block.match(/ID:\s*"([^"]+)"/);
    if (idMatch) visibleIds.push(idMatch[1]);
  }
  return visibleIds;
}

function checkFrontendRouteGuardCatalog(root, visibleIds) {
  const violations = [];
  if (visibleIds.length > 0) {
    const guardFile = path.join(
      root,
      'frontend',
      'src',
      'modules',
      'business',
      'modulegovernance',
      'routeGuardState.ts',
    );
    if (!fs.existsSync(guardFile)) {
      violations.push(
        'frontend/src/modules/business/modulegovernance/routeGuardState.ts is missing; disabled-module route guards have no catalog mapping',
      );
    } else {
      const guardText = fs.readFileSync(guardFile, 'utf8');
      for (const id of visibleIds) {
        if (!guardText.includes(`'${id}'`)) {
          violations.push(`routeGuardState.ts: visible catalog module ${id} is missing from ROUTE_MODULE_PREFIXES`);
        }
      }
    }
  }
  const opsinitFile = path.join(root, 'backend', 'modules', 'business', 'opsinit', 'opsinit.go');
  if (fs.existsSync(opsinitFile)) {
    const opsText = fs.readFileSync(opsinitFile, 'utf8');
    if (!/hideDisabledModuleMenus\(/.test(opsText)) {
      violations.push('opsinit.go: disabled module menus are not hidden at startup (hideDisabledModuleMenus missing)');
    }
  }
  return violations;
}

function checkBackgroundTaskStop(root, strict = false) {
  const violations = [];
  const businessRoot = path.join(root, 'backend', 'modules', 'business');
  const files = walk(businessRoot, (file) => file.endsWith('.go') && !file.endsWith('_test.go'));
  const startPattern = strict
    ? /func\s*\([^)]*\)\s*(?:Start|StartAll)\([^)]*context\.Context|func\s+StartBackground\(/
    : /func\s*\([^)]*\)\s*Start\(ctx\s+context\.Context\)/;
  const stopPattern = /\)\s*(Stop|StopBackground|Shutdown)\(/;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    if (!startPattern.test(text)) continue;
    if (!stopPattern.test(text)) {
      violations.push(
        `${normalize(path.relative(root, file))}: background Start(ctx) has no Stop/Shutdown method in the same file`,
      );
    }
  }
  return violations;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const { overlay, error } = readOverlay(options.root);
  if (error) {
    console.error(error);
    process.exit(1);
  }
  const violations = [
    ...checkRegisteredModuleDirs(options.root, overlay),
    ...checkBaseOwnedPaths(overlay),
    ...checkMigrations(options.root, overlay),
    ...checkComponentRegistries(options.root, overlay),
    ...checkCatalogAgainstOverlay(options.root, overlay),
    ...checkFrontendRouteGuardCatalog(options.root, readVisibleCatalogIds(options.root)),
    ...checkRouteStateAlignment(options.root),
    ...checkBackgroundTaskStop(options.root, Boolean(options.strict)),
  ];
  if (violations.length > 0) {
    console.error(violations.join('\n'));
    process.exit(1);
  }
  console.log('module governance check passed');
}

main();
