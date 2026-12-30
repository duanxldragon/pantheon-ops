# NEXT-002 Test Log

- `check-method-consumption.mjs --update --source-commit 8bf1f6cd...`：PASS
- `check-method-consumption.mjs`（无 --allow-descendant 严格模式）：PASS
- 干净树断言：`git status --porcelain` 条目数 = 0（断言通过后才生成候选事实）
- 前端 `npm run build`（含 prebuild 门禁）：PASS
- 后端 `go build ./cmd/server`（msys64 + CGO_ENABLED=1）：PASS
  candidate status=clean-candidate-build
  base=pantheon-base-v0.26.11 commit=8045a309379e034c913a47c4678f073c44fd3a10 checksum=3eb708ba6e566a5ef158a790977081b837f61a407d652b94d1354981e4d419d3
  ops branch=chore/next-002-303-final-closeout head=27a815c908446d4eb629ad722be38c25c9fa9261 version=0.26.11 dirty=false statusEntries=0
  migrations sql=118 up=59 down=59 preflight=1 latest=000062_observability_alert_resource_group_close_lease.up.sql
  frontend dist exists=true files=207 bytes=7954681 aggregateSha256=fb92af70ad04af26c705ac582aa51d5bc4ac9ff5f5191690dec9049061e50eb3
  backend binary exists=true bytes=123033600 sha256=cf6062933b61d360bb7aedb82b5e55ee5dd95bb11585baa3eb9cce14e6c49a19
