# Changelog

All notable changes to a11y-fixer are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions below are the
Action's floating-tag releases (`v1.x`); the published npm packages
(`@a11y-fixer/core`, `@a11y-fixer/cli`, `@a11y-fixer/mcp`) version in lockstep on
their own semver line.

Entries for releases before this file existed were backfilled from the git tag
history and are summarized at a high level.

## [Unreleased]

### Added
- Open-core governance and licensing scaffolding: per-package `LICENSE` files for
  every package, a root `NOTICE` for bundled third-party components, a root
  `LICENSE` directory→license map, `CODE_OF_CONDUCT.md`, `GOVERNANCE.md`,
  `TRADEMARK.md`, `MAINTAINERS.md`, `.github/CODEOWNERS`, and this changelog.
- Developer Certificate of Origin (`DCO`): contributions now require a
  `Signed-off-by` trailer, enforced by a new `dco` CI workflow.

## [1.5.0] - 2026-11-30

### Added
- Conformance ledger and warranted-conformance path: signed audit publishing,
  ledger verify CLI, read-model, and dashboard (Phase 1).
- Runtime sensor for WCAG 4.1.3 SPA route-change and status messages (Phase 2).
- Semantic alt-text producer and an approval queue with override-rate tracking
  (Phase 3).
- Warranted-tier entitlement gate and a remediation-SLA monitoring loop
  (Phase 4).
- Auto-fix of accessible names in React/JSX source on the static scan path.

### Changed
- Routed all PDF rendering through a single internal function.
- README simplified into plainer prose; licensing and community scaffolding
  reconciled.

## [1.4.0] - 2026-11-25

### Added
- Conformance document generation: draft WCAG audits from a scan for human
  review, then generate VPAT/ACR, accessibility statement, remediation roadmap,
  and conformance letter; publish a statement over a public permalink.
- Broader framework coverage: Vue/Svelte/Astro, MDX, Angular, Handlebars, and
  Blade templates.
- Many additional fixers (ARIA/table/meta hygiene, inline-spacing, accesskeys,
  autocomplete, and more).
- Opt-in Action telemetry (non-identifying) and author-only analytics.

### Changed
- Dependency upgrades, including Next 16, Supabase SSR 0.12, and Chromium 158.
- Hardened CI workflows (least-privilege tokens, no credential persistence).

## [1.3.0] - 2026-11-22

### Added
- Hosted control plane (`@a11y-fixer/app`): GitHub App auth, webhook sink,
  Check Run ingestion, cross-repo dashboard, Marketplace billing ingestion, and
  dashboard-triggered scans.
- Free-tier license delivery and dashboard setup panel.
- Expanded Markdown accessibility path (AST scanner, more rules, CLI
  `--markdown`) and an opt-in AI fix path in the CLI.
- `@a11y-fixer/licensing` extracted as the single Ed25519 minting source of
  truth.
- SARIF upload to the Security tab for public repos.

### Changed
- Consolidated `@a11y-fixer/core` and `@a11y-fixer/cli` into the monorepo.

## [1.2.0] - 2026-10-30

### Added
- GitHub-native PR reporting (Check Run + inline annotations + sticky comment)
  and a free public-repo tier; rebrand to a11y-fixer.
- Multi-provider LLM support via the Vercel AI SDK (bring your own key).
- Additional AI fixers (dialog/alertdialog, role="img", tooltip/meter/
  progressbar names) and a Markdown scan + fix path.
- Local learning loop so AI fixes match each repo's house style.
- ACT-based detection and fix benchmarks; `COVERAGE.md`.
- SOC2 audit-support artifacts: security policy, secrets runbook, data-flow doc,
  CodeQL.
- A post-fix re-scan gate so cover-ups and regressions never ship.

## [1.1.0] - 2026-10-26

### Added
- Early iterations of the deterministic engine, CLI, and GitHub Action.

## [1.0.0] - 2026-10-25

### Added
- Initial release: deterministic WCAG scanning and fixing with PR output.

[Unreleased]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.5.0...HEAD
[1.5.0]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/a11y-fixer/a11y-fixer/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/a11y-fixer/a11y-fixer/releases/tag/v1.0.0
