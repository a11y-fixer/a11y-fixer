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
//
// The criterion-agnostic primitives (schema tag, confidence ceiling/threshold,
// gating math, generic degeneracy checks) live in `./shared.ts` and are shared
// with the 2.4.4 link-purpose producer; they are re-exported here so this
// module's long-standing public API is unchanged.
import {
  NO_VETO,
  stripWrappingQuotes,
  tokens,
  stemTokens,
  isDegenerate,
  type VetoResult,
} from './shared.js';

export {
  SEMANTIC_PROPOSAL_SCHEMA,
  SEMANTIC_MAX_CONFIDENCE,
  SEMANTIC_QUEUE_THRESHOLD,
  gatedConfidence,
} from './shared.js';
export type { VetoResult, VetoReason } from './shared.js';

/** The WCAG criterion this proposal governs (meaningful alt text). */
export const ALT_TEXT_CRITERION = '1.1.1';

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
  /**
   * The WCAG criterion — `1.1.1` for alt text. Optional for back-compat with
   * reports produced before the field existed; absent ⇒ treated as `1.1.1`.
   */
  criterion?: string;
  /** Repo-relative source path of the `<img>`. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The image `src`/filename, if any — for the filename-only derivation veto. */
  filename: string | null;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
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
  if (isDegenerate(input.altText, MAX_ALT_LENGTH)) return { vetoed: true, reason: 'degenerate-output' };
  if (isLowSignal(input.altText)) return { vetoed: true, reason: 'low-signal' };

  if (input.filename) {
    const stem = stemTokens(input.filename);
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
