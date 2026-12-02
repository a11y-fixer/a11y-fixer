// The semantic SENSORY-CHARACTERISTICS proposal (WCAG 1.3.3, Sensory
// Characteristics): the shared, PURE contract between the Action (which proposes
// a reworded instruction with an AI model) and the app backend (which re-judges
// it and signs a `semantic` claim). The structural twin of `link-purpose.ts` and
// `alt-text.ts` — same trust model, same shared primitives, a different criterion
// and veto floor.
//
// 1.3.3 fails when an instruction identifies its target SOLELY by a sensory
// characteristic — shape, color, size, visual position, or sound ("click the
// round button on the right", "see the green box below") — giving a non-visual
// user no name to act on. The fix is a reworded instruction that adds a
// programmatic identifier (the control's label/name) alongside or instead of the
// sensory cue. This module also hosts the deterministic sensory VOCABULARY, so the
// candidate detector (`scanner/sensory-instructions.ts`) and the veto floor share
// ONE word list and can never drift.
//
// Trust model is identical to its twins: the model's self-reported `confidence`
// is UNTRUSTED; `sensoryCharacteristicsVeto` is a one-way deterministic floor that
// only lowers it.
import {
  NO_VETO,
  stripWrappingQuotes,
  tokens,
  isDegenerate,
  type VetoResult,
} from './shared.js';

/** The WCAG criterion this proposal governs (sensory characteristics). */
export const SENSORY_CHARACTERISTICS_CRITERION = '1.3.3';

/** An instruction is a sentence, not a paragraph — bound it like alt text. */
const MAX_INSTRUCTION_LENGTH = 250;

/**
 * Sensory characteristic words: shape, color, size, visual position, and sound.
 * Lowercase; compared via the shared {@link tokens} splitter. Deliberately the
 * perennial offenders only — a conservative list keeps the detector's false-
 * positive rate low (the AI + human queue resolve the rest).
 */
export const SENSORY_WORDS: ReadonlySet<string> = new Set([
  // shape
  'round', 'circular', 'square', 'rectangular', 'triangular', 'oval',
  // color
  'red', 'green', 'blue', 'yellow', 'orange', 'purple', 'pink',
  'black', 'white', 'gray', 'grey',
  // size
  'big', 'bigger', 'large', 'larger', 'small', 'smaller', 'tiny', 'huge',
  // visual position
  'left', 'right', 'top', 'bottom', 'above', 'below', 'upper', 'lower',
  'leftmost', 'rightmost', 'topmost',
  // sound
  'beep', 'chime', 'tone', 'sound',
]);

/**
 * Generic UI nouns an instruction points at. A target named ONLY by a sensory
 * word plus one of these ("the green button") still carries no programmatic
 * identifier; a real name (a quoted label, a proper noun) is a non-sensory token
 * that lives outside this set and lets the proposal pass.
 */
export const UI_NOUNS: ReadonlySet<string> = new Set([
  'button', 'link', 'icon', 'box', 'menu', 'tab', 'field', 'area',
  'section', 'panel', 'column', 'corner', 'side', 'arrow', 'image',
  'checkbox', 'dropdown', 'control', 'element', 'option', 'item',
]);

/** Imperative verbs that mark a sentence as an instruction to the user. */
export const INSTRUCTION_VERBS: ReadonlySet<string> = new Set([
  'click', 'select', 'choose', 'press', 'tap', 'use', 'see', 'find',
  'locate', 'go', 'pick', 'hit', 'follow', 'look',
]);

/** Low-signal filler that never counts as the target's real identifier. */
const STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'and', 'or',
  'then', 'please', 'you', 'your', 'it', 'this', 'that', 'with', 'by',
  'from', 'next', 'near', 'beside', 'first', 'last', 'one',
]);

/** The raw structured output a model returns for one instruction. UNTRUSTED. */
export interface SensoryInstructionProposalDraft {
  /** The model's proposed, de-sensory-fied instruction text. */
  instructionText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One instruction's full proposal, as the Action ships it to the backend. */
export interface SensoryInstructionProposal extends SensoryInstructionProposalDraft {
  /** The WCAG criterion — always `1.3.3`. */
  criterion: string;
  /** Repo-relative source path of the instruction. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The original instruction text, for the "still sensory" veto. */
  original: string;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
  diff?: string | null;
}

/**
 * Does this text identify its target SOLELY by sensory characteristics? True when
 * it contains at least one sensory word AND every content token (after dropping
 * stopwords, instruction verbs, and bare numbers) is itself a sensory word or a
 * generic UI noun — i.e. no real, programmatic identifier is present. A quoted
 * label or a proper noun contributes a non-sensory content token and makes this
 * false. Pure and linear (set lookups), ReDoS-safe on untrusted input.
 */
export function isSensoryOnly(text: string): boolean {
  const all = tokens(stripWrappingQuotes(text.trim()));
  if (all.length === 0) return false;
  let sawSensory = false;
  let sawConcreteId = false;
  for (const t of all) {
    if (SENSORY_WORDS.has(t)) {
      sawSensory = true;
      continue;
    }
    if (STOPWORDS.has(t) || INSTRUCTION_VERBS.has(t) || UI_NOUNS.has(t)) continue;
    if (/^[0-9]+$/.test(t)) continue; // a bare number is not a programmatic name
    sawConcreteId = true; // a real content token — a name the user can act on
  }
  return sawSensory && !sawConcreteId;
}

/**
 * The deterministic veto floor for sensory characteristics. Returns a veto when a
 * structural signal proves the proposal cannot be trusted regardless of the
 * model's number:
 *   - empty-context:     no surrounding context to rewrite the instruction from;
 *   - degenerate-output: empty / overlong / a refusal / hedge / echoed markup / URL;
 *   - sensory-only:      the REWRITE still identifies the target only by a sensory
 *                        characteristic — it did not add a programmatic identifier,
 *                        so it does not actually resolve the 1.3.3 failure.
 * One-way: it never raises confidence, only vetoes. Mirrors {@link altTextVeto}.
 */
export function sensoryCharacteristicsVeto(input: {
  instructionText: string;
  context: string;
}): VetoResult {
  if (!input.context.trim()) return { vetoed: true, reason: 'empty-context' };
  if (isDegenerate(input.instructionText, MAX_INSTRUCTION_LENGTH)) {
    return { vetoed: true, reason: 'degenerate-output' };
  }
  if (isSensoryOnly(input.instructionText)) return { vetoed: true, reason: 'sensory-only' };
  return NO_VETO;
}
