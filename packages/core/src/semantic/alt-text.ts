// The semantic alt-text proposal: the shared, PURE contract between the Action
// (which generates an alt-text proposal with an AI model) and the app backend
// (which re-judges it and signs a `semantic` conformance claim).
//
// This module has NO AI, browser, or filesystem dependency, so it lives on the
// `@a11y-fixer/core/semantic` subpath — reachable from BOTH `@a11y-fixer/ai`
// (the Action's generator) and `@a11y-fixer/app` (the backend gate) without
// dragging in the heavy scanner barrel (same discipline as `/sensor`).
//
// Trust model (mirrors the Phase 2 runtime sensor): the model's self-reported
// `confidence` is UNTRUSTED. The deterministic VETO FLOOR below is a one-way
// gate — it can only push confidence DOWN, never up — so a confidently-wrong
// model cannot talk its way past "it had nothing to go on". Both sides run the
// same pure `altTextVeto`, and the BACKEND's verdict is the authoritative one.
// See docs/conformance/phase-3-agent-plan.md.

/** The proposal report schema the Action embeds for the backend to re-judge. */
export const SEMANTIC_PROPOSAL_SCHEMA = 'a11y-fixer.semantic/1';

/** The WCAG criterion this proposal governs (meaningful alt text). */
export const ALT_TEXT_CRITERION = '1.1.1';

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

/** Alt text may be a short sentence — longer than an aria-label, but still bounded. */
const MAX_ALT_LENGTH = 250;

