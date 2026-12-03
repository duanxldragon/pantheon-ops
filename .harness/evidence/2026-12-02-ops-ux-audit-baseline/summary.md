# 隔离候选与基线

## Candidate

Base 锁定 v0.19.1 / 7f5cc804b86394724d42a60dbbb559b610fa2279，起点 cad21479。运行栈、视口、角色和进程验证见[浏览器证据](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

## Verification

33 条业务路由和 4 条共享入口样本。五模式 185 个截图样本，包含加载态。 [审查产物](../../../docs/audits/OPS-UX-EVIDENCE/README.md)

基线身份与历史运行边界已整理到[基线记录](baseline.md)，逐路径唯一审查包映射见[路由种子](route-seed.md)。本轮复核 retained JSON 为 37 条路径、5 种模式、185 条截图记录；没有重启已停止的浏览器/API/数据库栈。命令和缺口记录见[commands.json](commands.json)。

## Open acceptance

动态菜单 seed、真实普通/只读/审计角色与租户矩阵、全部业务终态及独立审查仍未完成；因此本包保持 in-progress。 [审查状态](review.md) · [任务包](../../tasks/2026-12-02-ops-ux-audit-baseline/manifest.json)
