# Phase 4 — Warranty language + counsel sign-off: the gate (design + sign-off package)

**Status:** counsel-ready package. **No code.** This is the Phase 4 analog of the
Phase 2 ([`phase-2-sensor-plan.md`](./phase-2-sensor-plan.md)) and Phase 3
([`phase-3-agent-plan.md`](./phase-3-agent-plan.md)) spikes, but Phase 4 is a **gate,
not a build task**: the paid ("warranted") tier cannot ship until counsel signs off on
the limited-warranty language. This doc exists so counsel reviews a concrete, scoped
artifact — and so the sign-off becomes a tracked, auditable repo state. Companion docs:
[`claim-model.md`](./claim-model.md), [`wcag-2.2-aa-matrix.md`](./wcag-2.2-aa-matrix.md),
[`warranty-language.md`](./warranty-language.md) (the scope draft this ratifies).

> ⚠️ **NOT LEGAL TEXT. NOT APPROVED UNTIL THE SIGN-OFF RECORD BELOW IS FILLED.**
> This pins *what the system can defensibly stand behind* so counsel can turn it into
> enforceable warranty language. No customer sees the word "warrant" or "indemnify"
> until a lawyer signs off. The value here is the **scoping discipline**, not the prose.

This doc closes issue #84 — except the one line only a lawyer can tick.

## Why this phase, and why it's a gate

The business is **conformance-as-a-guarantee**: we sell warranted conformance (an SLA),
not fixes. The warranty *is* the product. That makes the warranty language the single
highest-risk artifact in the whole plan — a guarantee wider than the evidence is the
**accessiBe failure mode** (regulators and plaintiffs' lawyers now flag overlay
"compliance" claims as deceptive). We do the exact opposite and make the scope boundary
a feature: **we warrant only what the ledger proves, at the confidence it proves it.**

Every sentence of real warranty language must trace to a **signed claim in the ledger**
([`claim-model.md`](./claim-model.md)). If the ledger cannot produce a `pass` or
`human-reviewed` claim above the confidence floor for a `(subject, criterion)` pair,
that pair is **outside** the warranty — stated explicitly, never buried. This is what
keeps the guarantee underwritable, and it is why Phase 4 runs *in parallel* with the
Phase 2/3 build: the gate must be cleared before the warranted tier ships, so it must
not become the critical path later.

## The ratified confidence floor: `F = 1.0`

**Decision (ratified):** `F = 1.0`.

A machine (`deterministic`) or runtime claim enters warranty scope **only** at
`confidence = 1.0` on a **directly observed** fact. Everything probabilistic —
sampled runtime inference below 1.0, and *all* `semantic` (AI) claims — is
**categorically below the floor** and reaches warranty scope only by escalating to a
`human` claim carrying `human-reviewed` state.

