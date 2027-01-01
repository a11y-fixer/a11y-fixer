// The semantic LINK-PURPOSE (LINK ONLY) proposal (WCAG 2.4.9, Level AAA): the
// shared, PURE contract between the Action (which proposes self-describing link
// text with an AI model) and the app backend (which re-judges it and signs a
// `semantic` claim). The stricter AAA sibling of `link-purpose.ts` (2.4.4, Link
// Purpose In Context): where 2.4.4 lets surrounding context disambiguate a link,
// 2.4.9 requires the link text ALONE to convey its purpose.
//
// Because the purpose must be clear from the text alone, the veto floor drops
// 2.4.4's `empty-context` step (an empty surrounding context is not itself a
// veto here) but keeps the SAME `low-signal` content veto and `href-only`
// derivation veto — text that says nothing on its own, or merely echoes the URL
// slug, still fails. Shares the generic-word vocabulary with `link-purpose.ts`
// so the two link criteria can never drift.
//
// AAA note: the signed WARRANTY is scoped to WCAG 2.2 A/AA; a 2.4.9 claim is a
// below-floor `semantic` claim that reaches the human approval queue but is never
// warranted (`reconciledToClaimDrafts` excludes non-A/AA). See
// docs/conformance/phase-3-next-semantic-criterion.md.
//
// Trust model is identical to its twins: the model's self-reported `confidence`
// is UNTRUSTED; `linkPurposeLinkOnlyVeto` is a one-way deterministic floor that
// only lowers it.
import { semanticFloor, stemTokens, tokens, type VetoResult } from './shared.js';
// Reuse 2.4.4's generic-word vocabulary (via isLowSignal) so the two link criteria
// can never drift on what counts as "says nothing on its own".
import { isLowSignal } from './link-purpose.js';

/** The WCAG criterion this proposal governs (link purpose, link only). */
export const LINK_PURPOSE_LINK_ONLY_CRITERION = '2.4.9';

/**
 * A link's accessible name is a phrase, not a sentence — bound it tighter than
 * alt text. Matches the 2.4.4 budget (`link-purpose.ts`).
 */
const MAX_LINK_NAME_LENGTH = 100;

/** The raw structured output a model returns for one link. UNTRUSTED. */
export interface LinkOnlyProposalDraft {
  /** The model's proposed link text, self-describing WITHOUT surrounding context. */
  linkText: string;
  /** The model's self-reported confidence in [0,1]. Never trusted as-is. */
  confidence: number;
  /** One-line rationale, persisted as `agent-rationale` evidence. */
  rationale: string;
}

/** One link's full proposal, as the Action ships it to the backend to re-judge. */
export interface LinkOnlyProposal extends LinkOnlyProposalDraft {
  /** The WCAG criterion — always `2.4.9` for link purpose (link only). */
  criterion: string;
  /** Repo-relative source path of the `<a>`. */
  path: string;
  /** Stable per-node locator within the file (the component subject identity). */
  locator: string;
  /** The surrounding source context the model was given — evidence, not a veto input. */
  context: string;
  /** The link `href`, if any — for the href-only derivation veto. */
  href: string | null;
  /** The concrete source diff the Action would apply, shown in the approval queue. */
  diff?: string | null;
}

/**
 * The deterministic veto floor for link purpose (link only). Identical in shape to
 * {@link linkNameVeto} (2.4.4) EXCEPT it does not veto an empty surrounding
 * context — 2.4.9 judges the text on its own, so it cannot lean on context. The
 * remaining signals still fire:
 *   - degenerate-output: empty / overlong / a refusal / hedge / echoed markup /
 *                        a pasted URL as the visible text;
 *   - low-signal:        still-generic link text ("read more", "click here") that
 *                        conveys no purpose on its own;
 *   - href-only:         every token of the text comes from the href's last path
 *                        segment (a slug echo, not a human-meaningful purpose).
 * One-way: it never raises confidence, only vetoes.
 */
export function linkPurposeLinkOnlyVeto(input: {
  linkText: string;
  context: string;
  href: string | null;
}): VetoResult {
  return semanticFloor(input.linkText, input.context, {
    maxLength: MAX_LINK_NAME_LENGTH,
    requireContext: false,
    contentVeto: linkText => (isLowSignal(linkText) ? 'low-signal' : null),
    derivationVeto: linkText => {
      if (!input.href) return null;
      const stem = stemTokens(input.href);
      const text = tokens(linkText);
      if (stem.length > 0 && text.length > 0 && text.every(t => stem.includes(t))) {
        return 'href-only';
      }
      return null;
    },
  });
}
