import { PDFName, PDFString } from 'pdf-lib';
import type { A11yViolation } from '../../detector/index.js';
import type { FixResult } from '../../fixer/index.js';
import { canonicalizeLangTag } from '../../fixer/shared/lang-tag.js';
import { PDF_RULE } from '../ua-wcag-map.js';
import type { PdfRemediator } from './remediator.js';
import type { PdfEditSession } from './edit-session.js';
import { humanFlag } from './set-title.js';

/**
 * Remediates WCAG 3.1.1 for a PDF (PDF/UA 7.2) by stamping a canonical `/Lang`
 * on the catalog. The language cannot be derived deterministically from a PDF
 * without text analysis, so this only acts when the caller supplies a `--lang`
 * value (via {@link PdfEditSession.meta}); otherwise it human-flags rather than
 * guess a wrong language. The supplied value is validated/canonicalized with
 * the shared BCP-47 helper before being written.
 */
export class PdfLangRemediator implements PdfRemediator {
  readonly wcagId = '3.1.1';

  canFix(violation: A11yViolation): boolean {
    return violation.id === PDF_RULE.LANG;
  }

  async fix(violation: A11yViolation, session: PdfEditSession): Promise<FixResult> {
    const supplied = session.meta.lang;
    if (!supplied) {
      return humanFlag(
        this.wcagId,
        violation,
        'No language supplied; pass a BCP-47 tag (e.g. --lang en) to set /Lang',
      );
    }
    const canonical = canonicalizeLangTag(supplied);
    if (!canonical) {
      return humanFlag(this.wcagId, violation, `"${supplied}" is not a valid BCP-47 language tag`);
    }
    session.document.catalog.set(PDFName.of('Lang'), PDFString.of(canonical));
    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: `Set the PDF default language (/Lang) to ${canonical}.`,
      before: '(no /Lang)',
      after: canonical,
    };
  }
}
