// Criterion-agnostic primitives shared by every semantic producer (1.1.1 alt
// text, 2.4.4 link purpose, …). Kept here so `alt-text.ts` and `link-purpose.ts`
// — and both the Action generator and the backend gate that import them — share
// ONE implementation of the schema tag, the confidence ceiling/threshold, the
// gating math, and the generic text-degeneracy checks. See
// docs/conformance/phase-3-agent-plan.md and phase-3-next-semantic-criterion.md.
//
// Trust model (identical across criteria): the model's self-reported `confidence`
// is UNTRUSTED. A deterministic VETO FLOOR (per-criterion, built from the helpers
// here) is a one-way gate — it can only push confidence DOWN, never up.

/** The proposal report schema the Action embeds for the backend to re-judge. */
export const SEMANTIC_PROPOSAL_SCHEMA = 'a11y-fixer.semantic/1';

/**
 * A semantic claim is categorically below the warranty floor (F = 1.0), so it
 * must assert confidence < 1 (claim.ts invariant). This is the ceiling the gate
 * clamps a self-reported confidence to, keeping it strictly below full belief.
 */
export const SEMANTIC_MAX_CONFIDENCE = 0.99;

/**
 * The queue-admission threshold `T` — DISTINCT from the warranty floor `F`. A
 * proposal with gated confidence >= T enters the human approval queue (with its
 * diff shown); below T it is an honestly-flagged violation, never queued and
 * never auto-applied. Conservative to start; it loosens only on override-rate
 * data (never automatically). See docs/conformance/phase-3-agent-plan.md.
 */
export const SEMANTIC_QUEUE_THRESHOLD = 0.5;

/**
 * Which deterministic signal forced a proposal below the floor, or null. The
 * union spans every semantic producer; each criterion's veto uses the subset it
 * can emit (alt text: `filename-only`; link purpose: `href-only`).
 */
export type VetoReason =
  | 'empty-context'
  | 'degenerate-output'
  | 'low-signal'
  | 'filename-only'
  | 'href-only'
  | 'sensory-only'
  | 'not-text-image';

export interface VetoResult {
  /** True when a deterministic signal forces the proposal below any threshold. */
  vetoed: boolean;
  /** Which deterministic signal fired, or null when nothing vetoed. */
  reason: VetoReason | null;
}

export const NO_VETO: VetoResult = { vetoed: false, reason: null };

/**
 * Strip wrapping single/double quotes with a LINEAR scan (not a regex). A
 * quantified-quote regex like `/^["']+|["']+$/` is polynomial under backtracking
 * on an all-quotes string (js/polynomial-redos), and this runs on untrusted model
 * output — so we trim the ends by hand instead.
 */
export function stripWrappingQuotes(s: string): string {
  let start = 0;
  let end = s.length;
  const isQuote = (c: string) => c === '"' || c === "'";
  while (start < end && isQuote(s[start])) start++;
  while (end > start && isQuote(s[end - 1])) end--;
  return s.slice(start, end);
}

/** Lowercase alphanumeric word tokens, for the filename/href-only comparisons. */
export function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Does the proposed text look like a refusal / meta-commentary / echoed
 * interpolation / pasted markup rather than a usable description? Shared by every
 * criterion's veto; `maxLength` bounds the budget (alt text is a short sentence,
 * a link/accessible name is a phrase). Pure; no model needed. Every check is a
 * literal substring or `\b`-anchored alternation — linear, ReDoS-safe on
 * untrusted input.
 */
