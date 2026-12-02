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

import { ALT_TEXT_CRITERION, altTextVeto, type AltTextProposal } from './alt-text.js';
import { LINK_PURPOSE_CRITERION, linkNameVeto, type LinkNameProposal } from './link-purpose.js';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  sensoryCharacteristicsVeto,
  type SensoryInstructionProposal,
} from './sensory-characteristics.js';
import type { VetoResult } from './shared.js';

/**
 * Any semantic proposal, discriminated by `criterion`. A single `a11y-fixer.semantic/1`
 * report may carry proposals for more than one criterion; the dispatchers below
 * route each to the right veto floor and proposed-value extractor so the Action's
 * display path and the backend gate never branch on criterion by hand.
 */
export type SemanticProposal = AltTextProposal | LinkNameProposal | SensoryInstructionProposal;

/** The criterion a proposal governs; absent (legacy alt-text reports) ⇒ 1.1.1. */
export function semanticCriterionOf(p: SemanticProposal): string {
  return p.criterion ?? ALT_TEXT_CRITERION;
}

/** Re-run the criterion's deterministic veto floor on a proposal. */
export function semanticVeto(p: SemanticProposal): VetoResult {
  const criterion = semanticCriterionOf(p);
  if (criterion === LINK_PURPOSE_CRITERION && 'linkText' in p) {
    return linkNameVeto({ linkText: p.linkText, context: p.context, href: p.href });
  }
  if (criterion === SENSORY_CHARACTERISTICS_CRITERION && 'instructionText' in p) {
    return sensoryCharacteristicsVeto({ instructionText: p.instructionText, context: p.context });
  }
  const alt = p as AltTextProposal;
  return altTextVeto({ altText: alt.altText, context: alt.context, filename: alt.filename });
}

/** The proposed accessible value (alt for 1.1.1, link text for 2.4.4, instruction for 1.3.3). */
export function semanticValue(p: SemanticProposal): string {
  if ('linkText' in p) return p.linkText;
  if ('instructionText' in p) return p.instructionText;
  return p.altText;
}
