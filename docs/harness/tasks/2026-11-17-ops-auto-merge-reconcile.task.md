---
title: pr-auto-merge 令牌矛盾裁定（Approach A 落地）
doc_type: Remediation
layer: business
status: Archived
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
updated_at: 2026-11-20
---

# Task Packet: pr-auto-merge 令牌矛盾裁定（Approach A 落地）

Closed by 2026-11-20 board-complete. Manifest historyCloseout carries disposition.

## Result — History Closeout 2026-11-20

Manifest disposition: completed

auto-merge 令牌矛盾（github.token vs RELEASE_GATE_TOKEN）裁定 Approach A 落地：pr-automation.yml 改用 RELEASE_GATE_TOKEN（含 fail-closed 分支与 ci.yml 触发器），decision.md + commands.json + review=Y 保全；PE review 通过。

Residual finding/owner/successor/proof: .harness/evidence/2026-11-20-ops-board-complete/dispositions.json. Canonical references remain archive-aware.

## Goal

- Historical packet; the original goal remains in the source body.

## Primary Layer

business/*

## Dependency Layers

- none

## Harness Profile

- Template: custom
- Overlay: pantheon-ops
- Quality Profile: legacy
- Portable Failure Class: legacy
- Owner Layer: business
- Coverage Dimensions:
  - maintainability

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`

## Scope

### In

- Historical packet; the original scope remains in the source body.

### Out

- none

## Expected Files

### Create

- none

### Modify

- none

### Do Not Touch

- none

## Implementation Notes

- Historical packet; no additional implementation notes were recorded.

## Verification Plan

- not recorded in this historical packet

## Linkage

- Task ID: `2026-11-17-ops-auto-merge-reconcile`
- Task Manifest: `.harness/tasks/2026-11-17-ops-auto-merge-reconcile/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-11-17-ops-auto-merge-reconcile/`
- Review File: `.harness/evidence/2026-11-17-ops-auto-merge-reconcile/review.md`

## Evidence Required

- command result summary

## Human Gates

- none

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
