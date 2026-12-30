// The semantic ERROR-SUGGESTION proposal (WCAG 3.3.3, Error Suggestion): the
// shared, PURE contract between the Action (which proposes corrective error-
// message text with an AI model) and the app backend (which re-judges it and
// signs a `semantic` claim). The structural twin of `descriptive-text.ts` — same
// trust model, same shared primitives, a different criterion and veto floor.
//
// 3.3.3 (Level AA) fails when an input error is detected and a correction is
// KNOWN, but the error message only IDENTIFIES the error ("Invalid", "Required",
// "Error") without SUGGESTING how to fix it. The fix is a reworded message that
// names the correction ("Enter an email like name@example.com", "Must be at least
// 8 characters"). This module hosts the deterministic SUGGESTION vocabulary, so
// the candidate detector (`scanner/error-suggestion.ts`) and the veto floor share
// ONE marker list and can never drift.
//
// Note: 3.3.1 (Error Identification — whether an error is detected and surfaced at
// all) is RUNTIME-observable ('R' in the conformance matrix) and lives on the
// sensor path, NOT here. This producer governs 3.3.3 only.
//
// Trust model is identical to its twins: the model's self-reported `confidence`
// is UNTRUSTED; `errorSuggestionVeto` is a one-way deterministic floor that only
// lowers it.
import {
  stripWrappingQuotes,
  tokens,
  semanticFloor,
  type VetoResult,
} from './shared.js';

/** The WCAG criterion this proposal governs (error suggestion). */
export const ERROR_SUGGESTION_CRITERION = '3.3.3';

/** A corrective error message is a sentence, not a paragraph — bound the budget. */
const MAX_SUGGESTION_LENGTH = 160;

/**
 * Actionable markers a genuine correction SUGGESTION is built from: guidance
 * verbs ("enter", "use", "choose"), constraint words ("must", "least", "between",
 * "minimum", "format"), and expected-shape cues ("example", "characters",
 * "digits"). Lowercase; compared via the shared {@link tokens} splitter. A message
 * carrying ANY of these — or a bare digit (e.g. "at least 8 ...") — is treated as
 * offering a suggestion. Deliberately broad to keep the detector's false-positive
 * rate low (the AI + human queue resolve the borderline rest). NOTE: "valid" is a
 * marker but "invalid" tokenizes to `invalid` (not `valid`), so a bare "Invalid"
 * message is NOT counted as suggestive.
 */
export const SUGGESTION_MARKERS: ReadonlySet<string> = new Set([
  // guidance / imperative verbs
  'enter', 'use', 'include', 'add', 'choose', 'select', 'provide', 'type',
  'try', 'check', 'make', 'ensure', 'match', 'remove', 'contain', 'pick',
  'fill', 'correct', 'retry', 'reenter', 'reset',
  // constraint / expectation words
  'must', 'should', 'least', 'most', 'between', 'minimum', 'maximum', 'min',
  'max', 'format', 'example', 'like', 'such', 'only', 'allowed', 'expected',
  'valid', 'required',
  // expected-shape cues
  'characters', 'character', 'digits', 'digit', 'letters', 'letter', 'number',
  'numbers', 'uppercase', 'lowercase', 'symbol', 'symbols', 'spaces', 'space',
]);

/**
 * Does this message IDENTIFY an error but offer no actionable correction? True
 * when no content token is a suggestion marker and no bare number appears — i.e.
 * nothing tells the user what to do to fix it. A single marker (or a digit, as in
 * "at least 8 characters") makes this false. Pure and linear (set lookups),
 * ReDoS-safe on untrusted input. Mirrors `isVague` in `descriptive-text.ts`.
 */
export function lacksSuggestion(text: string): boolean {
  const all = tokens(stripWrappingQuotes(text.trim()));
  if (all.length === 0) return false; // empty is caught by the degenerate check
  for (const t of all) {
    if (SUGGESTION_MARKERS.has(t)) return false; // an actionable cue is present
    if (/^[0-9]+$/.test(t)) return false; // a concrete expected value ("8")
  }
  return true;
}

/**
 * The deterministic veto floor for error suggestions. Returns a veto when a
 * structural signal proves the proposal cannot be trusted regardless of the
 * model's number:
 *   - empty-context:     no surrounding context to derive the correction from;
 *   - degenerate-output: empty / overlong / a refusal / hedge / echoed markup / URL;
 *   - low-signal:        the REWRITE still only identifies the error ("Invalid",
 *                        "This field is required") — it suggests no correction.
 * One-way: it never raises confidence, only vetoes. Mirrors {@link descriptiveTextVeto}.
 * (Reuses the shared `low-signal` reason — no new {@link VetoReason} is minted.)
 */
export function errorSuggestionVeto(input: {
  suggestionText: string;
  context: string;
}): VetoResult {
  return semanticFloor(input.suggestionText, input.context, {
    maxLength: MAX_SUGGESTION_LENGTH,
    contentVeto: suggestionText => (lacksSuggestion(suggestionText) ? 'low-signal' : null),
  });
}

/** The raw structured output a model returns for one error message. UNTRUSTED. */
export interface ErrorSuggestionProposalDraft {
  /** The model's proposed error message that names the correction. */
  suggestionText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One error message's full proposal, as the Action ships it to the backend. */
export interface ErrorSuggestionProposal extends ErrorSuggestionProposalDraft {
  /** The WCAG criterion — always `3.3.3`. */
  criterion: string;
  /** Repo-relative source path of the error message. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The original (suggestion-less) error message text, for the display diff. */
  original: string;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
  diff?: string | null;
}
