# KUB-02-02 Independent Review

## 独立只读评审与修复闭环

独立只读 Reviewer 子代理（Explore）对 KUB-02-02 进行了深度审查，发现 **1 个 P1 问题（已修复并回归测试通过）**，其余核查项全部通过：

### P1 发现与修复

- **问题**：当某模块在进程启动计划里就是禁用（本进程未挂载入口）时，管理员在重启前将其重新“启用”（`desiredState=enabled`），`ListModules` 因 DB `ConfigVersion` 高于运行时版本而把 `RuntimeState` 覆盖为 `restart_required`，导致原公式 `RuntimeState != RuntimeDisabled` 把 `entryMounted` 误判为 `true`（显示“入口已挂载”但实际未挂载）。
- **修复**：在 `Service.BuildPlanEntries` 中于 `s.mu.RLock()` 下读取 `s.runtime.States`（启动时 `applyRuntimeStates` 写入的原始运行时状态，`ListModules` 不会修改它）作为 `rawRuntime` 传给纯函数 `BuildModulePlanEntries`；原始状态非 `RuntimeDisabled` 才为已挂载，并为“期望启用但进程未挂载”补充原因码 `restart_required_to_mount`。
- **回归测试**：新增纯函数与 `Service` 方法两层 P1 场景测试（`rawRuntime=disabled` + `RuntimeState=restart_required` → `entryMounted=false` 且原因含 `restart_required_to_mount`），并复跑包级 `-race` 测试与真实两轮重启 E2E（全过）。

### 其余通过项

- **写守卫挂载与前缀安全**：`r.Use` 位于 `initGovernancePlan` 之后，治理路由此前已注册且守卫内部显式豁免 `/api/v1/business/module-governance` 前缀，重新启用不会被拦；前缀按 `prefix + "/"` 边界匹配不误伤相似路由；启动即禁用模块未挂载路由由 Gin 返回 404、写守卫作纵深防御，双重拒绝新写入。
- **纯函数与序列化**：所有 slice 字段非 nil（空为 `[]`）、排序确定、canonical moduleId 唯一；`planEntries` 仅在 `permDiagnose` 保护的 `/diagnostics` 中返回，原 `Plan` 字段未动。
- **前端**：`getModulePlanEntries` 失败时 `planError` 只在 PlanTable 内触发 `PageError`+retry，不影响 modules/integrations；13 个新 i18n key 在 5 语言 JSON、`business/*.ts` 与快照中齐全，插值参数 `count`/`names` 匹配。
- **范围**：未改任何 Base 或 `backend/modules/system/**`（官方快照导出除外）、锁文件或 `VERSION`；评审后我们已用两个独立三元替代 Fragment（修复了 Arco Tabs 忽略 Fragment 子节点的实际 smoke 失败）。

## 主会话复核

- 已目视复核 `plan-tab-zh-light-1440.png`：五个页签完整、新页签展示引用方/在途真实任务/阻断原因与 `business.filedist` `入口已卸载` 状态，渲染清晰无页面级溢出。
