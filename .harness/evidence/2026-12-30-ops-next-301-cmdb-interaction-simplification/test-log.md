# NEXT-301 Test Log

## Static frontend gates

```
$ node scripts/run-frontend-typecheck.mjs
> @duanxldragon/pantheon-base-ui@0.11.2 type-check
> tsc -b
(exit 0)

$ cd frontend && node scripts/check-ui-contract.mjs
UI contract check: 0 finding(s) across 588 file(s)

$ cd frontend && node scripts/check-search-toolbar-contract.mjs
SearchToolbar contract check: 0 finding(s) across 294 module file(s) + index.css

$ cd frontend && node scripts/check-frontend-architecture.mjs
Frontend architecture gate passed (997 files checked, 499 TS/TSX modules scanned).

$ node scripts/check-business-ui-contract.mjs
Business UI contract check: PASS (0 blocking findings across 197 file(s); 0 baseline-tracked legacy entries, 0 tracked inline-style files)
```

## Smoke / E2E (unified end stage)

```
$ cd frontend && PANTHEON_EXTERNAL_WEB_SERVER=1 PANTHEON_API_BASE_URL=http://127.0.0.1:8080/api/v1 PANTHEON_WEB_BASE_URL=http://127.0.0.1:5173 \
  node node_modules/@playwright/test/cli.js test --config playwright.config.ts tests/smoke/business/cmdb/cmdb-pages.spec.ts
...
  26 passed (3.1m)
SMOKE_EXIT=0
```

Full log: `cmdb-smoke.log`。

## Screenshot comparison (Light/Dark × 1440/390)

- Captured host list + host detail for light/dark at 1440x900 and 390x844 into `screenshots/`.
- `capture-result.json`: all modes `listColorMode/detailColorMode` match, `listOverflow=0`, `detailOverflow=0`, `collectInWorkbench=1`, `consoleErrors=[]`.
- Visual spot-check: host list row action shows “详情” + “…”; host detail workbench contains “采集配置/WebShell 终端/会话录屏/文件管理/单机命令/执行脚本/主机巡检”.

## verify:slice gap

- `npm run verify:slice -- --infra local --scope cmdb` 未能完整运行：其 Stage 3 `go test -race` 在本机受 gcc 工具链环境缺口阻断（既有登记）；本次已直接执行同一 slice 的 smoke 步骤与前端静态门禁，未伪造 `-race` 通过。