This formalizes the stance the Phase 3 plan already builds on
([`phase-3-agent-plan.md`](./phase-3-agent-plan.md): "a semantic claim is categorically
below warranty scope … it must always escalate to a human") and the `claim-model.md`
invariants (3: confidence is honest; 5: semantic never self-certifies).

**Rationale.** Start maximally conservative. A false `pass` laundered into the record is
worse than an honest `fail` — it is the exact claim the warranty stands on, so a wrong
one is a direct liability. We loosen `F` below 1.0 only with (a) the Phase 3
override-rate signal showing a producer is reliably right, **and** (b) counsel sign-off.
Until both exist, `F = 1.0` is the floor across every producer.

### What crosses the floor into warranty scope

| state + method | confidence | in warranty scope? |
|---|---|---|
| `pass`, `deterministic` | `1.0` (always) | **Yes** — the M bucket |
| `pass`, `runtime`, directly observed | `1.0` | **Yes** — the R bucket (observed, not sampled) |
| `pass`, `runtime`, sampled inference | `< 1.0` | No → routes to human review |
| `pass`/`fail`, `semantic` (AI) | `< 1.0` always | **No, ever** → must escalate to a human |
| `human-reviewed` | `1.0` (trust ceiling) | **Yes** — the only path for the S and H buckets |
| `not-evaluated` | — | **No.** Silence is never coverage. |

Coverage is **per `(subject, criterion)`**, never "the whole product is accessible."

## Counsel-ready limited-warranty language (scope for counsel to draft)

For each **subject** (flow / page / component) enrolled on the warranted tier, we stand
behind a criterion iff the ledger holds a current, unsuperseded claim that crosses the
floor above. The customer-facing **Conformance Statement** enumerates exactly which
criteria are covered for which subjects, generated from the ledger, with every piece of
evidence addressable by content hash.

The warranty is **two measurable promises**, both checkable against the ledger:

1. **State promise.** As of the signed assessment snapshot, each Covered
   `(subject, criterion)` pair is in `pass` or `human-reviewed`, with ≥1 addressable
   evidence ref (`claim-model.md` invariant 6).
2. **Remediation promise (the SLA half).** If monitoring (the Phase 2 sensor / re-scan)
   records a Covered criterion regressing to `fail`, we remediate within **`SLA_WINDOW`**
   and the ledger timestamps prove both the detection and the fix.

> **`SLA_WINDOW` is a business input, not a design output.** It is the remediation
> clock (hours/days) and is set by founder + counsel + any underwriting partner as part
> of this gate. Placeholder until set; it does not block the scope sign-off.

> **Implementation (#85).** The remediation-promise monitoring loop ships in
> `packages/app/src/conformance/remediation-sla.ts` (`slaIncidents` / `detectSlaIncident`),
> with the warranty floor predicate in `warranty-scope.ts` (`crossesFloor`). It is derived
> live from the signed ledger — detection = the regressing `fail` claim's `assertedAt`, fix =
> the superseding Covered claim's `assertedAt` — and surfaced (warranted-tier-gated) at
> `/dashboard/<id>/sla`. `SLA_WINDOW` is a placeholder (`DEFAULT_SLA_WINDOW_DAYS`, overridable
> via the `SLA_WINDOW_DAYS` env var) until counsel sets the real value here; the UI banner
> says as much, so these states are not presented as warranted commitments yet.

### Draft prose stub (illustrative only — for counsel to rewrite, not to ship)

> "For each web page, component, or user flow You enroll and We confirm as Covered (as
> listed in Your Conformance Statement), We represent that, as of the signed assessment
> snapshot identified therein, that item met the referenced WCAG 2.2 Level A/AA success
> criteria, evidenced by the cryptographically signed conformance record. Where a Covered
> criterion is later observed to regress, We will remediate it within the applicable
> service-level window. This representation extends only to the specifically enumerated
> criterion/item pairs and to no others, and does not constitute a representation
> regarding criteria marked Not Evaluated, items outside the enrolled set, assistive-
> technology combinations outside the tested matrix, or the outcome of any legal or
> regulatory proceeding."

## Indemnification — scoped strictly to ledger-proven claims

Indemnification, **if offered**, attaches **only** to Covered `(subject, criterion)`
pairs that cross the floor: `pass` from `deterministic` or directly-observed `runtime`
producers at `confidence = 1.0`, or `human-reviewed`. **Everything below `F` carries an
audit gate and is expressly excluded** from indemnity until it reaches scope as a
`human-reviewed` claim. Indemnity sits downstream of counsel **and** an underwriting
partner — this doc defines its *scope boundary*, not its prose or its caps.

### Exclusions (led by the most important carve-out)

- **No legal-outcome / no-regulatory-result guarantee.** We warrant the **conformance
  state and our remediation SLA** — not that any lawsuit, demand letter, or regulator
  reaches a given conclusion. This is the single most important line; counsel draws it
  precisely.
- Any criterion in `not-evaluated` state — silence is never coverage.
- `semantic` (AI) claims that have **not** been human-confirmed — no warranty or
  indemnity, ever (`claim-model.md` invariant 5).
- Runtime claims from **sampled inference** below `F = 1.0`.
- **Post-snapshot drift.** The warranty attaches to a signed snapshot; content the
  customer changed after the last claim on an unmonitored subject is out of scope until
  re-asserted. (This is why the Phase 2 sensor matters — continuous re-assertion shrinks
  the drift window.)
- Third-party embeds / iframes / user-generated content we do not scan or sense.
- Conformance under assistive-technology combinations outside the tested matrix (named
  explicitly in the real doc).

## The sign-off gate — how issue #84 is actually cleared

Counsel works through the checklist, then fills the record. A filled record is the
auditable repo state that lifts the ⚠️ banner and unblocks the warranted tier; an
unfilled record keeps it blocked (enforced socially by this doc, not by CI).

### Counsel review checklist

- [ ] The scope is **draftable into enforceable limited-warranty language** as written.
- [ ] Every covered claim traces to a ledger state+method that crosses `F = 1.0`.
- [ ] The carve-outs are complete and the **no-legal-outcome** line is drawn precisely.
- [ ] Indemnification scope (ledger-proven only; below-`F` audit-gated) is defensible.
- [ ] `SLA_WINDOW` is set and the remediation promise is operable against it.
- [ ] Nothing a customer sees uses "warrant"/"indemnify" outside this approved scope.

### Sign-off record (fill to clear the gate — owner: founder + counsel)

| field | value |
|---|---|
| Reviewing counsel | _(name / firm — unfilled)_ |
| Date of sign-off | _(unfilled)_ |
| Doc version reviewed (commit SHA) | _(unfilled)_ |
| Scope confirmed draftable/defensible | _(unfilled: yes / no)_ |
| `SLA_WINDOW` set to | _(unfilled)_ |
| Notes / conditions | _(unfilled)_ |

## Phase 4 exit checklist (maps 1:1 to issue #84)

- [x] **Finalize the limited warranty language**, scoped strictly to what the ledger
      proves, with human-audit gates on anything below `F`. _(This doc + `warranty-language.md`.)_
- [ ] **Counsel reviews and confirms** the scope is draftable/defensible before any
      customer sees "warrant." _(Owner: founder + counsel — the sign-off record above.)_
- [x] **Define indemnification** scoped strictly to ledger-proven claims; everything
      else audit-gated. _(Scope defined above; prose/caps downstream of counsel + underwriter.)_
- [x] **Set the confidence floor `F`** — ratified `F = 1.0` (Phase 0 open exit item closed).

Everything above the floor, nothing below it.

> **Onboarding (#85).** Once this gate is cleared, the repeatable enrollment of a
> design partner on the warranted tier — and the #85 verification bar — is the
> operator runbook in
> [`phase-4-design-partner-onboarding.md`](./phase-4-design-partner-onboarding.md).
