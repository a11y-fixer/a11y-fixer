/**
 * Maps the PDF detector's own rule ids to WCAG success criteria. This is the
 * PDF-path analogue of `detector/axe-wcag-map.ts` — kept separate because PDF
 * accessibility is governed by PDF/UA (ISO 14289) clauses, not axe rules, and
 * the two paths must never share an id namespace.
 *
 * Each id below is emitted as {@link A11yViolation.id} by `detect.ts`; the
 * matching WCAG id lands on {@link A11yViolation.wcagId}. The PDF/UA clause is
 * recorded in the doc comments for traceability into the conformance ledger.
 */

/** Stable rule ids for PDF findings (the PDF equivalent of axe rule ids). */
export const PDF_RULE = {
  /** Catalog is not marked (`/MarkInfo /Marked true`) or has no StructTreeRoot. PDF/UA 7.1. */
  UNTAGGED: 'pdf-untagged',
  /** No document title, or title not shown in the window title bar. PDF/UA 7.1. */
  DOCUMENT_TITLE: 'pdf-document-title',
  /** Catalog has no `/Lang`, or an empty one. PDF/UA 7.2. */
  LANG: 'pdf-lang',
  /** A `/Figure` structure element has no `/Alt` (or `/ActualText`). PDF/UA 7.3. */
  FIGURE_ALT: 'pdf-figure-alt',
  /** A `/Link` structure element / link annotation has no accessible name. PDF/UA 7.18. */
  LINK_NAME: 'pdf-link-name',
} as const;

export type PdfRuleId = (typeof PDF_RULE)[keyof typeof PDF_RULE];

const PDF_WCAG_MAP: Record<PdfRuleId, string> = {
  [PDF_RULE.UNTAGGED]: '1.3.1',
  [PDF_RULE.DOCUMENT_TITLE]: '2.4.2',
  [PDF_RULE.LANG]: '3.1.1',
  [PDF_RULE.FIGURE_ALT]: '1.1.1',
  [PDF_RULE.LINK_NAME]: '2.4.4',
};

/** WCAG success-criterion id for a PDF rule id (falls back to the raw id). */
export function pdfToWcagId(ruleId: string): string {
  return PDF_WCAG_MAP[ruleId as PdfRuleId] ?? ruleId;
}

/** `true` when a PDF rule can only be detected, never auto-remediated. */
export const PDF_DETECT_ONLY: ReadonlySet<string> = new Set([PDF_RULE.UNTAGGED]);
