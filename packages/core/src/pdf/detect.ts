import { PDFDocument, PDFName, PDFDict, PDFBool } from 'pdf-lib';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import { PDF_RULE, pdfToWcagId } from './ua-wcag-map.js';
import { walkStructTree, hasTextAlternative, stringValue } from './struct-tree.js';

/** Help URLs for each PDF criterion (WCAG + PDF/UA technique references). */
const HELP: Record<string, string> = {
  [PDF_RULE.UNTAGGED]: 'https://www.w3.org/WAI/WCAG21/Techniques/pdf/PDF9',
  [PDF_RULE.DOCUMENT_TITLE]: 'https://www.w3.org/WAI/WCAG21/Techniques/pdf/PDF18',
  [PDF_RULE.LANG]: 'https://www.w3.org/WAI/WCAG21/Techniques/pdf/PDF16',
  [PDF_RULE.FIGURE_ALT]: 'https://www.w3.org/WAI/WCAG21/Techniques/pdf/PDF1',
  [PDF_RULE.LINK_NAME]: 'https://www.w3.org/WAI/WCAG21/Techniques/pdf/PDF11',
};

function violation(
  ruleId: string,
  impact: A11yViolation['impact'],
  description: string,
  nodes: A11yNode[],
): A11yViolation {
  return {
    id: ruleId,
    wcagId: pdfToWcagId(ruleId),
    impact,
    description,
    helpUrl: HELP[ruleId] ?? '',
    nodes,
  };
}

function docNode(summary: string): A11yNode {
  return { html: '', target: ['document'], failureSummary: summary, pdfRef: {} };
}

/** `true` when the catalog declares the document as tagged (MarkInfo/Marked). */
function isMarked(doc: PDFDocument): boolean {
  const markInfo = doc.catalog.lookup(PDFName.of('MarkInfo'));
  if (!(markInfo instanceof PDFDict)) return false;
  const marked = markInfo.lookup(PDFName.of('Marked'));
  return marked instanceof PDFBool && marked.asBoolean();
}

/** `true` when a usable `/Lang` is present on the catalog. */
function hasLang(doc: PDFDocument): boolean {
  return (stringValue(doc.catalog, 'Lang')?.trim().length ?? 0) > 0;
}

/** `true` when the viewer is told to show the title (not the filename). */
function displaysDocTitle(doc: PDFDocument): boolean {
  const vp = doc.catalog.lookup(PDFName.of('ViewerPreferences'));
  if (!(vp instanceof PDFDict)) return false;
  const v = vp.lookup(PDFName.of('DisplayDocTitle'));
  return v instanceof PDFBool && v.asBoolean();
}

/**
 * Detects accessibility gaps in a PDF and returns them in the shared
 * {@link A11yViolation} shape, so the CLI/report path treats PDF findings like
 * any other. This is PDF/UA-oriented structural analysis via pdf-lib — there is
 * no DOM and no axe here. It covers the metadata and figure/link tiers that can
 * be reasoned about from the object model; deeper semantics (reading order,
 * table structure) are out of scope and intentionally not claimed.
 */
export async function detectPdf(bytes: Uint8Array): Promise<A11yViolation[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const violations: A11yViolation[] = [];

  const tagged = isMarked(doc);
  if (!tagged) {
    violations.push(
      violation(
        PDF_RULE.UNTAGGED,
        'critical',
        'PDF is not tagged: it has no structure tree, so assistive technology cannot determine reading order or element roles. Tagging requires a human or a dedicated tagging tool.',
        [docNode('Catalog has no /MarkInfo /Marked true or no /StructTreeRoot')],
      ),
    );
  }

  const title = doc.getTitle();
  if (!title || title.trim().length === 0) {
    violations.push(
      violation(PDF_RULE.DOCUMENT_TITLE, 'serious', 'PDF has no document title.', [
        docNode('Info dictionary has no /Title'),
      ]),
    );
  } else if (!displaysDocTitle(doc)) {
    violations.push(
      violation(
        PDF_RULE.DOCUMENT_TITLE,
        'moderate',
        'PDF has a title but is not set to display it (ViewerPreferences /DisplayDocTitle is not true), so viewers show the filename instead.',
        [docNode('/ViewerPreferences /DisplayDocTitle is not true')],
      ),
    );
  }

  if (!hasLang(doc)) {
    violations.push(
      violation(PDF_RULE.LANG, 'serious', 'PDF has no default language set (/Lang).', [
        docNode('Catalog has no /Lang'),
      ]),
    );
  }

  // Figure/link findings need a structure tree. An untagged PDF already has the
  // 1.3.1 finding above; walking its (absent) tree would yield nothing.
  const elements = tagged ? walkStructTree(doc) : null;
  if (elements) {
    const figureNodes: A11yNode[] = [];
    const linkNodes: A11yNode[] = [];
    for (const el of elements) {
      if (el.type === 'Figure' && !hasTextAlternative(el)) {
        figureNodes.push({
          html: '',
          target: [el.path],
          failureSummary: 'Figure structure element has no /Alt text',
          pdfRef: { structPath: el.path },
        });
      } else if (el.type === 'Link' && !hasTextAlternative(el)) {
        linkNodes.push({
          html: '',
          target: [el.path],
          failureSummary: 'Link structure element has no accessible name (/Alt)',
          pdfRef: { structPath: el.path },
        });
      }
    }
    if (figureNodes.length > 0) {
      violations.push(
        violation(
          PDF_RULE.FIGURE_ALT,
          'serious',
          'One or more figures have no alternative text.',
          figureNodes,
        ),
      );
    }
    if (linkNodes.length > 0) {
      violations.push(
        violation(
          PDF_RULE.LINK_NAME,
          'serious',
          'One or more links have no accessible name.',
          linkNodes,
        ),
      );
    }
  }

  return violations;
}