/** The raw structured output a model returns for one image. UNTRUSTED. */
export interface AltTextProposalDraft {
  /** The model's proposed alt text. */
  altText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One image's full proposal, as the Action ships it to the backend to re-judge. */
export interface AltTextProposal extends AltTextProposalDraft {
  /** Repo-relative source path of the `<img>`. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The image `src`/filename, if any — for the filename-only derivation veto. */
  filename: string | null;
  /** The concrete source diff the Action would apply, shown in the approval queue (PR2). */
  diff?: string | null;
}

/** The embedded report: a schema tag + the per-image proposals. */
export interface AltTextProposalReport {
  schema: string;
  /** Producing agent + version, e.g. `alt-text-agent` / `1`. */
  agent: string | null;
  agentVersion: string | null;
  proposals: AltTextProposal[];
}

/** Which deterministic signal forced a proposal below the floor, or null. */
export type VetoReason =
  | 'empty-context'
  | 'degenerate-output'
  | 'low-signal'
  | 'filename-only';

export interface VetoResult {
  /** True when a deterministic signal forces the proposal below any threshold. */
  vetoed: boolean;
  /** Which deterministic signal fired, or null when nothing vetoed. */
  reason: VetoReason | null;
}

const NO_VETO: VetoResult = { vetoed: false, reason: null };

/**
 * Strip wrapping single/double quotes with a LINEAR scan (not a regex). A
 * quantified-quote regex like `/^["']+|["']+$/` is polynomial under backtracking
 * on an all-quotes string (js/polynomial-redos), and this runs on untrusted model
 * output — so we trim the ends by hand instead.
 */
function stripWrappingQuotes(s: string): string {
  let start = 0;
  let end = s.length;
  const isQuote = (c: string) => c === '"' || c === "'";
  while (start < end && isQuote(s[start])) start++;
  while (end > start && isQuote(s[end - 1])) end--;
  return s.slice(start, end);
}

/** Lowercase alphanumeric word tokens, for the filename-only comparison. */
function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Does the alt text look like a refusal / meta-commentary / echoed interpolation
 * rather than a usable description? Mirrors `sanitizeAccessibleName`'s rejections,
 * widened for alt text's longer length budget. Pure; no model needed.
 */
function isDegenerate(altText: string): boolean {
  const name = stripWrappingQuotes(altText.trim()).trim();
  if (!name) return true;
  if (/[\r\n]/.test(name)) return true;
  if (name.length > MAX_ALT_LENGTH) return true;
  // Echoed JSX/template interpolation would ship braces as visible alt text.
  if (/[{}]/.test(name)) return true;
  // Echoed source/markup: a model that pasted back the surrounding code rather
  // than describing the image. Literal substring checks (no quantified regex).
  const lower = name.toLowerCase();
  if (lower.includes('</') || lower.includes('src=') || lower.includes('alt=')) return true;
  // An opening tag like `<img` / `<div` (a `<` immediately followed by a letter).
  if (/<[a-z]/i.test(name)) return true;
  // A URL pasted as the description is never meaningful alt text.
  if (lower.includes('http://') || lower.includes('https://') || lower.includes('www.')) return true;
  // Refusal / hedge / meta-commentary tells that never occur in real descriptions.
  // Flat literal alternation anchored on `\b` — linear, ReDoS-safe on untrusted input.
  if (
    /\b(i need|i cannot|i can'?t|i don'?t have|unable to|i'?m sorry|sorry|unfortunately|as an ai|cannot determine|can'?t tell|not (clear|sure|enough)|insufficient|placeholder|context clues?|no visual|based on (typical|the)|for example|i would|please provide|here (are|is)|describe[sd]? (the|an?) image)\b/i.test(
      name,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Generic placeholder words that describe nothing on their own — alt text made up
 * entirely of these adds no information beyond "there is an image here". Lowercase
 * token set, compared via the shared {@link tokens} splitter.
 */
const LOW_SIGNAL_WORDS = new Set([
  'image',
  'images',
  'img',
  'photo',
  'photos',
  'picture',
  'pictures',
  'pic',
  'graphic',
  'graphics',
  'icon',
  'logo',
  'banner',
  'thumbnail',
  'screenshot',
  'figure',
  'illustration',
  'a',
  'an',
  'the',
  'of',
]);

/**
 * Low-signal when the alt text is made up solely of generic placeholder words
 * (e.g. "image", "a photo", "logo") — a non-description that carries no more than
 * the bare presence of an image. Requires at least one real content token to pass.
 */
function isLowSignal(altText: string): boolean {
  const alt = tokens(stripWrappingQuotes(altText.trim()));
  if (alt.length === 0) return false; // empty is caught by the degenerate check
  // A bare number carries no description either ("Image 1", "logo 2"), and `tokens`
  // keeps digits — so a lone numeral must not count as the real content token that
  // lets placeholder-only alt text slip the floor.
  return alt.every(t => LOW_SIGNAL_WORDS.has(t) || /^[0-9]+$/.test(t));
}

/** Strip a filename to its lowercase stem tokens (no dir, no extension). */
function filenameStemTokens(filename: string): string[] {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const stem = base.replace(/\.[a-z0-9]+$/i, '');
  return tokens(stem);
}

/**
 * The deterministic veto floor. Returns a veto when a structural signal proves
 * the proposal cannot be trusted regardless of the model's self-reported number:
 *   - empty-context:   the model was given no surrounding context to describe from;
 *   - degenerate-output: the text is empty / overlong / a refusal / hedge / echoed
 *                      JSX / echoed markup / a pasted URL;
 *   - low-signal:      the alt is only generic placeholder words (e.g. "image",
 *                      "a photo", "logo") — the presence of an image, not a description;
 *   - filename-only:   the alt adds no information beyond the image filename
 *                      (e.g. alt="hero image" for hero-image.png) — a guess, not a
 *                      description.
 * One-way: it never raises confidence, only vetoes.
 */
export function altTextVeto(input: {
  altText: string;
  context: string;
  filename: string | null;
}): VetoResult {
  if (!input.context.trim()) return { vetoed: true, reason: 'empty-context' };
  if (isDegenerate(input.altText)) return { vetoed: true, reason: 'degenerate-output' };
  if (isLowSignal(input.altText)) return { vetoed: true, reason: 'low-signal' };

  if (input.filename) {
    const stem = filenameStemTokens(input.filename);
    const alt = tokens(input.altText);
    // Filename-only when every alt token comes from the filename stem (the alt
    // carries no word the filename didn't already give) and there is a stem to
    // derive from. A genuinely descriptive alt introduces at least one new word.
    if (stem.length > 0 && alt.length > 0 && alt.every(t => stem.includes(t))) {
      return { vetoed: true, reason: 'filename-only' };
    }
  }

  return NO_VETO;
}

/** Clamp a number into [0,1], mapping NaN/non-finite to 0. */
function clamp01(n: number): number {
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
