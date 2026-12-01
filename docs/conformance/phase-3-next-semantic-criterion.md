# Phase 3 — the next semantic (`S`) criterion: ranking + build item

**Status: DECIDED + SHIPPED.** Closes issue #102. This doc ranks the deferred
semantic criteria by **liability weight** (the rule set in
[`phase-3-agent-plan.md`](./phase-3-agent-plan.md), §Non-goals), picks the next one,
and specs the producer that was built for it. The 1.1.1 alt-text producer is the
pattern; see that plan for the trust model (Action generates / app gates, the
deterministic veto floor, the confidence-gated approval queue, warranty floor `F = 1.0`).

## Why a second criterion now

v1 governs exactly one `S` criterion — 1.1.1 meaningful alt text. The design spike
deferred the other five (1.3.3, 1.4.5, 2.4.4, 3.2.4, 3.3.3) and ruled that the next
is chosen by **complaint/settlement frequency, not tractability** — the same
beachhead discipline as Phase 2. This doc executes that ruling.

## Ranked shortlist (by liability weight)

| rank | criterion | name | liability signal | existing tool to govern? |
|---|---|---|---|---|
| **1** | **2.4.4** | **Link Purpose (In Context)** | **Highest.** "Empty links" / generic link text ("click here", "read more") is one of WebAIM's **six** failure types that account for ~96% of all detected errors — ~46% of the top-million home pages, seven years running — and a staple of ADA demand letters. | **Yes** — the auto-applying `LinkTextFixer` (`wcagId='2.4.4'`, `GENERIC_LINK_PATTERNS` + `rewriteLinkText`). |
| 2 | 1.4.5 | Images of Text | Moderate. Appears in audits but rarely the pleaded count; detection needs OCR + judgment (text baked into pixels). | No. |
| 3 | 3.3.3 | Error Suggestion | Moderate. Rides the "forms are inaccessible" theme, but the *suggestion* sub-criterion is seldom pleaded distinctly vs. 3.3.1/3.3.2 (labels). | No. |
| 4 | 1.3.3 | Sensory Characteristics | Low. "The round button on the right" — rarely detected, rarely pleaded. | No. |
| 5 | 3.2.4 | Consistent Identification | Low. Cross-page naming consistency — almost never a demand-letter count. | No. |

**Pick: 2.4.4 Link Purpose (In Context).** It is the only remaining `S` criterion
that is *both* a top-cited liability *and* already has a live AI tool to **govern**
rather than build generation from scratch — exactly the two properties that made
1.1.1 the first beachhead. (Sources: WebAIM Million "six failure types"; ADA
demand-letter prevalence summaries. No public dataset codes pleaded WCAG counts
precisely; liability weight here is the convergent read across those sources.)

## Build item (sized) — the 2.4.4 Link Purpose semantic producer

**Shape:** identical to the 1.1.1 producer — propose a confidence-scored link-text
rewrite, re-judge it against a deterministic backend veto floor, route it to the
existing human approval queue. Never auto-apply. The claim/ledger/approval **spine
is unchanged**; `semantic-derive` is generalized to be criterion-agnostic so both
criteria flow through one path.

**Pure contract + veto floor** — `packages/core/src/semantic/`:
- Criterion-agnostic primitives extracted to `shared.ts` (schema tag, confidence
  ceiling 0.99 / threshold T=0.5, `gatedConfidence`, token/quote/stem helpers, the
  generic degeneracy check parameterized by max length). `alt-text.ts` re-exports
  them so its long-standing public API is unchanged.
- New `link-purpose.ts`: `LINK_PURPOSE_CRITERION='2.4.4'`, `LinkNameProposal(Draft)`,
  and `linkNameVeto({ linkText, context, href })` with reasons `empty-context`,
  `degenerate-output` (`MAX_LINK_NAME_LENGTH=100`), `low-signal` (still-generic text),
  `href-only` (every token derived from the href slug — the link-text analog of
  alt-text's `filename-only`).
- `index.ts` adds the `SemanticProposal` union + dispatchers `semanticVeto` /
  `semanticValue` / `semanticCriterionOf`.

**Backend gate** — `packages/app/src/conformance/semantic-derive.ts`: `parseProposal`,
`deriveSemantic`, and `semanticTelemetry` route each proposal by its (optional)
`criterion` field (absent ⇒ 1.1.1, back-compat) to the right veto; dedup is scoped by
`(subject, criterion)` so an alt-text and a link claim on the same node stay distinct.
The alt-text path is **byte-identical** (same claim body, same evidence blob shape).
No change to `claim.ts`, `ledger.ts`, schema, verifier, or the approval queue.
`wcag-matrix.ts` already buckets `'2.4.4':'S'` and `levelOf('2.4.4')='A'` — no catalog edit.

**Proposal generator** — `packages/ai/src/`: optional `AIProvider.proposeLinkName`
(structured output via `generateObject`, implemented in `ai-sdk.ts`; passed through
`CachingProvider`/`LearningProvider`), and `generateLinkNameProposals` (iterates 2.4.4
violations with a source location, confirms generic current text via
`GENERIC_LINK_PATTERNS`, builds a display-only diff — never writes to disk).

**Action poster** — `packages/github-action/src/semantic-report.ts`: adds the
`link-name-agent`/`1` provenance; the alt-text and link agents each post their own
`a11y-fixer-semantic` check run (single-criterion per report keeps provenance +
telemetry clean). Wired in `index.ts` alongside the alt-text generator, best-effort.

**Ingest + queue** — `check-run.ts` needs no change (derive handles the union); the
store, `approval-service.ts`, the approvals API route, and the dashboard are already
per-`(criterion, model)`. The human-facing proposal value rides the existing
`altText` field (documented) so the approval-queue store needs no migration.

**The approved value for 2.4.4 reaches warranted state** only via a superseding
`human` claim from the queue — identical to 1.1.1, enforced by invariant #5.

**Tests:** `link-purpose.test.ts` (each veto reason + a descriptive pass + gating),
`link-name-proposal.test.ts` (provider present/absent, generic vs non-generic,
missing location, provider throw), and `semantic-derive.test.ts` 2.4.4 cases + a
regression that the alt-text histogram/claims are unchanged.

## Follow-up

The generalized dispatchers (`SemanticProposal` union + per-criterion veto routing)
are now the extension point for the remaining four `S` criteria. The next one is
again chosen by liability weight when its generation tool exists to govern.
