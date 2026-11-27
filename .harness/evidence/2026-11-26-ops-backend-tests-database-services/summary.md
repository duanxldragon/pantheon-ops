# Summary: the Backend Tests gate gets a real MySQL and Redis

## Problem

The required Backend Tests job ran `go test -race ./...` with no `PANTHEON_TEST_DSN`, so every `testmysql` test skipped and read as green: T04's tenant migration tests, T14's, the credential scope tests, async recovery. It also set only the observability-specific Redis address, so the generic `testredis` tests skipped as well. Base's own job already avoids this with a MySQL service and `*_REQUIRED` flags, and documents the trap.

## Change

`backend-tests` now mirrors Base: a MySQL service, a generic Redis service next to the existing observability one, and `PANTHEON_TEST_DSN`, `PANTHEON_TEST_DSN_REQUIRED`, `PANTHEON_TEST_REDIS_ADDR`, `PANTHEON_TEST_REDIS_REQUIRED`. With the REQUIRED flags, a missing DSN or address fails the job instead of skipping. A workflow test pins all of it, and a negative control showed it fails when the guard is removed.

The MySQL service is UTC, not the Asia/Shanghai used elsewhere. The DSN pins `loc=UTC` and the deploy code compares Go-written lease times with `CURRENT_TIMESTAMP(6)` in SQL, so a non-UTC server clock makes a fresh lease look expired. This is why `TestMarkHostResultDefersTerminalTaskUntilActiveAttemptFinishes` failed on a real database: a configuration mismatch, not a product defect.

## What the change exposes

Running the suite with MySQL before the change found that exact failure and nothing else. With a UTC clock (a simulation of the CI service), 26 business packages pass.

## Verified closeout — 2026-11-27

- PR #227 merged as `08bdcf6fca828553a4c33085874ef03729f88c59`. Its exact head `7e073b2e7414582badd191e08404228129ef31f9` passed hosted Backend Tests, run `45661674309`, job `139372989749`, on 2026-11-25 from 17:09:27Z to 17:16:51Z (7m24s, including setup).
- The receipt records 76 successful package lines, `go test -race ./...`, both REQUIRED flags, and no data-race warning. The normalized workflow matches local source: SHA256 `0809c9f64f341b4690f60bf34e813125a60532dc3669eb6573fed818b81e61e5`. See hosted-backend-receipt.json.
- Local workflow/dispatch tests pass: 19 tests, zero failures/skips. Added active-env assertions and removal/comment/UTC counterexamples, including CRLF handling.
- Independent review found a commented-env false positive; fixed and independently re-reviewed PASS. Reviewers did not independently execute tests; see review.md.
- Corrected the manifest's unrelated copied #223 closeout to this task's actual #227 evidence.

## Evidence limits

Historical local timeout and configuration experiments remain in commands.json; they are not substituted for hosted validation. The historical hosted candidate does not validate current unrelated business changes. The sensor hardening is locally verified but not yet committed or rerun on hosted CI. Wiring additional boundary gates is out of scope. This CI task is completed; the full Ops release and runtime acceptance remain open.
