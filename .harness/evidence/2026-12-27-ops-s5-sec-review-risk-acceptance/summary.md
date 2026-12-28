# 2026-12-27-ops-s5-sec-review-risk-acceptance 总结

## 范围

路线图 S5 SEC-010 安全复核与风险接受：汇总 SEC-001～SEC-009 实测证据，复跑边界、安全模式、权限合同与审计覆盖门禁（审计覆盖使用 workspace 根实测日志），建立 S5 风险登记册与正式签认事项。仅新增任务包/证据/报告/状态文档；未修改产品代码、安全 baseline、权限码、共享契约、Base、系统域、锁文件、已发布迁移或历史证据。

## 实跑结果

- `npm run check:boundaries`：**PASS**，0 findings / 0 warning / 0 unresolved repo root（boundaries.log）。
- `npm run check:security-patterns`：**FAILED**，29 fresh findings（Raw 8 + Exec 19 SQL pattern 命中参数化/静态 SQL；Hardcoded password 2 为 `$ADMIN_PASSWORD` 模板占位符，含本地生成二进制）；baseline accepted 46 既有指纹且未修改（security-patterns.log）。
- `npm run check:harness-permission-contract`：**PASS**，0 findings / 22 warnings / 0 scan warnings（permission-contract.log）。
- `node scripts/harness/check-audit-coverage.mjs --root .. --strict`：**PASS**，0 findings / 74 warnings / 0 scan warnings / 520 write routes（Base 145 + Ops 375）（audit-coverage.log）。
- S5 全景：SEC-001～SEC-009 全部任务包已完成并有独立证据目录；本包形成 risk-register.md（R-01～R-08）与验收矩阵。

## 显式 gap

- **P2 R-01**：`check:security-patterns` 失败 29 项 fresh findings，待安全评审/rebaseline 或代码/生成目录消警；未擅自改 baseline；不提交 `backend/.tmp/test-server.exe`。
- **P2 R-02**：权限合同 22 条 warning 待确认（含系统域项 Base-first）；**P3 R-03**：审计覆盖 74 条 warning 待语义审视。
- **P2 R-04～R-06**：真实外部系统/SSH/K8s/ArgoCD/SMTP/KMS/对象存储未连接、浏览器全角色 403 矩阵未做、双实例/trace/租约未实跑；S3 暂搁置。
- **P3 R-07**：无独立只读评审子代理；**P3 R-08**：维护者正式风险接受签署待确认。

## 结论

S5 SEC-001～SEC-010 任务级验收完成；已测范围内无未解决 P0/P1。建议结论 `approved with documented P2/P3 follow-up`；不宣称安全模式门禁全绿，正式风险接受待维护者签署。
