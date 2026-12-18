# 2026-12-18-ops-v0263-foundation-consume 消费总结

## 结果

`pantheon-ops` 已消费官方不可变 Foundation Release `pantheon-base-v0.26.3`，锁定 Base commit `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`，并将 `VERSION` 更新为 `0.26.3`。

## 官方发布校验

- Release：`pantheon-base-v0.26.3`（GitHub 正式非 draft/非 prerelease），Base PR #592，Release Gate run `50322085746` success。
- Annotated tag object：`aac0bc52a8887a5e8b9aa9df2986c6ba2c6ac30d`。
- Bundle：`foundation-release-pantheon-base-v0.26.3.tgz`，SHA-256 `90a1c6cc0bb8088c926fa5fe5fa57021ce65b6109b658ada1ee195e970c920f7`。
- Repo snapshot：`repo.tar`，SHA-256 `cb68da01f5693a4223113e9d72c952dfcbd7db34eb4db720ee4bf010fc986b4e`。
- 四个资产均已通过 lock、sidecar、manifest、tag commit 与 GitHub digest 校验。

## 共享同步与 overlay

- 从官方快照复制 959 个共享文件；从 HEAD 恢复全部 10 个 allowed-drift overlay 文件。
- 本轮共享变化集中在：上传服务/设置处理/中间件及测试、`VERSION` 与 lock。共享壳层工作区菜单修复在 Ops 与 Base 已一致，无额外漂移。
- 保留 Ops repository overlay、`.github/workflows/security.yml`、业务 Go 依赖与业务 overlay 配置。
- 更新 `docs/PROJECT_INHERITANCE.md` / `.en.md` 的 `0.26.3` 与 Base commit 锚点。

## 验证结果

- Clean rebuild：Base commit `f6ed744c...`，5664 declared/generated Ops owned files。
- Overlay：clean tree `55 declared paths` PASS；active tree PASS；overlay tests 61/61。
- Shared drift：active 与 clean 均 PASS，`960/950/10/462/36`。
- Inheritance：0 findings / 0 warnings。
- Shared design contract：768 files / 190 business / lock `pantheon-base-v0.26.3`，tests 4/4。
- Security Gates 共享测试：19/19 PASS。
- Frontend：type-check PASS、eslint PASS、build PASS（21.78s）、Vitest 78 files / 541 tests PASS。
- Backend：`go test -count=1 ./pkg/upload ./modules/system/config/setting ./internal/middleware` PASS；`go build ./...` PASS。
- Structure：0 findings / 7327 tracked files；encoding：0 findings / 5788 scanned files；docs frontmatter：615 docs PASS。
- Overlay report 按最终工作树刷新，owned-file SHA-256 全部匹配。

## CI 回归修复

- PR #294 首次 Smoke Sanity 发现 `deploy-api.spec.ts` 上传夹具仍用文本伪装 `.tar.gz`，被 Base v0.26.3 的真实内容签名校验拒绝（HTTP 500）。已将 `deploy-api.spec.ts` 与 `deploy-pages.spec.ts` 的测试夹具改为 `node:zlib` 真实 gzip 字节，不放宽产品校验。

## 已知缺口

- 本地未重跑完整后端 CGO race 与业务浏览器 smoke；由 Ops PR 的 CI 与 required checks 覆盖。
- 本次未调用独立只读评审；`review.md` 为主代理验证记录，并显式保留该缺口。
