# 2026-12-19-ops-cmdb-02-frontend 实施总结

## 结果

复用既有 Base/Arco 组件与设计 token，完成 CMDB 主机列表/详情交互补全、i18n 五语同步与前端测试；无新增依赖/组件库/状态框架。

## 改动摘要

- `host/api.ts`：过滤/排序查询参数、`stateVersion`、`expectedStateVersion`、`previewHosts`、`transitionHostState`。
- `host/hostListQuery.ts`（新增）：`resolveHostSort` 白名单映射、`flattenGroupOptions` 分组树扁平化、`countActiveHostFilters`。
- `CmdbHostList.tsx`：连接/分组/标签/来源筛选；表格 `sorter` 转后端 `sortBy/sortOrder`；导入先预览弹窗展示总数/新增/更新/错误明细，有错误禁确认，确认后调用 import 并展示结果；批量删除 `Promise.allSettled` 反馈全部成功/部分失败/全部失败；列表移除 CPU/内存/磁盘冗余列并保留详情。
- `CmdbHostDetail.tsx`：展示生命周期状态、连接状态、创建/更新时间；基于 `business:cmdb:host:status` 提供分配/维护/退役确认操作并携带 `expectedStateVersion`，成功后刷新详情、失败提示。
- `statusTone.ts`：补 `retired -> neutral`；`cmdb.css` 增加 `.cmdb-page__preview`/`__preview-actions` token 布局类。
- 5 种 locale JSON 与 `i18n/resources/business/*.ts` 同步 36 个新 key；修正 `status.offline` 误译（en Offline / fr Hors ligne / ja オフライン / ko 오프라인）。
- 单测：`hostListQuery.test.ts` 新增，`statusTone.test.ts` 补 retired；Playwright `cmdb-pages.spec.ts` 新增导入预览、生命周期、API 查询/预览校验 3 个用例。

## 验证结果

- `npm run type-check` PASS；`npx eslint ...` 0 findings。
- `npx vitest run tests/unit/business/cmdb`：3 files / 9 tests PASS；追加 `npm run test:unit` 全量 79 files / 544 tests PASS。
- `npm run build`：prebuild 全部门禁（tokens/design-tokens strict/architecture/menu/i18n/ui-contract/contrast/search-toolbar/smoke-coverage/import-path-case）与 tsc/vite build PASS。
- `npm run test:smoke:business:cmdb`：13 passed；渲染截图归档至 `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/ui/`。

## 独立评审后修正

- 分页/筛选触发的表格 `onChange` 不再清空跨页选择（仅 `action === 'sort'` 更新排序）。
- 导入预览/确认增加 `catch` 错误提示；预览错误行复用 duplicate-row 规则并映射 `common.param_invalid`/`permission.denied`/`cmdbhost.*` 为本地化文案。
- 详情状态转换错误映射 `active_service_reference`/`state.stale` 文案，并在失败后刷新详情避免内存中残留过期 `stateVersion`。
- 批量删除结果改为弹窗逐项列出成功主机名与失败主机名/原因。
- Host 编辑清空全部标签时发送 `labels: []`（修复后端 nil 指针导致清空不生效）。
- 同步撤销对共享文件 `frontend/src/api/importExport.ts` 的改动，保持 shared drift 不新增差异。

## 已知限制

- 未重复真机 115 UI 验收；使用本地真实后端 + smoke Vite。
- 采集失败摘要分区无后端模型（D-08），未伪造展示。
