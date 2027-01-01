export type { AIProvider, ImageInput } from './provider/index.js';
export { AnthropicProvider } from './provider/anthropic.js';
export { AISDKProvider, DEFAULT_MODELS, SUPPORTED_PROVIDERS, isSupportedProvider } from './provider/ai-sdk.js';
export type {
  AIConfig,
  AISDKProviderName,
  AISDKProviderDeps,
  GenerateTextFn,
  ModelFactory,
} from './provider/ai-sdk.js';
export { resolveAIConfig } from './provider/config.js';
export { CachingProvider } from './provider/caching.js';
export type { CachingProviderOptions } from './provider/caching.js';
export { LearningProvider } from './provider/learning.js';
export {
  fixId,
  methodBucket,
  extractValue,
  extractAnchor,
  dedupeExamples,
  buildExamplePreamble,
  normalizeMarkup,
} from './learning/index.js';
export type {
  AiMethod,
  ExampleBucket,
  ExamplesByBucket,
  Generation,
} from './learning/index.js';

export { AltTextFixer } from './fixers/alt-text.js';
export type { ScreenshotProvider } from './fixers/alt-text.js';
export { LinkTextFixer } from './fixers/link-text.js';
export { LinkNameFixer } from './fixers/link-name.js';
export { ButtonNameFixer } from './fixers/button-name.js';
export { FormLabelFixer } from './fixers/form-label.js';
export { SelectNameFixer } from './fixers/select-name.js';
export { InputButtonNameFixer } from './fixers/input-button-name.js';
export { InputImageAltFixer } from './fixers/input-image-alt.js';
export { AreaAltFixer } from './fixers/area-alt.js';
export { ObjectAltFixer } from './fixers/object-alt.js';
export { SvgImgAltFixer } from './fixers/svg-img-alt.js';
export { AriaCommandNameFixer } from './fixers/aria-command-name.js';
export { AriaInputFieldNameFixer } from './fixers/aria-input-field-name.js';
export { AriaToggleFieldNameFixer } from './fixers/aria-toggle-field-name.js';
export { FrameTitleFixer } from './fixers/frame-title.js';
export { DocumentTitleFixer } from './fixers/document-title.js';
export { MarkdownAltTextFixer } from './fixers/markdown-alt-text.js';
export { MarkdownLinkTextFixer } from './fixers/markdown-link-text.js';

export { buildFullRegistry } from './fixers/registry.js';
export { generateAltTextProposals } from './fixers/alt-text-proposal.js';
export { generateLinkNameProposals } from './fixers/link-name-proposal.js';
export { generateLinkOnlyProposals } from './fixers/link-only-proposal.js';
export { generateSensoryInstructionProposals } from './fixers/sensory-characteristics-proposal.js';
export { generateDescriptiveTextProposals } from './fixers/descriptive-text-proposal.js';
export { generateImageTextProposals, resolveLocalImage } from './fixers/images-of-text-proposal.js';
// The Phase 3 semantic agent loop: the table-driven generalization of the three
// generators above, plus the registry of governed producer tools the Action fans out.
export { generateSemanticProposals } from './fixers/semantic-loop.js';
export type { ProducerTool, ProposalDeps, PreparedCandidate, ViolationNode, ReadImage } from './fixers/semantic-loop.js';
export { PRODUCER_TOOLS } from './fixers/producers.js';

// PDF semantic remediation (1.1.1 figure alt, 2.4.4 link purpose) — threads the
// tagged-PDF path through the same producer → veto → ledger spine as the web flow.
export {
  generatePdfAltTextProposals,
  generatePdfLinkNameProposals,
} from './pdf/proposals.js';
export type { PdfProposalOptions } from './pdf/proposals.js';
export { PdfFigureAltRemediator, PdfLinkNameRemediator } from './pdf/remediators.js';
export { buildFullPdfRegistry } from './pdf/registry.js';

export { scanMarkdown, scanSensoryInstructions, scanVagueHeadings, scanImagesOfText, scanLinkPurposeLinkOnly } from '@a11y-fixer/core';
