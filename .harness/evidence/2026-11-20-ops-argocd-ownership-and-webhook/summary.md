# T12 Webhook authentication hardening

Status: in-progress. Recorded 2026-11-27 against the worktree and source hashes in commands.json; this is not route/provider acceptance.

## Verified changes

- GitHub HMAC-SHA256 and GitLab token checks remain fail-closed. Gitea now requires its native X-Gitea-Signature HMAC-SHA256 header and PANTHEON_CICD_WEBHOOK_SIGN_GITEA configuration.
- ArgoCD notifications require Authorization: Bearer authentication using PANTHEON_CICD_WEBHOOK_SIGN_ARGOCD. This is token authentication, not payload signing or per-server credential binding. No real credential was created or changed.
- Both handlers cap request bodies at 1 MiB, including unknown Content-Length; oversize returns 413, read failures return 400, bodies are closed.
- An application name matching multiple servers within the same tenant is rejected before status updates, in addition to cross-tenant ambiguity rejection.
- No webhook routes were mounted; inherited middleware was not modified.
- Tenant ownership on the service/API path: handlers bind `tenant.FromGin`, `ArgoCDService` reads/writes through `tenant.WithTenantScope`, `tenant_id` is persisted on server/repository/application/history/event rows, and the server-name unique key becomes `(tenant_id, name)` via migration `000043`. Webhook deliveries still carry no verified tenant identity; a match spanning tenants fails closed instead of syncing.

## Evidence

- Authentication, missing/wrong/rotated secret, signed-body tampering, malformed JSON, size boundary and read-failure tests passed.
- Required local MySQL, CGO_ENABLED=1, MinGW64: complete argocd and opsinit race suites passed (28.640s / 1.418s package times), zero skipped tests, no DATA RACE output.
- Independent bounded CODE review by 查无漏 approved this patch, explicitly not route exposure or T12 completion; see review.md.
- Testmysql creates and drops per-test databases using the ops_t12_20261127 prefix; cleanup is checked separately before closeout.

## Open acceptance requirements

All three original task acceptance criteria remain unchecked. Public external-auth registration must be solved in Base and consumed through a formal release; no local CSRF override is permitted. Persistent replay rejection, server/tenant-bound authentication, old-token/server invalidation, generation/remoteUID ordering, repository remote/local consistency, real ArgoCD and least-role acceptance remain open. A valid global token plus an unambiguous application name does not establish server ownership.

The archived 2026-11-25 Base coordination packet concerns the already-published 0.19.0 baseline, not proof that a CSRF extension has been implemented or scheduled. Its old pending S2 text must not be used as the current T12 blocker decision.
