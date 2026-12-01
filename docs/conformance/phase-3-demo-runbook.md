# Phase 3 — end-to-end demo runbook (semantic alt-text agent)

**Status:** operator runbook for issue **#100**. **The software is already
shipped** — the `v1` Release moved the floating tag (#97), the `semantic_proposals`
migration is applied to prod (#98), and the demo AI key is provisioned (#99).
Nothing here is a new build; this doc threads the existing pieces into one
cold-followable path through the whole **propose → approve → sign** loop so the
semantic agent can be demoed live on a real repo.

> **TL;DR:** Seed a repo with real `1.1.1` alt-text violations → run the Action in
> `fix` mode so it posts the `a11y-fixer-semantic` check run → the app backend
> re-judges, signs a `semantic` claim, and queues the high-confidence ones →
> an operator approves in `/dashboard/<id>/approvals`, minting a `human` claim
> that supersedes the semantic one and crosses the warranty floor. The one
> non-obvious gate: **the approval queue is warranted-tier**, so a demo
> installation must be entitled first (see prerequisite 6).

Companion docs: the mechanics of the loop are specified in
[`phase-3-agent-plan.md`](./phase-3-agent-plan.md) (the ASCII diagram, the veto
floor, `T` vs `F`, escalation) — this runbook references it rather than restating
the architecture. The design-partner (warranted-customer) variant is
[`phase-4-design-partner-onboarding.md`](./phase-4-design-partner-onboarding.md);
this doc is the OSS/demo variant (no contractual warranty). The demo AI key is
[`../ops/demo-ai-key.md`](../ops/demo-ai-key.md).

## Prerequisites

These must be true on the app deployment before a full-loop demo works. Items 1–4
are already provisioned for the hosted demo (#98/#99); items 5–6 are the demo
operator's setup.

| # | Prerequisite | Where it lives |
|---|---|---|
| 1 | `APP_BASE_URL` set to the externally reachable origin | app env (`lib/env.ts`) — the same-origin guard 403s every approve POST if this is wrong or a proxy strips `Origin` |
| 2 | `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | app env; schema + `semantic_proposals` migration applied (#98) |
| 3 | `GITHUB_APP_ID` / `GITHUB_APP_CLIENT_ID` / `GITHUB_APP_CLIENT_SECRET` / `GITHUB_APP_PRIVATE_KEY` | app env — OAuth sign-in + webhook ingestion |
| 4 | `CONFORMANCE_SIGNING_KEY` **and** `CONFORMANCE_KEY_ID` | app env — without **both**, approve records a decision but mints **no** human claim, so the "fix reaches warranted" half silently no-ops (verify with `pnpm --filter @a11y-fixer/app conformance:check-key`) |
| 5 | A resolvable AI key for the Action's `proposeAltText` | repo/org secret — see [`../ops/demo-ai-key.md`](../ops/demo-ai-key.md). No key ⇒ the Action emits no proposals (honest `[]`, never a guess) |
| 6 | The demo installation entitled to the **warranted** tier | a `subscriptions` row + a warranted plan id — either in the `WARRANTED_PLAN_IDS` env var (per-environment) or committed in `tier.ts` — see step 5 below |

## The loop (steps)

"Operator" = whoever runs the demo (us). "Target repo" = the repo being scanned.

### 1. Pick or seed a repo with real `1.1.1` violations

**Primary path — the canned demo site** (repeatable, violations already planted
across HTML/JSX/Markdown scan paths):

```sh
cd examples/demo-site
./seed.sh <owner>/a11y-fixer-demo      # creates + pushes a standalone public repo
```

The script prints the follow-ups: set `A11Y_FIXER_LICENSE_KEY` (public repos run
free, so optional) and the AI key, and enable **Allow GitHub Actions to create
and approve pull requests** in the repo's Actions settings. `fix` mode opens a
throwaway PR and never touches `main`, so the demo is infinitely repeatable.
`examples/demo-site/README.md` enumerates every planted violation.

**Alternative — a generic OSS repo.** Any repo with `<img>` elements missing a
meaningful `alt` surfaces `1.1.1`. Pick one where the images have **enough
surrounding source context** (nearby headings, captions, link text) — the
deterministic veto floor zeroes out proposals it can't justify
(`empty-context`, `filename-only`, `degenerate-output`, `low-signal` — see
`packages/core/src/semantic/alt-text.ts`), so an image with no context around it
produces no queued proposal.

### 2. Install the GitHub App on the target repo

Install the `a11y-fixer` App on the target repo (manifest:
`packages/app/github-app-manifest.json`; it subscribes to `check_run`, which is
how the backend ingests the Action's output). The `installation` webhook upserts
the installation; sign-in links it to the operator (reconciled at sign-in from
GitHub's own `/user/installations`, so a fresh install is reachable immediately —
no webhook-ordering race).

> **If the install landed *after* your last sign-in** (your session is restored
> from a cookie, which carries no GitHub provider token), it won't be linked yet
> and `/dashboard/<id>/approvals` shows a **"This installation isn't linked to
> your account yet"** panel instead of a 404. Click **"Refresh installations —
> re-authenticate with GitHub"** on that panel (it returns you to the same page);
> the OAuth round-trip re-runs the reconcile and links the fresh install. Linking
> only happens with a fresh provider token, which is why a re-auth is needed here.

### 3. Run the Action in `fix` mode

Add the Action (or use the seeded workflow `.github/workflows/a11y-demo.yml`,
named **"a11y-fixer demo"**):

```yaml
- uses: a11y-fixer/a11y-fixer@v1
  with:
    mode: fix                                      # the semantic check run only fires in fix mode
    anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    github-token: ${{ secrets.GITHUB_TOKEN }}
permissions:
  contents: write
  pull-requests: write
  checks: write
```

Trigger it: `gh workflow run "a11y-fixer demo" --repo <owner>/a11y-fixer-demo`.
Before it mutates source, the Action posts a **`a11y-fixer-semantic`** check run
with `conclusion: neutral` (never blocks a merge); its `output.text` carries the
proposals envelope (schema `a11y-fixer.semantic/1`) for the backend to re-judge.

### 4. Backend re-judges, signs, and queues (automatic)

The `check_run` webhook handler (`packages/app/src/webhooks/handlers/check-run.ts`)
parses the envelope, **re-applies the deterministic veto floor server-side** (it
never trusts the Action's self-reported confidence), emits a `semantic` claim per
surviving proposal (confidence capped below the warranty floor `F = 1.0`), signs
and chains it into the ledger, and inserts into the approval queue only those at
or above the queue threshold `T` (`SEMANTIC_QUEUE_THRESHOLD = 0.5`). This step
requires prerequisite 4 (signing config) or the handler no-ops. Mechanics:
[`phase-3-agent-plan.md`](./phase-3-agent-plan.md).

### 5. Entitle the demo installation (warranted tier)

The approval queue is a warranted-tier surface by design, so a fresh (free)
install shows the upsell, not the queue. For a demo, cross the gate exactly the
way the design-partner runbook's dry-run does — **no demo-only bypass, signing
stays server-gated**:

1. Make a demo plan id resolve to the warranted tier. Two ways:
   - **Per-environment (demo/preview, no code change):** set the
     `WARRANTED_PLAN_IDS` env var on the app deployment to a comma-separated list
     of plan ids (e.g. `WARRANTED_PLAN_IDS=42`). This union's with the committed
     set at runtime, so a single environment can be entitled without touching the
     go-live switch. Set the **same** value for the seed script's process (below).
   - **Go-live everywhere (committed):** add the real plan id to
     `WARRANTED_PLAN_IDS` in `packages/app/src/entitlement/tier.ts` (empty by
     default — the go-live switch; until the Marketplace listing lands, every
     account is `free`) and deploy. One-time, not per-install.
2. Seed the `subscriptions` row for the installation with the script — it reads
   the installation's `account_id`, upserts an active (uncancelled, no-trial) row
   on that account, and refuses with guidance if the plan id is not yet in
   `WARRANTED_PLAN_IDS` (so the tier can't silently stay `free`):

   ```
   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... WARRANTED_PLAN_IDS=<planId> \
   pnpm --filter @a11y-fixer/app conformance:seed-warranted -- \
     --installation <installationId> --plan <planId> --plan-name "Warranted SLA (demo)"
   ```

   (`WARRANTED_PLAN_IDS` here must include the same `<planId>`, or the script
   refuses — it verifies the plan actually resolves to warranted. Omit it only if
   the id is already committed to `tier.ts`.)

   Undo after the demo with `--unseed` (soft-cancels, keeps history). The script
   confirms `isWarranted(store, installationId) === true` on success; a raw SQL
   insert against the `subscriptions` table (schema: `packages/app/db/schema.sql`)
   still works if you prefer.

Also make sure the conformance signing key is set (prerequisite 4) — the approvals
page shows a visible warning when `CONFORMANCE_SIGNING_KEY` / `CONFORMANCE_KEY_ID`
are absent, because an approval then records the decision but mints **no** signed
`human` claim and the fix never reaches the warranted state. Verify the key with
`pnpm --filter @a11y-fixer/app conformance:check-key`.

### 6. Review and approve

Open `/dashboard/<installationId>/approvals`. Each queued proposal shows its alt
text, confidence, rationale, and diff, plus the read-only override-rate and
threshold-calibration tables. Approve (optionally edit the text first) or reject.
An **approve** mints a `human` claim (`confidence: 1`, evidence
`type: 'human-approval'`) that auto-supersedes the semantic claim on the same
`(subject, criterion)` — crossing `F = 1.0`, the warranted state. A **reject**
records the decision only; the semantic claim stays un-superseded (not warranted).
Edited approvals are flagged as overrides and feed the override-rate table.

## Verification checklist

A demo is "live" when a cold operator can, with only this doc:

- [ ] Seed/pick a repo and see `1.1.1` violations.
- [ ] Install the App and sign in; `/dashboard/<id>/approvals` is reachable and the queue shows no missing-signing-key warning. (If the install post-dates your session, use the "refresh installations" re-auth panel from step 2 first.)
- [ ] Run the Action in `fix` mode and see the `a11y-fixer-semantic` check run appear (neutral).
- [ ] See queued proposals in the approvals surface after the webhook is ingested.
- [ ] Approve a proposal → 303 back to the queue; a signed `human` claim supersedes the semantic claim in the ledger.
- [ ] The override-rate table renders. (It only appears once the install has proposals — a truly empty queue shows "No proposals awaiting review" and no tables, so ensure steps 3–4 produced queued proposals first.)

## What is explicitly NOT in this runbook

- **A contractual warranty.** This demos the technical loop; the word "warranted"
  for a real customer is gated on counsel sign-off + the Marketplace listing —
  see [`phase-4-design-partner-onboarding.md`](./phase-4-design-partner-onboarding.md).
- **Publishing a conformance statement / VPAT.** That is the audit-publish flow,
  not the alt-text approval loop.
- **AI-key provisioning details.** Covered by [`../ops/demo-ai-key.md`](../ops/demo-ai-key.md).
