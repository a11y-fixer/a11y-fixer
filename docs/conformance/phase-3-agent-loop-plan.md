# Phase 3 (later breadth) — The multi-tool agent loop across the fixer registry: engineering plan (design spike)

**Status:** design-stage. This spike scopes issue
[#104](https://github.com/a11y-fixer/a11y-fixer/issues/104) — the one piece
[`phase-3-agent-plan.md`](./phase-3-agent-plan.md) explicitly deferred: an LLM tool-calling /
multi-tool agent loop that reasons across the whole fixer registry, instead of governing a single
tool. It is a **design spike, not an implementation** (the issue's acceptance bar). It builds
directly on the shipped single-tool rails: the alt-text semantic producer + confidence gate +
approval queue (issues #83/#89, PRs #91 and #94). Inputs:
[`phase-3-agent-plan.md`](./phase-3-agent-plan.md) (the single-tool proof this generalizes),
[`claim-model.md`](./claim-model.md), [`warranty-language.md`](./warranty-language.md),
[`wcag-2.2-aa-matrix.md`](./wcag-2.2-aa-matrix.md).

## Why this, and why *after* the single-tool proof

The alt-text spike governs exactly **one** tool end-to-end. That was deliberate: the whole point
of Phase 3 is the **guardrail**, and a guardrail is proven on one tool before it is trusted across
many. The rails that spike shipped — a deterministic veto floor, a queue-admission threshold `T`,
the `semantic`→`human` supersede, and the per-`(criterion, model)` override-rate calibration — are
exactly the machinery a multi-tool loop needs. This spike's thesis is therefore narrow and strong:

> **The loop is new *orchestration* over an unchanged spine. It adds no new `ClaimMethod`, no
> trust posture, and no path by which a machine fix reaches warranted state without a human.**

Why *later*, not now:

- **It unlocks no new *provable* coverage on its own.** Each WCAG criterion still earns provable
  conformance through its own producer (deterministic / runtime / semantic). The loop scales
  **fix-breadth** across the `ai-assisted` tools that *already* have a governed semantic producer —
  it does not conjure coverage for a criterion that has none.
- **Pre-requisite: more than one governed semantic tool.** With only 1.1.1 governed today, a loop
  has a single `ai-assisted` destination — nothing to reason *across*. This work sequences after
  the next few `S` criteria (`1.3.3, 1.4.5, 2.4.4, 3.2.4, 3.3.3`, ranked by **liability weight**
  per the phase-3 plan) each have a proven single-tool producer. Until then, the loop is premature.
- **It accumulates the signal it is tuned by.** The override-rate history per criterion is what
  tells us a tool's `T` is safe to loosen; a loop over many tools is only as trustworthy as that
  per-tool signal, which needs time in production first.

## The architectural bet: a loop is orchestration, not a new producer

The same thesis as every prior phase — a new capability on an **unchanged spine**. The loop
introduces no new producer class. `ClaimMethod` stays `'deterministic' | 'runtime' | 'semantic' |
'human'` ([`claim.ts`](../../packages/app/src/conformance/claim.ts)). Per violation the loop does
precisely what the registry already does, then dispatches on the tool's `bucket`.

**Invariant (the load-bearing claim of this spike):** a semantic tool invoked *inside the loop* is
**structurally identical** to the standalone alt-text producer. It emits the same `ClaimDraft`
(`body.method: 'semantic'`, a real sub-1.0 `confidence`, an `agent-rationale` evidence blob) and
hands it to the same `writeClaims` ([`ledger.ts`](../../packages/app/src/conformance/ledger.ts)).
The two named `claim.ts` additions the alt-text spike carried — semantic may not assert
`human-reviewed` state (invariant #5), and semantic must assert `confidence < 1` — **already**
make it impossible for any loop-driven tool to mint a certain-looking or self-certifying machine
claim. The loop inherits that for free; it does not get to relax it.

Non-change list (same as the single-tool spike, restated because the loop must not erode it): no
change to `ledger.ts`, `claim.ts`'s sign/verify core, the ledger schema, or the verifier.

## Bucket dispatch = the trust router

The existing fixer contract is already a uniform, self-describing, self-applying tool surface —
`Fixer { wcagId, bucket, perNode?, canFix(), fix() }`
([`fixer/index.ts`](../../packages/core/src/fixer/index.ts)) — selected first-`canFix`-match by the
ordered [`buildFullRegistry`](../../packages/ai/src/fixers/registry.ts). The loop **selects a tool
exactly the way `FixerRegistry.getFixer` does**, then routes by the tool's declared bucket. The
`bucket` field is the trust boundary, and the loop **reuses** it per tool rather than widening it:

| `bucket` | trust | loop behaviour |
|---|---|---|
| `rule-based` | trusted (deterministic, confidence `1`) | auto-apply, **no queue** — this *is* the Phase 1 `deterministic` producer; the loop just calls `fix()` and the fix lands. |
| `ai-assisted` | untrusted (semantic judgment) | **every** output routes through the per-tool confidence gate → approval queue → `semantic`→`human` escalation. Never auto-applied to warranted state. |
| `human-flagged` / no matching fixer | not machine-decidable | surfaced as an **honest flagged violation** ("found, not guessed") — no diff, no claim beyond the flag. |

The loop never introduces a fourth disposition and never promotes a tool across buckets. The whole
safety story reduces to: *the loop may fan out across tools, but each tool's output takes exactly
the governed path its bucket already mandates.*

## What "loop" actually means — and what it deliberately is not

Two candidate shapes. This spike **recommends (a) and defers (b)**.

### (a) Deterministic fan-out over the registry — *recommended first shape*

The "agent" is the registry, driven by code, not by the model. Per scanned violation: select the
first `canFix` tool from `buildFullRegistry`, dispatch by bucket (table above), collect results.
This is effectively `FixerRegistry.applyAll` **plus** the alt-text semantic-producer path
generalized so that *every* `ai-assisted` tool — not just alt text — emits governed `semantic`
proposals instead of silently auto-applying. There is no LLM in the driver's seat choosing tools
or order; the model is invoked only *inside* an `ai-assisted` tool to generate that tool's one
proposal. All the known risks of agentic loops (runaway, cost, tool-selection error,
prompt-injection steering) are absent because control flow is deterministic.

This shape delivers the issue's substance — "reason across the `bucket:ai-assisted` fixers, each
routed through the confidence gate + approval queue" — with the least new surface and the strongest
containment.

### (b) LLM tool-calling driver — *deferred behind (a)*

The model is handed the registry as a tool catalogue and chooses which tools to call and in what
order via tool-calling. This is the literal reading of "LLM tool-calling agent loop." It is
**deferred** because it adds risk without adding governed capability over (a):

- **Runaway / non-termination** — needs a hard bounded step budget and a no-progress stop.
- **Cost** — multiplies model calls for orchestration the registry already does deterministically.
- **Tool-selection error** — the model can pick a worse-matched tool than `canFix` ordering would.
- **Prompt injection from repo content** — source text the loop reads could try to steer tool
  choice; the deterministic path is not steerable this way.

Containment if (b) is ever built: a bounded step budget; **every** tool output still forced through
the same backend veto + queue + escalation (the model's tool choice is never trusted — only its
per-tool proposal content, and only after the server re-judges it); and the invariant that no tool,
however selected, can write warranted state. In short: (b) may only ever change *which* governed
proposals get produced, never *whether* a proposal is governed.

## Per-tool confidence signal + veto floor, generalized

Today the rubric and the deterministic veto are alt-text-specific: `altTextVeto(...)` and
`gatedConfidence(...)` live in
[`core/semantic/alt-text.ts`](../../packages/core/src/semantic/alt-text.ts) (with
`SEMANTIC_QUEUE_THRESHOLD = 0.5` and `SEMANTIC_MAX_CONFIDENCE = 0.99`). To reason across tools,
each `ai-assisted` tool must supply **its own** rubric + veto, because what makes a *heading*
proposal low-signal differs from what makes an *alt-text* proposal low-signal.

Scope a small contract — a `SemanticTool` shape — carried alongside the `Fixer` for `ai-assisted`
fixers that have a semantic producer:

- a **rubric prompt** for its `generateObject` call (returning `{ value, confidence, rationale }`);
- a **veto predicate** (`(input) => VetoResult`) encoding the deterministic "it had nothing to go
  on" signals for *that* criterion (the generalization of `empty-context` / `degenerate-output` /
  `low-signal` / `filename-only`).

Everything downstream is **shared and unchanged**: `gatedConfidence` + `SEMANTIC_MAX_CONFIDENCE`
clamp the self-report strictly below the warranty floor; the shared pure `@a11y-fixer/core/semantic`
subpath (mirroring the existing alt-text module) hosts each tool's veto so both the Action producer
and the backend gate import the *same* code and the server can re-run it. The veto stays one-way —
it can only push confidence down, never up — defending against LLM self-confidence miscalibration
uniformly across tools.

## Escalation + calibration stay per-`(criterion, model)` — no change

This is where the single-tool rails already generalize for free:

- **Escalation.** Each tool's gated proposal, if `confidence ≥ T`, becomes a queue entry; a human
  approve (or edit-then-approve) mints a `human` claim that **supersedes** the `semantic` one
  (`humanClaimDraft` / `decideProposal` in
  [`approval-service.ts`](../../packages/app/src/conformance/approval-service.ts)). `writeClaims`
  auto-resolves `supersedes` per `(subjectKey, criterion)`, so no new linkage code is needed no
  matter how many tools feed the queue.
- **Calibration.** `overrideRates(...)` and `calibrationReadiness(...)` (same file) already key on
  `(criterion, model)`, so each tool's `T` is tuned **independently** out of the box, against its
  own `T_CALIBRATION_BAR` (override rate ≤ 10%, ≥ 50 decisions, ≥ 30-day span) and the same manual,
  counsel-signed `T_LOOSEN_STEP` (`0.5 → 0.4`). The discipline the loop must preserve: **each new
  criterion clears its own bar before its own `T` loosens** — a low override rate on alt text says
  nothing about headings. There is still no auto-tuner; nothing reads readiness and writes `T`.
- **Floor `F` is untouched.** `F = 1.0`; every `semantic` proposal, from every tool, is
  categorically below warranty scope and reaches it only through the superseding `human` claim.

## Reuse, not rebuild

Everything the loop needs already exists and is reused verbatim:

- **Tool surface + selection:** `Fixer` / `FixerRegistry.getFixer` /
  [`buildFullRegistry`](../../packages/ai/src/fixers/registry.ts).
- **AI layer:** `AIProvider.proposeAltText` via `generateObject`
  ([`ai-sdk.ts`](../../packages/ai/src/provider/ai-sdk.ts)) is the template for each tool's
  structured-output call; [`sanitizeAccessibleName`](../../packages/ai/src/fixers/sanitize-name.ts)
  the output guard; `CachingProvider` / `LearningProvider` the dedup + override-signal capture.
- **Producer trust model (Action-generates / app-gates):** the Action producer
  [`generateAltTextProposals`](../../packages/ai/src/fixers/alt-text-proposal.ts) posting an
  untrusted proposal check-run that the backend re-judges in
  [`semantic-derive.ts`](../../packages/app/src/conformance/semantic-derive.ts) (`deriveSemantic`
  re-runs the pure veto server-side). The backend never gets repo-content access or an AI key.
- **Spine:** `writeClaims` ([`ledger.ts`](../../packages/app/src/conformance/ledger.ts)),
  `claim.ts` invariants, [`reconcile.ts`](../../packages/app/src/conformance/reconcile.ts) /
  [`warranty.ts`](../../packages/app/src/conformance/warranty.ts) escalation.

The **only** genuinely new surface, enumerated precisely so the non-goal boundary is unambiguous:

1. the **loop orchestrator** (deterministic bucket-dispatch over the registry), and
2. the **per-tool `SemanticTool` rubric/veto contract** that lets each `ai-assisted` fixer supply
   its gate.

Nothing else is new.

## Risks

1. **Runaway / cost (shape (b) only).** The LLM-driver variant can loop or over-call. Mitigated by
   deferring (b) and, if ever built, a bounded step budget + no-progress stop + the fact that every
   output is still backend-gated. Shape (a) has deterministic control flow and no such risk.
2. **Cross-tool interaction on the same node.** Two tools (or two proposals) can target the same
   element. Reuse the dedupe discipline already shipped for semantic proposals (PR #118): same-node
   proposals must correlate to the same claim subject so claims reconcile correctly, not fork.
3. **Reviewer-queue volume scales with tool count.** More governed tools → more proposals. `T` is
   the signal-to-noise control: below-`T` proposals are flagged, not queued, so reviewers see only
   proposals worth their time. Per-tool `T` tuning keeps a noisy new tool from flooding the queue.
4. **Scope creep into auto-apply.** The temptation to let a "high-confidence" loop proposal skip
   the human. Structurally blocked by invariant #5 (semantic never self-certifies) and `F = 1.0`;
   the loop cannot relax this.
5. **Trust-boundary erosion.** A future tool mis-declaring its `bucket` (an `ai-assisted` fixer
   tagged `rule-based`) would route a guess as a trusted auto-apply. Mitigation: the bucket is a
   reviewed property of each fixer; the loop must treat an unknown/missing bucket as `human-flagged`
   (fail safe), never as trusted.

## Non-goals (explicitly deferred)

- **The LLM tool-calling *driver* (shape (b))** — deferred behind the deterministic fan-out; it
  adds orchestration risk without adding governed capability.
- **Any `claim.ts` sign/verify, `ledger.ts`, schema, or verifier change** — the loop is
  orchestration on an unchanged spine.
- **Auto-applying any `ai-assisted` output to warranted/published state** — structurally impossible
  by invariant #5; always a proposal until a `human` claim supersedes.
- **Standing in for per-criterion single-tool proofs** — each `S` criterion still earns its own
  governed semantic producer first (ranked by liability weight); the loop reasons across tools that
  already exist, it does not create them.
- **An auto-tuner for `T`** — `T` loosening stays manual, data-gated, and counsel-signed, per tool.

## The sized first build item

When this breadth is picked up (after ≥ 2–3 `S` criteria each have a governed single-tool
producer), the smallest real step that proves the loop end-to-end:

**Generalize the alt-text producer into a deterministic bucket-dispatch loop over
`buildFullRegistry` (shape (a)) for the existing `ai-assisted` fixers, each routed through the
unchanged gate / queue / `semantic`→`human` escalation.**

Scope (files it would touch — named as scope, not code):

1. **A per-tool `SemanticTool` rubric/veto contract** in `packages/core/src/semantic/` — the
   generalization of `alt-text.ts`'s veto, one module per governed criterion, sharing
   `gatedConfidence` / `SEMANTIC_MAX_CONFIDENCE`.
2. **The loop orchestrator** in `packages/ai/src/fixers/` — generalizes
   `generateAltTextProposals` to iterate violations, select-by-`canFix` from the registry, and
   emit governed proposals for *every* `ai-assisted` match (not just 1.1.1), posted on the existing
   semantic check-run.
3. **Backend derive generalization** in `packages/app/src/conformance/semantic-derive.ts` —
   `deriveSemantic` re-runs the *per-tool* veto (selected by criterion) server-side, instead of the
   alt-text-only veto, before signing the `semantic` claims. No change to `writeClaims`,
   `approval-service.ts`, `reconcile.ts`, or `warranty.ts` — the queue, escalation, and override
   metric already key on `(criterion, model)` and absorb new tools with no new code.

Acceptance for *that* build item (not this spike): two distinct `ai-assisted` criteria flowing
through one loop invocation, each producing governed `semantic` proposals that queue, escalate to a
`human` claim on approval, and feed an independent per-criterion override rate — with no change to
the ledger spine.
