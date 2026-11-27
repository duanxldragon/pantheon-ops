# 扩展业务与异步链路租户隔离

- Status: completed（本包范围本地闭合；真实 provider 双租户验收移交 T19）
- Updated: 2026-11-27
- Baseline: `ce8e114f` + T10/T12/T14 工作树；foundation pantheon-base-v0.18.9
- Owner: 扩展业务租户迁移负责人
- Priority: P1
- Activation: core
- Dependencies: T03, T04

## Work Breakdown

- [x] S1 逐表审计：解析 business/* 全部 `TableName()` 模型，53 张唯一表；47 张 tenant 直持，其余按作用域/部门/全局元数据分类（详见 evidence/summary.md）
- [x] S2 cmdb/group 租户闭合：List/Get/Update/Delete/GetMembers/Export/Import/父子校验与宿主查询全部走租户过滤；Create/Import 落 `tenant_id`；handler 绑定 `tenant.FromGin`
- [x] S3 双租户反例：新增 `group_tenant_isolation_test.go`，覆盖同名分组互不可见/改删/成员读取、导入父分组只在本租户解析
- [x] S4 扩展模块回归：argocd webhook fail-closed、filedist 异步身份、k8s helm/install/release、observability workspace 租户测试全绿
- [x] S5 证据：commands.json/summary.md/review.md 已落盘并绑定候选哈希

## Evidence

- `.harness/evidence/2026-11-20-ops-extension-and-async-tenant-isolation/{commands.json,summary.md,review.md}`
- `go test ./modules/business/cmdb/...` 全绿；tenant 定向套件 argocd 84.9s / filedist 64.3s / observability 6.5s 全绿

## Known Gaps

- ArgoCD/Gitea 入站 webhook 租户身份与密钥归属依赖 T12（需 Base CSRF 豁免 + 正式 release；维护者 S2 未决）
- deploy 目标解析的 group 条件链查询未加租户过滤；宿主结果仍受 DataScope 约束
- service/deploy/cmdb 核心模块按 T01 合同依赖 DataScope/部门隔离，tenant_id 列保留
- 真实 ArgoCD/Gitea 双租户与真实异步回调验收移交 T19
