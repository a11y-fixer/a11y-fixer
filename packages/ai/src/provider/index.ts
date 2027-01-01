import type {
  AltTextProposalDraft,
  LinkNameProposalDraft,
  LinkOnlyProposalDraft,
  SensoryInstructionProposalDraft,
  DescriptiveTextProposalDraft,
  ImageTextProposalDraft,
  ErrorSuggestionProposalDraft,
} from '@a11y-fixer/core/semantic';

/**
 * Raw image pixels for a vision call: the decoded bytes plus the MIME type the
 * model needs to interpret them. `null` when no pixels are available (a remote /
 * unreadable / inline-markup image) — the vision method then judges from context
 * text alone and should bias toward "not an image of text".
 */
export interface ImageInput {
  bytes: Buffer;
  mediaType: string;
}

export interface AIProvider {
  available(): boolean;
  describeImage(imageBuffer: Buffer, context: string): Promise<string>;
  /** Alt text from context alone, when no image pixels are available. */
  suggestAltText(context: string): Promise<string>;
  rewriteLinkText(current: string, context: string): Promise<string>;
  /** A short accessible name (for aria-label) for a control, from markup + context. */
  suggestAccessibleName(element: string, context: string): Promise<string>;
  /**
   * Structured alt-text PROPOSAL: `{ altText, confidence, rationale }` via the
   * model's structured-output path, for the Phase 3 semantic producer. Optional —
   * only the real SDK provider (and its wrappers) implement it; the string
   * generators above are unaffected. The returned `confidence` is the model's
   * UNTRUSTED self-report; the deterministic veto floor + backend gate decide the
   * authoritative value (see `@a11y-fixer/core/semantic`).
   */
  proposeAltText?(context: string): Promise<AltTextProposalDraft>;
  /**
   * Structured link-purpose PROPOSAL: `{ linkText, confidence, rationale }` via the
   * model's structured-output path, for the Phase 3 semantic producer (WCAG 2.4.4).
   * Optional — same shape and trust model as {@link proposeAltText}: the returned
   * `confidence` is UNTRUSTED; the deterministic veto floor + backend gate decide
   * the authoritative value (see `@a11y-fixer/core/semantic`).
   */
  proposeLinkName?(context: string): Promise<LinkNameProposalDraft>;
  /**
   * Structured link-purpose (LINK ONLY) PROPOSAL: `{ linkText, confidence,
   * rationale }` via the model's structured-output path, for the Phase 3 semantic
   * producer (WCAG 2.4.9, Level AAA). Optional — same shape and trust model as
   * {@link proposeLinkName}, but the proposed text must convey the link's purpose
   * from the text ALONE (no reliance on surrounding context). The returned
   * `confidence` is UNTRUSTED; the deterministic veto floor + backend gate decide
   * the authoritative value (see `@a11y-fixer/core/semantic`).
   */
  proposeLinkOnly?(context: string): Promise<LinkOnlyProposalDraft>;
  /**
   * Structured sensory-characteristics PROPOSAL: `{ instructionText, confidence,
   * rationale }` via the model's structured-output path, for the Phase 3 semantic
   * producer (WCAG 1.3.3). Optional — same shape and trust model as
   * {@link proposeAltText}: the returned `confidence` is UNTRUSTED; the
   * deterministic veto floor + backend gate decide the authoritative value (see
   * `@a11y-fixer/core/semantic`).
   */
  proposeSensoryInstruction?(context: string): Promise<SensoryInstructionProposalDraft>;
  /**
   * Structured headings-and-labels PROPOSAL: `{ descriptiveText, confidence,
   * rationale }` via the model's structured-output path, for the Phase 3 semantic
   * producer (WCAG 2.4.6). Optional — same shape and trust model as
   * {@link proposeAltText}: the returned `confidence` is UNTRUSTED; the
   * deterministic veto floor + backend gate decide the authoritative value (see
   * `@a11y-fixer/core/semantic`).
   */
  proposeDescriptiveText?(context: string): Promise<DescriptiveTextProposalDraft>;
  /**
   * Structured images-of-text PROPOSAL: `{ isTextImage, text, confidence,
   * rationale }` from the image PIXELS (a VISION call) plus surrounding context,
   * for the Phase 3 semantic producer (WCAG 1.4.5). Optional — same trust model as
   * {@link proposeAltText}, with one caveat unique to 1.4.5: the backend has no
   * pixels and cannot re-verify `isTextImage`/`text`, so the human approval queue,
   * not the veto floor, is the authority (see `@a11y-fixer/core/semantic`). `image`
   * is null when no pixels are available — the model should then judge from the
   * context markup and bias toward `isTextImage: false`.
   */
  proposeImageText?(image: ImageInput | null, context: string): Promise<ImageTextProposalDraft>;
  /**
   * Structured error-suggestion PROPOSAL: `{ suggestionText, confidence,
   * rationale }` via the model's structured-output path, for the Phase 3 semantic
   * producer (WCAG 3.3.3). Optional — same shape and trust model as
   * {@link proposeDescriptiveText}: the returned `confidence` is UNTRUSTED; the
   * deterministic veto floor + backend gate decide the authoritative value (see
   * `@a11y-fixer/core/semantic`).
   */
  proposeErrorSuggestion?(context: string): Promise<ErrorSuggestionProposalDraft>;
}
