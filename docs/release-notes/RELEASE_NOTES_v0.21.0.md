# Pantheon Base v0.21.0

Pantheon Base v0.21.0 delivers the compact single-frame operational shell, single-line `GovernanceSummaryBar`, WCAG AA 4.5:1 dark/light contrast across all 4 theme presets with automated CI enforcement, and tree-shaken `GraphChart` / `TreeChart` / `onNodeClick` support in shared `<ChartBox />`.

## Highlights

- **Compact Shell & Single-Line Governance Bar (`2026-12-08-base-compact-shell-and-ui-contracts`)**: Unified 52px flush brand/topbar rhythm, 224px/64px single-focus sider, ghost topbar triggers, 36px tab strip with ARIA keyboard navigation, and 38px borderless single-line `GovernanceSummaryBar`.
- **WCAG AA Contrast & Shared ChartBox**: Enforced 56 dark/light contrast pairs across indigo, emerald, violet, and slate via `check:contrast`, added `--brand-on-primary` and `--font-mono`, extended shared `<ChartBox />` (`GraphChart`, `TreeChart`, `onNodeClick`), split `platform-builder` / `codemirror-vendor` chunks, and throttled post-login idle API prefetch bursts.

## Upgrade Notes

- Consumers (`pantheon-ops`) upgrade via `npm run fetch:base-release -- --release pantheon-base-v0.21.0` and `npm run rebuild:from-base`.
