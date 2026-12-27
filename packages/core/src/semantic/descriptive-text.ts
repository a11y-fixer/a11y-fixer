// The semantic DESCRIPTIVE-TEXT proposal (WCAG 2.4.6, Headings and Labels): the
// shared, PURE contract between the Action (which proposes a descriptive heading
// or label with an AI model) and the app backend (which re-judges it and signs a
// `semantic` claim). The structural twin of `sensory-characteristics.ts` — same
// trust model, same shared primitives, a different criterion and veto floor.
//
// 2.4.6 fails when a heading or label is PRESENT but vague — it names no topic or
// purpose ("Section", "More", "Info", "Untitled"). A non-visual user scanning by
// heading, or anyone relying on the label, gets no cue to what the region/field
// is for. The fix is a reworded heading/label that states the topic or purpose.
// This module hosts the deterministic VAGUE vocabulary, so the candidate detector
// (`scanner/vague-headings.ts`) and the veto floor share ONE word list and can
// never drift.
//
// Trust model is identical to its twins: the model's self-reported `confidence`
// is UNTRUSTED; `descriptiveTextVeto` is a one-way deterministic floor that only
// lowers it.
import {
  stripWrappingQuotes,
  tokens,
  semanticFloor,
  type VetoResult,
} from './shared.js';

/** The WCAG criterion this proposal governs (headings and labels). */
export const DESCRIPTIVE_TEXT_CRITERION = '2.4.6';

/** A heading/label is a phrase, not a paragraph — bound it like a link name. */
const MAX_DESCRIPTIVE_LENGTH = 100;

/**
 * Content-free words a vague heading/label is made of: structural placeholders
 * ("section", "heading", "untitled"), generic navigation filler ("more",
 * "details", "info"), and scaffolding markers ("tbd", "todo", "placeholder").
 * Lowercase; compared via the shared {@link tokens} splitter. Deliberately the
 * perennial offenders only — a conservative list keeps the detector's false-
 * positive rate low (the AI + human queue resolve the rest). Borderline-but-often-
 * acceptable words ("overview", "introduction", "summary", "welcome") are
 * intentionally EXCLUDED so a genuinely descriptive short heading is not flagged.
 */
export const VAGUE_WORDS: ReadonlySet<string> = new Set([
  // structural placeholders
  'section', 'heading', 'title', 'untitled', 'subsection', 'block', 'part',
  // generic navigation / filler
  'more', 'info', 'information', 'details', 'detail', 'misc', 'other',
  'stuff', 'things', 'thing', 'item', 'items', 'content', 'contents', 'text',
  'page', 'data', 'field', 'fields', 'form', 'input', 'label', 'entry',
  'click', 'here', 'link', 'read',
  // scaffolding / placeholder markers
  'tbd', 'todo', 'xxx', 'placeholder', 'lorem', 'ipsum', 'na', 'none', 'empty',
]);

/** Low-signal filler that never counts toward a heading/label carrying meaning. */
const STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'is', 'and', 'or',
  'for', 'your', 'you', 'this', 'that', 'with', 'by', 'from', 'my', 'our',
]);

/** The raw structured output a model returns for one heading/label. UNTRUSTED. */
export interface DescriptiveTextProposalDraft {
  /** The model's proposed, descriptive heading/label text. */
  descriptiveText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One heading/label's full proposal, as the Action ships it to the backend. */
export interface DescriptiveTextProposal extends DescriptiveTextProposalDraft {
  /** The WCAG criterion — always `2.4.6`. */
  criterion: string;
  /** Repo-relative source path of the heading/label. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The original (vague) heading/label text, for the display diff. */
  original: string;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
  diff?: string | null;
}

/**
 * Is this heading/label text too vague to describe a topic or purpose? True when
 * every content token (after dropping stopwords and bare numbers) is itself a
 * vague word — i.e. nothing names a subject. A real content word (a proper noun,
 * a domain term) makes this false. Pure and linear (set lookups), ReDoS-safe on
 * untrusted input. Mirrors `isLowSignal` in `link-purpose.ts`.
 */
export function isVague(text: string): boolean {
  const all = tokens(stripWrappingQuotes(text.trim()));
  if (all.length === 0) return false; // empty is caught by the degenerate check
  let sawContent = false;
  for (const t of all) {
    if (VAGUE_WORDS.has(t) || STOPWORDS.has(t)) continue;
    if (/^[0-9]+$/.test(t)) continue; // "Section 2" is still vague
    sawContent = true; // a real content token — a topic the user can act on
  }
  return !sawContent;
}

/**
 * The deterministic veto floor for headings and labels. Returns a veto when a
 * structural signal proves the proposal cannot be trusted regardless of the
 * model's number:
 *   - empty-context:     no surrounding context to derive the topic/purpose from;
 *   - degenerate-output: empty / overlong / a refusal / hedge / echoed markup / URL;
 *   - low-signal:        the REWRITE is still vague ("Section", "More details") —
 *                        it did not actually state a topic or purpose.
 * One-way: it never raises confidence, only vetoes. Mirrors {@link sensoryCharacteristicsVeto}.
 */
export function descriptiveTextVeto(input: {
  descriptiveText: string;
  context: string;
}): VetoResult {
  return semanticFloor(input.descriptiveText, input.context, {
    maxLength: MAX_DESCRIPTIVE_LENGTH,
    contentVeto: descriptiveText => (isVague(descriptiveText) ? 'low-signal' : null),
  });
}
