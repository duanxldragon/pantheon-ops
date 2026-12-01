# UX-03 部署执行工作台与失败恢复 — Summary

Candidate: `26b5f098` + uncommitted working tree
Foundation: `pantheon-base-v0.19.1` (`7f5cc804`)
Status: **completed (code level) — isolated SSH lane PASSed after maintainer authorization; maintainer visual/functional gate and independent L2 review remain open**

## Behaviour verified

- A failed multi-target task opens the workbench on the first failed host with its recorded attempt (`#1`), failed step and step rail; the step status is now localized (`失败`) instead of raw `failed`.
- `定位首个失败目标` selects host / attempt / step / `stderr` / first-error in one action and shows only the failing stream row, not the successful host's output.
- Switching the host select to the successful target shows only that target's marker; switching back restores the failed host's two rows with distinct sequences (no crossed host and no duplicate rows).
- `重新连接` keeps the per-source sequence cursor: rows stay at `#2,#3` with no duplicated sequence.
- The remote-unknown host renders the translated blocked-host message and requires the explicit `确认远端命令已停止` confirmation modal (manual process verification) before clearing the block.
- A real `POST /tasks/:id/rollback` on the failed task produces a draft rollback task and the detail page links `回滚任务 #<id>`; the retry action is offered for the failed task.
- A 403 log response renders `没有日志查看权限`, hides rows and disables copy/download; reconnecting after the 403 clears returns the live view.
- The new backend regression `TestRetryTaskOnlyResetsFailedHosts` proves retry only reopens failed/skipped targets while a successful target keeps its terminal status and attempt number.

## Verification results

| Check                                                                                        | Result                                                                                                               |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Method consumption                                                                           | PASS                                                                                                                 |
| `go build ./cmd/server`                                                                      | PASS                                                                                                                 |
| Targeted deploy backend tests (retry / remote lease / log scoping / first-error / workbench) | PASS 13.225s                                                                                                         |
| `npx tsc -b`                                                                                 | PASS                                                                                                                 |
| `npx vitest run`                                                                             | PASS 55 files / 438 tests, 74.98s                                                                                    |
| `npm run build`                                                                              | PASS 1.05s                                                                                                           |
| Playwright workbench probe (seeded isolated stack)                                           | PASS; 5 screenshots, 0 unexpected console errors                                                                     |
| `npm run lint`                                                                               | FAIL: 3 errors + 1 warning, all pre-existing and unrelated                                                           |
| Isolated SSH lane (`ux03-live.py`)                                                           | PASS 3/3 — localization, step/attempt/log markers, remote-unknown guard; runId `ux03-805a983fd005`, fixtures cleaned |

## Rendered evidence

- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/browser/ux03-01-workbench-failure-1440x900.png`
- `.../ux03-02-workbench-narrow-390x844.png`
- `.../ux03-03-workbench-dark-1440x900.png`
- `.../ux03-04-remote-unknown-confirm-1440x900.png` (dark, confirmation modal)
- `.../ux03-05-log-forbidden-1440x900.png` (dark, forbidden state)

## Gaps

1. **P1 — resolved.** After maintainer authorization, `python ux03-live.py` PASSed 3/3 on the isolated stack (`live/ux03-live-result.json`): VM host success / bad host failure localization, exact step/attempt/log scoping with stdout+stderr markers, and the remote-unknown guard (live remote pid, reuse block, wrong-attempt rejection, authorized confirmation). The host-key pin gained the server's ecdsa key because Go negotiates ecdsa while Paramiko picks ed25519; fixtures cleaned to 0 live rows.
2. **P3 — positive only-failed retry was not live-exercised.** The failing host's three auto attempts are already spent, so manual retry returned 409 `business.deploy.attempt.exhausted` (recorded as the documented terminal limit). Reopen semantics stay covered by `TestRetryTaskOnlyResetsFailedHosts` and the browser fixture.
3. The browser evidence uses deterministic DB fixtures (task host/step/log/attempt/lease rows) on top of real APIs; executor→DB live writing is covered by backend tests and this SSH lane, not by this probe.
4. No independent L2 review.
5. Keyboard-only traversal was not scripted.
6. Lint baseline red on unrelated pre-existing findings.
7. Maintainer final visual/functional acceptance remains the human gate.
