// The semantic LINK-PURPOSE proposal (WCAG 2.4.4, Link Purpose In Context): the
// shared, PURE contract between the Action (which proposes descriptive link text
// with an AI model) and the app backend (which re-judges it and signs a
// `semantic` claim). The structural twin of `alt-text.ts` — same trust model,
// same shared primitives, a different criterion and veto floor.
//
// Why 2.4.4 next: among the deferred semantic (`S`) criteria it carries the
// highest liability weight (empty/generic link text is one of WebAIM's six
// perennial top failures and an ADA demand-letter staple), and it already has a
// live AI tool to GOVERN rather than build from scratch — the auto-applying
// `LinkTextFixer`. See docs/conformance/phase-3-next-semantic-criterion.md.
//
// Trust model is identical to alt text: the model's self-reported `confidence` is
// UNTRUSTED; `linkNameVeto` is a one-way deterministic floor that only lowers it.
import {
  NO_VETO,
  stripWrappingQuotes,
  tokens,
  stemTokens,
  isDegenerate,
  type VetoResult,
} from './shared.js';

/** The WCAG criterion this proposal governs (link purpose in context). */
export const LINK_PURPOSE_CRITERION = '2.4.4';

/**
 * A link's accessible name is a phrase, not a sentence — bound it tighter than
 * alt text. Aligned with the accessible-name budget used by `sanitizeAccessibleName`.
 */
const MAX_LINK_NAME_LENGTH = 100;

/** The raw structured output a model returns for one link. UNTRUSTED. */
export interface LinkNameProposalDraft {
  /** The model's proposed, descriptive link text. */
  linkText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One link's full proposal, as the Action ships it to the backend to re-judge. */
export interface LinkNameProposal extends LinkNameProposalDraft {
  /** The WCAG criterion — always `2.4.4` for link purpose. */
  criterion: string;
  /** Repo-relative source path of the `<a>`. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — for the server-side veto. */
  context: string;
  /** The link `href`, if any — for the href-only derivation veto. */
  href: string | null;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
  diff?: string | null;
}

/**
 * Link text so generic it conveys nothing out of context, as a token set (so
 * "click here", "read more", "learn more" are caught however spaced/cased). A
 * proposal made up SOLELY of these words is still a non-fix — it must be vetoed.
 * Broader than core's `GENERIC_LINK_PATTERNS` (which matches whole canonical
 * phrases); here we need the low-signal *word* membership test.
 */
const GENERIC_LINK_WORDS = new Set([
  'click',
  'here',
  'link',
  'read',
  'more',
  'learn',
  'details',
  'detail',
  'go',
  'continue',
  'this',
  'page',
  'see',
  'view',
  'open',
  'a',
  'an',
  'the',
  'to',
  'of',
]);

/**
 * Low-signal when the proposed link text is made up solely of generic words
 * (e.g. "click here", "read more", "learn more") — it still fails to convey the
 * link's purpose. Requires at least one real content token to pass.
 */
function isLowSignal(linkText: string): boolean {
  const words = tokens(stripWrappingQuotes(linkText.trim()));
  if (words.length === 0) return false; // empty is caught by the degenerate check
  return words.every(t => GENERIC_LINK_WORDS.has(t) || /^[0-9]+$/.test(t));
}

/**
 * The deterministic veto floor for link purpose. Returns a veto when a structural
 * signal proves the proposal cannot be trusted regardless of the model's number:
 *   - empty-context:   no surrounding context to derive the link's purpose from;
 *   - degenerate-output: empty / overlong / a refusal / hedge / echoed markup /
 *                      a pasted URL as the visible text;
 *   - low-signal:      still generic link text ("read more", "click here") — the
 *                      proposal did not actually resolve the ambiguity;
 *   - href-only:       every token of the text comes from the href's last path
 *                      segment (e.g. "pricing" for href="/pricing") — a slug echo,
 *                      not a human-meaningful purpose.
 * One-way: it never raises confidence, only vetoes. Mirrors {@link altTextVeto}.
 */
export function linkNameVeto(input: {
  linkText: string;
  context: string;
  href: string | null;
}): VetoResult {
  if (!input.context.trim()) return { vetoed: true, reason: 'empty-context' };
  if (isDegenerate(input.linkText, MAX_LINK_NAME_LENGTH)) {
    return { vetoed: true, reason: 'degenerate-output' };
  }
  if (isLowSignal(input.linkText)) return { vetoed: true, reason: 'low-signal' };

  if (input.href) {
    const stem = stemTokens(input.href);
    const text = tokens(input.linkText);
    // href-only when every text token comes from the href slug (the text carries
    // no word the URL didn't already give). A genuine purpose adds a word — the
    // href's last segment is a machine slug, not the link's meaning.
    if (stem.length > 0 && text.length > 0 && text.every(t => stem.includes(t))) {
      return { vetoed: true, reason: 'href-only' };
    }
  }

  return NO_VETO;
}
