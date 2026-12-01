# 异步任务状态词汇与部分结果展示 — Summary

## Candidate

- `pantheon-ops`, baseline `26b5f098` + uncommitted working tree; foundation `pantheon-base-v0.19.1` (`7f5cc804`).
- Frontend-only change; verified by unit test, type-check and lint. Visual acceptance is deferred to the unified round.

## Behaviour

- **统一语义**：`shared/taskStatus.ts` 把 Deploy 的 `success`、FileDist 的 `completed`、Release 的 `succeeded` 统一为 `succeeded`；`skipped`/`cancelled`/`canceled` 统一为 `canceled`；`pause_requested`、`transferring`、`retrying`、`applying` 统一为 `running`。
- **部分成功与可重试**：部分成功单列计数且视为可重试；Deploy/FileDist 展示总数、未开始、执行中、成功、部分成功、失败、可重试、状态未知。
- **远端未知**：Release 的 `timed_out` 归为 `unknown`，显示金色标签和“需人工核对”提示，且不提供直接重试，避免把未知当成功或盲目重跑。
- **恢复入口**：失败/部分成功的 Release 提供重试按钮，预填已记录的目标镜像并重新走预览确认；FileDist 的错误以常驻告警展示，重试按钮仍可操作。
- **后端边界不变**：未修改执行、取消或重试语义，未新增状态或 provider。

## Changes

- 新增 `frontend/src/modules/business/shared/taskStatus.ts`（映射、色调、标签键、计数汇总、远端未知判断、可重试判断）。
- `deploy/task/DeployTaskDetail.tsx`、`filedist/FiledistDetail.tsx`、`k8s/release/ReleaseList.tsx` 接入统一语义与计数/告警。
- `tests/unit/business/taskStatus.test.ts` 覆盖跨域映射、unknown、重试守卫与计数。
- 新增 `business.shared.taskStatus.*` 文案（业务资源、v12、deploy/k8s/shared 模块包）。

## Verification

| Check                                               | Result     |
| --------------------------------------------------- | ---------- |
| `vitest run tests/unit/business/taskStatus.test.ts` | 4 passed   |
| `tsc -b`                                            | pass       |
| eslint (shared + three pages + test)                | 0 findings |

## Gaps

- No 1440x900 / 390x844 or dark-theme screenshots yet (unified acceptance).
- No independent L2 review.
