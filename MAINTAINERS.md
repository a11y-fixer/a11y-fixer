# Maintainers

This file lists the people with merge rights on a11y-fixer and how to join them.
For how decisions are made, see [`GOVERNANCE.md`](./GOVERNANCE.md); for how to
contribute, see [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Current maintainers

<!--
List one row per maintainer with their GitHub handle and the areas they own.
Keep this in sync with .github/CODEOWNERS. Replace the placeholder below.
-->

| Name | GitHub | Areas |
|------|--------|-------|
| _a11y-fixer (steward)_ | `@a11y-fixer` | All packages; final decisions |

## Becoming a maintainer

Maintainers are added by the steward based on a track record of high-quality
contributions and good judgment in review. A typical path:

1. Land several well-scoped pull requests that pass CI and review.
2. Help triage issues and review others' pull requests.
3. An existing maintainer or the steward nominates you; the steward confirms.

New maintainers are added to the `@a11y-fixer/maintainers` team and to the
relevant entries in [`.github/CODEOWNERS`](./.github/CODEOWNERS).

## Responsibilities

- Review pull requests in your areas and keep turnaround under about a week.
- Uphold the [Code of Conduct](./CODE_OF_CONDUCT.md) and the
  [DCO](./DCO) sign-off requirement.
- Protect the open-core/proprietary boundary described in
  [`GOVERNANCE.md`](./GOVERNANCE.md): never move a feature out of the open core,
  and keep the licensing and signing paths (`packages/licensing`,
  `packages/app`) carefully reviewed.

## Stepping down

Maintainers may step down at any time by opening a pull request removing
themselves from this file and CODEOWNERS. Inactive maintainers may be moved to
an emeritus list by the steward.
