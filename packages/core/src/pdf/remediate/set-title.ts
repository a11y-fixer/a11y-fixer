import type { A11yViolation } from '../../detector/index.js';
import type { FixResult } from '../../fixer/index.js';
import { titleFromSrc } from '../../fixer/shared/title-from-src.js';
import { PDF_RULE } from '../ua-wcag-map.js';
import type { PdfRemediator } from './remediator.js';
import type { PdfEditSession } from './edit-session.js';

/**
 * Remediates WCAG 2.4.2 for a PDF (PDF/UA 7.1). Two deterministic cases:
 *
 * - **Title present but not displayed** → turn on `/DisplayDocTitle` so viewers
 *   show the title instead of the filename. Always safe.
 * - **No title at all** → derive one from the source filename (the same
 *   intent-preserving trick the image-alt fixer uses for `src`) and set it, with
 *   `/DisplayDocTitle` on. If no filename was supplied or no words can be
 *   derived, human-flag rather than invent a title.
 */
export class PdfTitleRemediator implements PdfRemediator {
  readonly wcagId = '2.4.2';

  canFix(violation: A11yViolation): boolean {
    return violation.id === PDF_RULE.DOCUMENT_TITLE;
  }

  async fix(violation: A11yViolation, session: PdfEditSession): Promise<FixResult> {
    const doc = session.document;
    const existing = doc.getTitle();

    if (existing && existing.trim().length > 0) {
      // Title exists; the only remaining gap is that it is not displayed.
      doc.setTitle(existing, { showInWindowTitleBar: true });
      return {
        wcagId: this.wcagId,
        bucket: 'rule-based',
        applied: true,
        description: 'Set the PDF to display its existing document title (DisplayDocTitle).',
        before: 'DisplayDocTitle: false',
        after: 'DisplayDocTitle: true',
      };
    }

    const derived = session.meta.sourceName ? titleFromSrc(session.meta.sourceName) : null;
    if (!derived) {
      return humanFlag(
        this.wcagId,
        violation,
        'No document title and no filename to derive one from',
      );
    }
    doc.setTitle(derived, { showInWindowTitleBar: true });
    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Set a document title derived from the filename, and set it to display.',
      before: '(no title)',
      after: derived,
    };
  }
}

export function humanFlag(
  wcagId: string,
  violation: A11yViolation,
  note: string,
): FixResult {
  return {
    wcagId,
    bucket: 'human-flagged',
    applied: false,
    description: note,
    before: violation.nodes[0]?.failureSummary ?? '',
    humanNote: note,
  };
}
