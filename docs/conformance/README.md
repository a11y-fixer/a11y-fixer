# Conformance-as-a-guarantee: Phase 0 design docs

Phase 0 (D-lite) of the [north-star plan](../../.context/plans/a11y-fixer-pro-the-conformance-as-a-guarantee-nort.md):
define the provable claim before any ledger code. These are **design specs, not
implementation.** Each later phase gets its own `/autoplan` before building.

| doc | what it pins |
|---|---|
| [`claim-model.md`](./claim-model.md) | the Conformance Claim data model + ledger invariants — the contract every producer and the warranty build against |
| [`wcag-2.2-aa-matrix.md`](./wcag-2.2-aa-matrix.md) | every WCAG 2.2 A+AA criterion classified into machine / runtime / semantic / human — the product spec for the Phase 2 sensor and Phase 3 agent |
| [`warranty-language.md`](./warranty-language.md) | limited-warranty scope, strictly bounded to ledger-proven claims (⚠️ not legal text, counsel gate pending) |
| [`phase-3-next-semantic-criterion.md`](./phase-3-next-semantic-criterion.md) | Phase 3 (#102): ranks the deferred semantic criteria by liability weight, picks **2.4.4 Link Purpose**, and specs/ships its producer on the 1.1.1 pattern |
| [`phase-4-warranty-plan.md`](./phase-4-warranty-plan.md) | Phase 4 gate: counsel-ready warranty + indemnification scope, ratified floor `F = 1.0`, and the counsel sign-off record (⚠️ awaiting sign-off) |
| [`phase-4-design-partner-onboarding.md`](./phase-4-design-partner-onboarding.md) | Phase 4 operator runbook: enroll one design partner on the warranted tier with a signed, ledger-backed conformance statement — the #85 verification bar (software shipped; go-live prereqs listed) |

## Phase 0 headline findings

- **Machine-decidable (M) is ~24% of A+AA** and nearly all shipped — it's the
  current product's ceiling, confirmed.
- **Runtime-observable (R) is ~44%** — the single biggest provable-coverage unlock.
  The Phase 2 sensor roughly doubles what the ledger can prove; it's higher-leverage
  than the AI agent. (Plan order unchanged: Phase 1 ledger is still the spine.)
- **4.1.1 Parsing is removed in WCAG 2.2** — no claim emitted.
- **2.5.3 Label in Name** is a cheap deterministic win the core tier doesn't yet
  cover — closeable independently of the phased build.

## Open Phase 0 exit items (before Phase 1 `/autoplan`)

- ~~Set the confidence floor `F` for warranty inclusion (with counsel).~~ **Done:**
  ratified `F = 1.0` in [`phase-4-warranty-plan.md`](./phase-4-warranty-plan.md).
- Counsel confirms the warranty scope is draftable into enforceable language —
  tracked in the Phase 4 [sign-off record](./phase-4-warranty-plan.md#sign-off-record-fill-to-clear-the-gate--owner-founder--counsel).
- Canonical signed-body serialization — deferred into the Phase 1 schema work.
