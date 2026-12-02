# Evaluation: should the proprietary parts move from BSL to OCVSAL?

**Status:** Open — evaluation only. No license change is made by this document.
**Decide by:** _TBD (founder/counsel)._
**Owner:** steward.

## Context

Open Core Ventures recommends a specific two-license structure for open-core
projects (see <https://handbook.opencoreventures.com>, "Licensing and
distribution"):

- **Open core:** a permissive OSS license (MIT preferred) for the free parts.
- **Proprietary:** the **OCV Source Available License (OCVSAL) v1.0**
  (<https://github.com/OpenCoreVentures/open-core-ventures-source-available-license>)
  for the paid parts — source-available, free for non-production use, production
  use requires a commercial agreement.
- **One distribution, two licenses**, with proprietary code in a clearly named
  `/proprietary` subdirectory and the root `LICENSE` mapping directories to
  licenses. Avoid names like `/ee` or `/enterprise-edition`.

## Where we are today

- Open core is MIT, which matches OCV's preference: `packages/core`,
  `packages/cli`, `packages/mcp` (published to npm). `packages/licensing` is MIT
  but private.
- The **repository root** is **Business Source License 1.1** (Change Date
  2030-10-26 → Apache-2.0), not OCVSAL.
- Source-available proprietary-ish code is BSL: `packages/ai`,
  `packages/github-action`.
- The hosted control plane `packages/app` is fully proprietary (`UNLICENSED`).
- We separate by **package**, not by a single `/proprietary` directory.

A root `LICENSE` directory→license map, per-package `LICENSE` files, and a
`NOTICE` were added (this is already OCV-aligned on hygiene). The open question
is only whether to **swap the proprietary license text from BSL to OCVSAL** and
whether to adopt the `/proprietary` directory convention.

## Options

### Option 0 — Keep BSL (status quo + hygiene). _Current._
- **Pros:** No migration. BSL is well understood, time-delimited (auto-converts
  to Apache-2.0), and already consistently applied. Per-package separation is
  arguably clearer than a single directory for a monorepo.
- **Cons:** Not the license OCV standardizes on; BSL's "production use" line is
  defined by our Additional Use Grant rather than OCVSAL's commercial-agreement
  model.

### Option 1 — Adopt OCVSAL for the proprietary/source-available parts.
Replace BSL with OCVSAL text for `ai` and `github-action` (and optionally wrap
`app`), keeping MIT for the open core.
- **Pros:** Matches OCV's recommended two-license model exactly; OCVSAL is
  purpose-built for "source-available, pay to run in production."
- **Cons:** OCVSAL has **no automatic change date** — we would lose the BSL
  property that each version becomes Apache-2.0 after four years (a point we
  advertise in the README). Relicensing is effectively one-way and needs the
  agreement of contributors to date (today there is no external copyright spread
  of note, and with the DCO now in place copyright stays with authors — so a
  future relicense would need their sign-on). Changing the license of
  **published npm packages** is disruptive; note the proposed proprietary
  packages are **not** published, which limits the blast radius.

### Option 2 — Adopt OCVSAL **and** restructure into `/proprietary`.
As Option 1, plus collapse `ai` + the proprietary slices into a `/proprietary`
subtree per OCV convention.
- **Pros:** Most literally OCV-aligned.
- **Cons:** Largest change. Our monorepo already expresses the boundary through
  package names and per-package licenses; a `/proprietary` move would churn
  imports, `workspace:*` wiring, the committed Action `dist/`, and CI lane maps
  for little practical gain. OCV itself allows per-file/per-package separation.

## Preliminary recommendation

Lean **Option 0 / defer** unless a go-to-market or investor reason requires
OCVSAL specifically. Rationale: we already satisfy OCV's intent (MIT core,
clean paid/free boundary, directory map, NOTICE), BSL gives us the
auto-Apache-2.0 property we publicly promise, and the only packages that would
change are unpublished — so the upside of swapping to OCVSAL is mostly symbolic
while it costs us the time-delimited guarantee. Revisit if/when: (a) OCV or an
investor asks for OCVSAL explicitly, (b) we want the exact OCVSAL
commercial-agreement production-use model, or (c) we add a published package
that should be source-available rather than MIT.

If we do proceed, do it as its own PR with a short blog post explaining the
change (OCV's relicensing guidance), keep MIT untouched, and preserve or
consciously drop the change-date property with eyes open.

## Decision log

- _TBD_ — record the decision and date here.
