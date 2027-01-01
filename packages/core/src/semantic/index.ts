// Pure semantic-producer surface — the proposal contracts + deterministic veto
// floors for every semantic (`S`) criterion, with NO AI/browser dependency,
// published as `@a11y-fixer/core/semantic` so BOTH the Action's generators
// (@a11y-fixer/ai) and the backend gate (@a11y-fixer/app's semantic-derive) share
// one implementation. See the `/sensor` subpath for the same pattern. Design:
// docs/conformance/phase-3-agent-plan.md + phase-3-next-semantic-criterion.md.

// Shared, criterion-agnostic primitives.
export {
  SEMANTIC_PROPOSAL_SCHEMA,
  SEMANTIC_MAX_CONFIDENCE,
  SEMANTIC_QUEUE_THRESHOLD,
  gatedConfidence,
} from './shared.js';
export type { VetoResult, VetoReason } from './shared.js';

// 1.1.1 meaningful alt text.
export { ALT_TEXT_CRITERION, altTextVeto } from './alt-text.js';
export type {
  AltTextProposalDraft,
  AltTextProposal,
  AltTextProposalReport,
} from './alt-text.js';

// 2.4.4 link purpose (in context).
export { LINK_PURPOSE_CRITERION, linkNameVeto } from './link-purpose.js';
export type { LinkNameProposalDraft, LinkNameProposal } from './link-purpose.js';

// 2.4.9 link purpose (link only) — the Level AAA sibling of 2.4.4.
export {
  LINK_PURPOSE_LINK_ONLY_CRITERION,
  linkPurposeLinkOnlyVeto,
} from './link-purpose-link-only.js';
export type {
  LinkOnlyProposalDraft,
  LinkOnlyProposal,
} from './link-purpose-link-only.js';

// 1.3.3 sensory characteristics.
export {
  SENSORY_CHARACTERISTICS_CRITERION,
  sensoryCharacteristicsVeto,
  isSensoryOnly,
  SENSORY_WORDS,
  UI_NOUNS,
  INSTRUCTION_VERBS,
} from './sensory-characteristics.js';
export type {
  SensoryInstructionProposalDraft,
  SensoryInstructionProposal,
} from './sensory-characteristics.js';

// 2.4.6 headings and labels.
export {
  DESCRIPTIVE_TEXT_CRITERION,
  descriptiveTextVeto,
  isVague,
  VAGUE_WORDS,
} from './descriptive-text.js';
export type {
  DescriptiveTextProposalDraft,
  DescriptiveTextProposal,
} from './descriptive-text.js';

// 1.4.5 images of text (the first multimodal / vision producer).
export {
  IMAGES_OF_TEXT_CRITERION,
  MAX_IMAGE_TEXT_LENGTH,
  imageTextVeto,
  TEXT_IMAGE_WORDS,
} from './images-of-text.js';
export type {
  ImageTextProposalDraft,
  ImageTextProposal,
} from './images-of-text.js';

// 3.3.3 error suggestion.
export {
  ERROR_SUGGESTION_CRITERION,
  errorSuggestionVeto,
  lacksSuggestion,
  SUGGESTION_MARKERS,
} from './error-suggestion.js';
export type {
  ErrorSuggestionProposalDraft,
  ErrorSuggestionProposal,
} from './error-suggestion.js';

import { ALT_TEXT_CRITERION, altTextVeto, type AltTextProposal } from './alt-text.js';
import { LINK_PURPOSE_CRITERION, linkNameVeto, type LinkNameProposal } from './link-purpose.js';
import {
  LINK_PURPOSE_LINK_ONLY_CRITERION,
  linkPurposeLinkOnlyVeto,
  type LinkOnlyProposal,
} from './link-purpose-link-only.js';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  sensoryCharacteristicsVeto,
  type SensoryInstructionProposal,
} from './sensory-characteristics.js';
import {
  DESCRIPTIVE_TEXT_CRITERION,
  descriptiveTextVeto,
  type DescriptiveTextProposal,
} from './descriptive-text.js';
import {
  IMAGES_OF_TEXT_CRITERION,
  imageTextVeto,
  type ImageTextProposal,
} from './images-of-text.js';
import {
  ERROR_SUGGESTION_CRITERION,
  errorSuggestionVeto,
  type ErrorSuggestionProposal,
} from './error-suggestion.js';
import type { VetoResult } from './shared.js';

/**
 * Any semantic proposal, discriminated by `criterion`. A single `a11y-fixer.semantic/1`
 * report may carry proposals for more than one criterion; the dispatchers below
 * route each to the right veto floor and proposed-value extractor so the Action's
 * display path and the backend gate never branch on criterion by hand.
 */
export type SemanticProposal =
  | AltTextProposal
  | LinkNameProposal
  | LinkOnlyProposal
  | SensoryInstructionProposal
  | DescriptiveTextProposal
  | ImageTextProposal
  | ErrorSuggestionProposal;

/**
 * One governed semantic criterion's pure backend contract: how to recognise a
 * proposal as this criterion's, extract its proposed value, and re-run its
 * deterministic veto floor. This is the single source of per-criterion truth the
 * Action's display path and the backend gate dispatch through, so neither ever
 * branches on criterion by hand. Adding a criterion = add one entry to
 * {@link SEMANTIC_TOOLS} (plus its `*.ts` producer); the dispatchers below need
 * no change.
 */
