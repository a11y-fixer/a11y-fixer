// The registry of governed semantic producer tools, in the order the Action fans
// them out. Each entry is a `ProducerTool` the semantic loop dispatches by
// criterion; the Action pairs each with its `SemanticAgent` and posts one
// `a11y-fixer-semantic` check-run per criterion. Adding a governed criterion =
// add its tool here (and a matching agent on the Action side) — no new generator,
// no new Action block. See docs/conformance/phase-3-agent-loop-plan.md.
//
// This module only AGGREGATES the tool consts (defined in the per-criterion
// `*-proposal.ts` files); it is never imported BY those files, so there is no
// import cycle through `semantic-loop.ts`.
import { altTextProducerTool } from './alt-text-proposal.js';
import { linkNameProducerTool } from './link-name-proposal.js';
import { linkOnlyProducerTool } from './link-only-proposal.js';
import { sensoryProducerTool } from './sensory-characteristics-proposal.js';
import { descriptiveTextProducerTool } from './descriptive-text-proposal.js';
import { imageTextProducerTool } from './images-of-text-proposal.js';
import { errorSuggestionProducerTool } from './error-suggestion-proposal.js';
import type { ProducerTool } from './semantic-loop.js';

/** Every governed semantic producer, in Action fan-out order (1.1.1, 2.4.4, 2.4.9, 1.3.3, 2.4.6, 1.4.5, 3.3.3). */
export const PRODUCER_TOOLS: readonly ProducerTool[] = [
  altTextProducerTool,
  linkNameProducerTool,
  linkOnlyProducerTool,
  sensoryProducerTool,
  descriptiveTextProducerTool,
  imageTextProducerTool,
  errorSuggestionProducerTool,
];
