// Pure semantic-producer surface — the alt-text proposal contract + deterministic
// veto floor, with NO AI/browser dependency, published as `@a11y-fixer/core/semantic`
// so BOTH the Action's generator (@a11y-fixer/ai) and the backend gate
// (@a11y-fixer/app's semantic-derive) share one implementation. See the `/sensor`
// subpath for the same pattern. Design: docs/conformance/phase-3-agent-plan.md.
export {
  SEMANTIC_PROPOSAL_SCHEMA,
  ALT_TEXT_CRITERION,
  SEMANTIC_MAX_CONFIDENCE,
  SEMANTIC_QUEUE_THRESHOLD,
  altTextVeto,
  gatedConfidence,
} from './alt-text.js';
export type {
  AltTextProposalDraft,
  AltTextProposal,
  AltTextProposalReport,
  VetoResult,
  VetoReason,
} from './alt-text.js';