export interface SemanticTool {
  /** The WCAG criterion id this tool governs (e.g. `1.1.1`). */
  criterion: string;
  /**
   * Does this proposal belong to this tool? Keyed on criterion AND the shape
   * guard the legacy hand-written dispatch used, so a malformed proposal falls
   * through to the alt-text default exactly as before.
   */
  matches: (p: SemanticProposal, criterion: string) => boolean;
  /** The proposed accessible value (alt / link text / instruction). */
  valueOf: (p: SemanticProposal) => string;
  /** Re-run this criterion's deterministic veto floor on the proposal. */
  veto: (p: SemanticProposal) => VetoResult;
}

/** 1.1.1 — also the back-compat default for legacy proposals with no `criterion`. */
const ALT_TEXT_TOOL: SemanticTool = {
  criterion: ALT_TEXT_CRITERION,
  matches: () => true,
  valueOf: p => (p as AltTextProposal).altText,
  veto: p => {
    const alt = p as AltTextProposal;
    return altTextVeto({ altText: alt.altText, context: alt.context, filename: alt.filename });
  },
};

const LINK_PURPOSE_TOOL: SemanticTool = {
  criterion: LINK_PURPOSE_CRITERION,
  matches: (p, criterion) => criterion === LINK_PURPOSE_CRITERION && 'linkText' in p,
  valueOf: p => (p as LinkNameProposal).linkText,
  veto: p => {
    const link = p as LinkNameProposal;
    return linkNameVeto({ linkText: link.linkText, context: link.context, href: link.href });
  },
};

const LINK_PURPOSE_LINK_ONLY_TOOL: SemanticTool = {
  criterion: LINK_PURPOSE_LINK_ONLY_CRITERION,
  matches: (p, criterion) => criterion === LINK_PURPOSE_LINK_ONLY_CRITERION && 'linkText' in p,
  valueOf: p => (p as LinkOnlyProposal).linkText,
  veto: p => {
    const link = p as LinkOnlyProposal;
    return linkPurposeLinkOnlyVeto({ linkText: link.linkText, context: link.context, href: link.href });
  },
};

const SENSORY_TOOL: SemanticTool = {
  criterion: SENSORY_CHARACTERISTICS_CRITERION,
  matches: (p, criterion) => criterion === SENSORY_CHARACTERISTICS_CRITERION && 'instructionText' in p,
  valueOf: p => (p as SensoryInstructionProposal).instructionText,
  veto: p => {
    const s = p as SensoryInstructionProposal;
    return sensoryCharacteristicsVeto({ instructionText: s.instructionText, context: s.context });
  },
};

const DESCRIPTIVE_TEXT_TOOL: SemanticTool = {
  criterion: DESCRIPTIVE_TEXT_CRITERION,
  matches: (p, criterion) => criterion === DESCRIPTIVE_TEXT_CRITERION && 'descriptiveText' in p,
  valueOf: p => (p as DescriptiveTextProposal).descriptiveText,
  veto: p => {
    const d = p as DescriptiveTextProposal;
    return descriptiveTextVeto({ descriptiveText: d.descriptiveText, context: d.context });
  },
};

const IMAGE_TEXT_TOOL: SemanticTool = {
  criterion: IMAGES_OF_TEXT_CRITERION,
  matches: (p, criterion) => criterion === IMAGES_OF_TEXT_CRITERION && 'isTextImage' in p,
  valueOf: p => (p as ImageTextProposal).text,
  veto: p => {
    const img = p as ImageTextProposal;
    return imageTextVeto({ isTextImage: img.isTextImage, text: img.text, context: img.context });
  },
};

const ERROR_SUGGESTION_TOOL: SemanticTool = {
  criterion: ERROR_SUGGESTION_CRITERION,
  matches: (p, criterion) => criterion === ERROR_SUGGESTION_CRITERION && 'suggestionText' in p,
  valueOf: p => (p as ErrorSuggestionProposal).suggestionText,
  veto: p => {
    const e = p as ErrorSuggestionProposal;
    return errorSuggestionVeto({ suggestionText: e.suggestionText, context: e.context });
  },
};

/**
 * Every governed semantic criterion, most-specific first so the alt-text default
 * (its `matches` always passes) is only reached when no shape-specific tool claims
 * the proposal — reproducing the legacy `if (…) … else altText` dispatch.
 */
export const SEMANTIC_TOOLS: readonly SemanticTool[] = [
  LINK_PURPOSE_TOOL,
  LINK_PURPOSE_LINK_ONLY_TOOL,
  SENSORY_TOOL,
  DESCRIPTIVE_TEXT_TOOL,
  IMAGE_TEXT_TOOL,
  ERROR_SUGGESTION_TOOL,
  ALT_TEXT_TOOL,
];

/** The tool that governs a proposal — the first whose `matches` passes (alt-text catches all). */
function toolFor(p: SemanticProposal): SemanticTool {
  const criterion = semanticCriterionOf(p);
  return SEMANTIC_TOOLS.find(t => t.matches(p, criterion)) ?? ALT_TEXT_TOOL;
}

/** The criterion a proposal governs; absent (legacy alt-text reports) ⇒ 1.1.1. */
export function semanticCriterionOf(p: SemanticProposal): string {
  return p.criterion ?? ALT_TEXT_CRITERION;
}

/** Re-run the criterion's deterministic veto floor on a proposal. */
export function semanticVeto(p: SemanticProposal): VetoResult {
  return toolFor(p).veto(p);
}

/** The proposed accessible value (alt for 1.1.1, link text for 2.4.4, instruction for 1.3.3). */
export function semanticValue(p: SemanticProposal): string {
  return toolFor(p).valueOf(p);
}
