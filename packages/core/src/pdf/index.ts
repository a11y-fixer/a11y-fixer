// PDF accessibility: PDF/UA-oriented detection + deterministic mechanical
// remediation over the binary object model (pdf-lib). A parallel engine to the
// text fixers — no DOM, no axe — reusing the shared A11yViolation/FixResult
// shapes and the conformance ledger. AI remediators (figure alt, link purpose)
// live in @a11y-fixer/ai and compose PdfEditSession here.

export { detectPdf } from './detect.js';
export { scanPdf, remediatePdf } from './scan-pdf.js';
export type { RemediatePdfOptions, RemediatePdfResult } from './scan-pdf.js';

export { PDF_RULE, pdfToWcagId, PDF_DETECT_ONLY } from './ua-wcag-map.js';
export type { PdfRuleId } from './ua-wcag-map.js';

export {
  walkStructTree,
  hasTextAlternative,
  stringValue,
  findStructElementByPath,
  setStructAlt,
  resolveLinkHref,
} from './struct-tree.js';
export type { StructElement } from './struct-tree.js';

export { PdfEditSession } from './remediate/edit-session.js';
export type { PdfEditMeta } from './remediate/edit-session.js';
export { PdfRemediatorRegistry } from './remediate/remediator.js';
export type { PdfRemediator } from './remediate/remediator.js';
export {
  registerCorePdfRemediators,
  buildCorePdfRegistry,
} from './remediate/defaults.js';
export { PdfTitleRemediator } from './remediate/set-title.js';
export { PdfLangRemediator } from './remediate/set-lang.js';
