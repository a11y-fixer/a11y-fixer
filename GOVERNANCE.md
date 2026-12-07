# Governance

This document describes how a11y-fixer is governed and how decisions are made.
It complements [`CONTRIBUTING.md`](./CONTRIBUTING.md) (how to contribute) and the
company [handbook](#handbook) (how the company operates).

## Project model

a11y-fixer is an **open-core** project. An open source core is published under
permissive (MIT) terms, with proprietary features and a hosted control plane
built around it. See [`LICENSE`](./LICENSE) for the per-directory license map and
the README's "License & pricing" section for what is free versus paid.

The project is **company-led**. a11y-fixer (the company) is the steward: it funds
development, holds the trademarks (see [`TRADEMARK.md`](./TRADEMARK.md)), and is
the final decision-maker. We follow an open-core operating model inspired by
[Open Core Ventures](https://handbook.opencoreventures.com): public by default,
contributions welcome, and a core that should keep expanding over time.

## Roles

- **Users** — anyone using the CLI, MCP server, Action, or hosted app.
- **Contributors** — anyone who opens an issue or pull request. All code
  contributions are accepted under the [DCO](./DCO).
- **Maintainers** — trusted contributors with merge rights. Listed in
  [`MAINTAINERS.md`](./MAINTAINERS.md); mapped to areas in
  [`.github/CODEOWNERS`](./.github/CODEOWNERS).
- **Steward (a11y-fixer, the company)** — owns releases, security response, the
  roadmap, licensing, and the final call on scope and feature placement.

## Decision-making

- Day-to-day changes are decided by maintainer review on pull requests. At least
  one maintainer approval is required; CODEOWNERS are requested automatically.
- Larger or cross-cutting changes (new packages, license changes, roadmap
  shifts) are decided by the steward, ideally after discussion in a public
  issue.
- When a decision is contested, the steward makes the final call and records the
  rationale in the issue or the handbook. Decisions aren't final until they're
  written down.

## What is free vs. paid (feature placement)

We follow **buyer-based open core**: we segment by who the feature is for, not by
where the code lives.

- Features for the individual developer — scanning, deterministic fixes,
  sharing, CLI/MCP access — are **free and MIT** (`core`, `cli`, `mcp`).
- Features bought by managers/organizations — cross-repo dashboards, audit and
  conformance documents, entitlements, SLAs — are **proprietary** (`app`), with
  AI-assisted fixers source-available under the BSL during early access.

Two rules keep this honest:

1. **Feature placement is sticky.** We do not move a feature from the open core
   into a paid tier. Movement only goes the other way.
2. **When in doubt, don't make it proprietary.** Growth-driving and
   sharing-related functionality stays in the open core.

Proposals to change placement must be raised as an issue and decided by the
steward, with the reasoning recorded.

## Releases & security

- Release and versioning mechanics live in
  [`CONTRIBUTING.md`](./CONTRIBUTING.md) ("Versioning & release"); user-facing
  changes are recorded in [`CHANGELOG.md`](./CHANGELOG.md).
- Security reports follow [`SECURITY.md`](./SECURITY.md).

## Handbook

Company-level operating norms, values, and the charter live in the public
handbook repository (see the organization's `handbook` and `charter` repos). This
file governs the codebase; the handbook governs the company.

## Changing this document

Amend governance by pull request. Substantive changes are approved by the
steward.