export function isDegenerate(text: string, maxLength: number): boolean {
  const name = stripWrappingQuotes(text.trim()).trim();
  if (!name) return true;
  if (/[\r\n]/.test(name)) return true;
  if (name.length > maxLength) return true;
  // Echoed JSX/template interpolation would ship braces as visible text.
  if (/[{}]/.test(name)) return true;
  // Echoed source/markup: a model that pasted back the surrounding code rather
  // than describing the subject. Literal substring checks (no quantified regex).
  const lower = name.toLowerCase();
  if (lower.includes('</') || lower.includes('src=') || lower.includes('alt=')) return true;
  // An opening tag like `<img` / `<div` (a `<` immediately followed by a letter).
  if (/<[a-z]/i.test(name)) return true;
  // A URL pasted as the description is never a meaningful description.
  if (lower.includes('http://') || lower.includes('https://') || lower.includes('www.')) return true;
  // Refusal / hedge / meta-commentary tells that never occur in real descriptions.
  if (
    /\b(i need|i cannot|i can'?t|i don'?t have|unable to|i'?m sorry|sorry|unfortunately|as an ai|cannot determine|can'?t tell|not (clear|sure|enough)|insufficient|placeholder|context clues?|no visual|based on (typical|the)|for example|i would|please provide|here (are|is)|describe[sd]? (the|an?) (image|link))\b/i.test(
      name,
    )
  ) {
    return true;
  }
  return false;
}

/** Strip a filename or URL path segment to its lowercase stem tokens (no dir, no extension). */
export function stemTokens(value: string): string[] {
  // Drop a query/hash so `/pricing?ref=x#top` compares on `pricing`.
  const noQuery = value.split(/[?#]/)[0] ?? value;
  const base = noQuery.split(/[/\\]/).filter(Boolean).pop() ?? noQuery;
  const stem = base.replace(/\.[a-z0-9]+$/i, '');
  return tokens(stem);
}

/** Clamp a number into [0,1], mapping NaN/non-finite to 0. */
export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

/**
 * The authoritative confidence after the veto floor: 0 when vetoed (below any
 * admission threshold), otherwise the self-reported value clamped into
 * [0, SEMANTIC_MAX_CONFIDENCE] so it stays strictly below the warranty floor.
 */
export function gatedConfidence(selfReported: number, veto: VetoResult): number {
  if (veto.vetoed) return 0;
  return Math.min(clamp01(selfReported), SEMANTIC_MAX_CONFIDENCE);
}

/**
 * The shared veto-floor skeleton every semantic criterion runs, in one place so
 * `altTextVeto`, `linkNameVeto`, and `sensoryCharacteristicsVeto` stay byte-for-byte
 * identical in shape and can never drift. The five steps, in order:
 *   1. empty-context     — the model had no surrounding context to work from;
 *                          SKIPPED when `requireContext` is false (2.4.9 Link
 *                          Purpose "link only" judges the text ALONE, so an empty
 *                          surrounding context is not itself a veto);
 *   2. degenerate-output — the value is empty / overlong / a refusal / hedge /
 *                          echoed JSX / echoed markup / a pasted URL ({@link isDegenerate});
 *   3. contentVeto       — the criterion's own "still says nothing" check (alt/link
 *                          low-signal, sensory still-sensory); returns its reason or null;
 *   4. derivationVeto    — the optional "only echoes the source" check (alt filename-only,
 *                          link href-only); returns its reason or null; sensory omits it;
 *   5. NO_VETO.
 * One-way: it can only lower confidence, never raise it. Each `spec` callback is
 * pure and must stay ReDoS-safe (set lookups / literal substring / `\b` anchors).
 */
export function semanticFloor(
  value: string,
  context: string,
  spec: {
    maxLength: number;
    contentVeto: (value: string) => VetoReason | null;
    derivationVeto?: (value: string) => VetoReason | null;
    /**
     * Whether a missing surrounding context is itself a veto. Defaults to true
     * (the "in context" criteria: 1.1.1, 2.4.4, …). Set false for 2.4.9 (link
     * purpose judged on the text ALONE), where empty context is not disqualifying.
     */
    requireContext?: boolean;
  },
): VetoResult {
  if (spec.requireContext !== false && !context.trim()) {
    return { vetoed: true, reason: 'empty-context' };
  }
  if (isDegenerate(value, spec.maxLength)) return { vetoed: true, reason: 'degenerate-output' };
  const content = spec.contentVeto(value);
  if (content) return { vetoed: true, reason: content };
  if (spec.derivationVeto) {
    const derived = spec.derivationVeto(value);
    if (derived) return { vetoed: true, reason: derived };
  }
  return NO_VETO;
}
