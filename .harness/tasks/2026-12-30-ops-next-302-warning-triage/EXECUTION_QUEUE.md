# NEXT-302 Execution Queue

- [x] Capture baseline 22 permission warnings and 74 audit warnings; identify Base-identical shared files
- [x] Classify every permission warning (17 normal, 1 legacy Type F baseline, 4 Base-first)
- [x] Classify every audit warning (27 fixed real gaps, 11 applications fixed/checker-limited, 16 read-like/false positive, 20 Base-first)
- [x] Add semantic audit metadata to Ops business write handlers (deploy/filedist/observability/applications)
- [x] Fix stale integration ID in applications dependency gate test
- [x] Run build, vet, targeted package tests, permission/audit checkers and boundary checks
- [x] Archive triage tables and before/after logs; update queue/STATUS/TASK_INDEX
