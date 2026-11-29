// The warranty confidence floor (Phase 4, ratified F = 1.0).
//
// A single (subject, criterion) claim is "covered" — inside the warranty scope —
// only when it crosses the floor. Per docs/conformance/phase-4-warranty-plan.md
// and warranty-language.md, that is exactly:
//   - pass + deterministic @ 1.0   (M bucket — static scanner)
//   - pass + runtime @ 1.0         (R bucket — directly observed by the sensor)
//   - human-reviewed @ 1.0         (S/H buckets — a human attested it)
// Everything else is below the floor and out of scope: all `semantic` (AI), any
// sampled/inferred claim < 1.0, `not-evaluated`, `not-applicable`, and `fail`.
//
// This is the missing primitive both the warranty state promise and the
// remediation-SLA loop need: "is this pair something we actually warrant?"
import type { ClaimMethod, ClaimState } from './claim.js';

/**
 * True when a claim's (state, method, confidence) crosses the ratified warranty
 * floor F = 1.0 — i.e. the pair is covered and we warrant it.
 */
export function crossesFloor(state: ClaimState, method: ClaimMethod, confidence: number): boolean {
  if (confidence < 1) return false;
  if (state === 'human-reviewed') return true;
  if (state === 'pass' && (method === 'deterministic' || method === 'runtime')) return true;
  return false;
}

/** Convenience overload for a claim-shaped object. */
export function claimCrossesFloor(claim: {
  state: ClaimState;
  method: ClaimMethod;
  confidence: number;
}): boolean {
  return crossesFloor(claim.state, claim.method, claim.confidence);
}
