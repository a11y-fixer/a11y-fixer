export interface A11yViolation {
  id: string;
  wcagId: string;
  impact: 'critical' | 'serious' | 'moderate' | 'minor';
  description: string;
  helpUrl: string;
  nodes: A11yNode[];
}

/**
 * Locator for a violation found in a binary PDF, where there is no text
 * source file/line to point at. Set on {@link A11yNode.pdfRef} by the PDF
 * detector (`src/pdf/`) instead of `sourceFile`/`sourceLine`/`sourceColumn`.
 */
export interface PdfRef {
  /** Zero-based page index, when the issue is page-scoped. */
  page?: number;
  /** PDF indirect object reference, e.g. `"12 0 R"`, when known. */
  objRef?: string;
  /** Structure-tree path to the element, e.g. `"/Figure[2]"`. */
  structPath?: string;
}

export interface A11yNode {
  html: string;
  target: string[];
  failureSummary: string;
  sourceFile?: string;
  sourceLine?: number;
  sourceColumn?: number;
  /** Set for PDF violations in place of the text source location. */
  pdfRef?: PdfRef;
}

export interface DetectorOptions {
  url?: string;
  html?: string;
  rules?: string[];
}

export interface Detector {
  scan(options: DetectorOptions): Promise<A11yViolation[]>;
}
