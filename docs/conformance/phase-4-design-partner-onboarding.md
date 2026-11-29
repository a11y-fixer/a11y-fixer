# Phase 4 — Design-partner onboarding runbook

**Status:** operator runbook. **The software is already shipped.** This is the
last strand of issue #85 and the Phase 4 *verification bar*:

> Onboard **one** design-partner customer on the warranted SLA tier with a
> **signed, queryable ledger** backing their **conformance statement**.

Nothing here is a new build. Every surface this runbook sequences already exists
and is wired end-to-end — entitlement gate (#107), ledger-backed conformance
statement (Phase 1), runtime sensor (#81), alt-text approval queue (#83), and the
remediation-SLA loop (#109). This doc turns those surfaces into a **repeatable
enrollment procedure**, and names the few things that must be true in the
business/infra before a real customer sees the word "warranted."

Companion docs: [`phase-4-warranty-plan.md`](./phase-4-warranty-plan.md) (the
counsel gate), [`warranty-language.md`](./warranty-language.md) (the scope draft),
[`claim-model.md`](./claim-model.md), [`phase-1-ledger-plan.md`](./phase-1-ledger-plan.md).

## Go-live prerequisites (block a real warranted customer; not blocked for a dry run)

These are **not code tasks** — they are the external gates the warranted tier
hangs on. A design partner can be walked through the whole flow on an internal
install before these land; a *contractually warranted* customer cannot.

| # | Prerequisite | Where it lives | Owner |
|---|---|---|---|
| 1 | **Counsel sign-off** on the limited-warranty scope | sign-off record in [`phase-4-warranty-plan.md`](./phase-4-warranty-plan.md) | founder + counsel |
| 2 | **`SLA_WINDOW` ratified** (the remediation clock) | same sign-off record; set `SLA_WINDOW_DAYS` env to match | founder + counsel |
| 3 | **Marketplace listing published** + the plan id filled into `WARRANTED_PLAN_IDS` in `packages/app/src/entitlement/tier.ts` | GitHub Marketplace + that file (the **go-live switch** — empty today ⇒ everyone resolves to `free`) | founder |
| 4 | **Supabase schema provisioned** (claims, audits, revisions, subscriptions) and **`CONFORMANCE_SIGNING_KEY` set** on the app env | Supabase + Vercel env (`conformance-signing-key-handling`) | founder |
| 5 | **Action `dist` released** so the shipped Action emits ledger facts | a GitHub Release moving the floating tag (`release-moves-v1-tag`) | founder |

Until #3 lands, `isWarranted(...)` returns `false` for every account, so the
gated surfaces (ledger, approval queue, remediation SLA) show the upsell panel —
which is the correct, safe default.

## The enrollment procedure

Each step maps to a surface that already exists. "Operator" = us; "partner" =
the design-partner customer.

1. **Entitle the account.** The partner subscribes to the warranted Marketplace
   plan (or, for a pre-listing dry run, seed a `subscriptions` row for their
   account with a plan id in `WARRANTED_PLAN_IDS`). `resolveTier` flips the
   account to `warranted`; `provision.ts` re-mints their license token with
   `tier:'warranted'` on next dashboard load.

2. **Install + scan.** Partner installs the GitHub App on the repos to enroll and
   runs the Action (free, open-core). Deterministic scanner claims land in the
   ledger; the runtime sensor (4.1.3) and semantic alt-text producer add their
   facts where configured.

3. **Enroll the subjects.** Decide the exact `(subject, criterion)` set the
   warranty will cover — per page / component / flow, never "the whole site."
   This is the scope the Conformance Statement will enumerate. Coverage is only
   ever what crosses the confidence floor `F = 1.0` (see the warranty plan).

4. **Human-review to cross the floor.** For every criterion that must be
   warranted but rests on `semantic` or sampled evidence, escalate through the
   **approval queue** (`/dashboard/<id>/approvals`) and the **audit** review
   (`/dashboard/<id>/audits/<auditId>`): a reviewer records a verdict per success
   criterion. Machine-only `supports` is **blocked from publish** by design, so a
   published statement never rests on automated evidence alone.

5. **Publish the conformance statement.** Publishing the audit
   (`.../audits/<auditId>/publish`) freezes an immutable revision **and signs the
   human-attested verdicts into the ledger** (`createRevisionForAudit` →
   `reconciledToClaimDrafts` → `writeClaims`), stamping the backing claim ids into
   the frozen snapshot. The partner gets a public permalink at
   `/statement/<slug>` — the **queryable, signed conformance statement** that is
   the verification bar. `verifyAuditWarranty` re-verifies the chain and
   cross-checks the snapshot against the claims, so tampering either voids it.

6. **Turn on the remediation SLA.** The partner's covered pairs are now watched by
   the remediation-SLA loop (`/dashboard/<id>/sla`): a covered claim regressing to
   `fail` opens an incident, and the ledger timestamps prove detection and fix
   against `SLA_WINDOW`. (Banner still says "placeholder" until prerequisite #2
   lands.)

## Verification bar — the exit checklist for #85

The strand is met when, for **one** real design partner:

- [ ] Account resolves to `warranted` (prereq #3 live, subscription active).
- [ ] At least one repo scanned; ledger holds signed claims for the enrolled subjects.
- [ ] Every warranted `(subject, criterion)` pair crosses `F = 1.0` via
      deterministic/observed-runtime `pass` or a `human-reviewed` verdict.
- [ ] A **published** conformance statement exists at `/statement/<slug>`, its
      verdicts signed into the ledger, and `verifyAuditWarranty` returns valid.
- [ ] The remediation-SLA view is live for their covered pairs, against a
      counsel-ratified `SLA_WINDOW`.
- [ ] Counsel has signed off (prereq #1) so the word "warranted" is contractually safe.

When every box is ticked for one partner, #85's design-partner strand is done and
the issue's remaining open items are the recurring GTM/billing ones, not code.

## What is explicitly NOT in this runbook

- **Pricing/packaging prose and the Marketplace listing copy** — business, not
  code; sits with prereq #3.
- **Auto-remediation** beyond the existing fixers — the SLA loop measures and
  proves remediation timing; it does not promise unattended fixes.
- **Indemnification terms/caps** — downstream of counsel + an underwriting
  partner (see the warranty plan).
