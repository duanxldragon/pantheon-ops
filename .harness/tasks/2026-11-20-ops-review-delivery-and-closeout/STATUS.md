# 试点交付包、安装回滚与审查收口

- Status: planned（环境阻塞，未开工）
- Updated: 2026-11-27
- Owner: 试点交付负责人
- Priority: P0
- Activation: core
- Dependencies: T16（已 completed）
- Baseline: 444ce8e（报告）/ a2d69d4a（规划）；候选以实际交付时 main 为准

## 2026-11-27 环境核实

- 本机 Docker daemon 未运行（`docker info` 连接 `dockerDesktopLinuxEngine` 失败），无法执行隔离新安装/升级/失败恢复/回滚。
- 交付包的生成脚本与 checksum 可以在无容器条件下准备，但没有隔离安装执行结果时不能完成本包验收。
- 完整 race 与运行态证据仍以具备 MySQL/Redis 的 Linux CI 或目标环境为准；本机 Go race 链接工具链不可用。

## Next Atomic Action

由维护者提供可用的 Docker/隔离环境（或授权启动本机 Docker Desktop）后，执行：
`npm run fetch:base-release` → `npm run rebuild:from-base` → `check:business-overlay`/`check:shared-drift`，再按 C06 原标准做新安装、升级、失败恢复、回滚与数据核对。

## Evidence

尚未执行；不得用构建通过替代隔离安装/回滚证据。

## Known Gaps

- Docker/隔离环境不可用，安装/升级/回滚全部未执行。
- 维护者最终功能/视觉验收未安排。
- Review File 当前为 none。

## 2026-11-28 复核

本包仍是 `planned`，一条验收都没能推进到位。**其中一条阻塞已在本日解除**（下面第 2 条已更正），只剩一条真正的硬阻塞：

1. **隔离环境安装/升级/回滚（真正的阻塞）**：需要 Docker daemon 做干净命名空间，本机 Docker 不可用（`docker desktop-linux` pipe 不存在），`kind`/`k3d` 也就无从谈起。用宿主机裸跑会污染验收环境，不做。
2. ~~**绑定 T16 候选的真实交付执行需要主机访问**~~ —— **更正：主机访问是通的**。T19 同一日在主机 `115.190.251.143` 上实际执行了 Velero lane 与 k3s 操作，用的就是 `private-ssh-current.dpapi` 里的 13 字节 **SSH password**（paramiko 密码认证 + pinned `known_hosts`，不存在“私钥未定位”问题）。所以本包缺的不是凭据，而是“在哪个隔离边界里安装”。

下一步可选路径（需维护者选一）：①给本机 Docker Desktop 或一个 Linux 宿主；②授权在既有主机 k3s 上做隔离命名空间 + 独立 schema 的安装/升级/回滚演练（无需 Docker，但会在这台共享主机上新增命名空间与镜像拉取）。

因此 `新安装/升级/故障恢复/回滚实际执行且有版本/包哈希/数据核对` 这条验收无法勾选。交付包的 checksum、依赖与隔离安装说明可以先写，但"实际执行并核对"是这个包的核心，没执行就不算完成——本轮选择不生成"看起来完整"的交付包。
