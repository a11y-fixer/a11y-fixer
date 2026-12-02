import type { A11yViolation } from '../../detector/index.js';
import type { FixResult } from '../../fixer/index.js';
import type { PdfEditSession } from './edit-session.js';

/**
 * A PDF remediator mutates a shared {@link PdfEditSession} to remove a
 * violation. It mirrors the text {@link Fixer} contract and reuses its
 * {@link FixResult} shape, but operates on a binary object model rather than
 * source lines: there is no per-call file read/write and `sourceLocation` is
 * left unset (the locator lives on `violation.nodes[].pdfRef`). A remediator
 * that cannot act returns an `applied:false` `human-flagged` result rather than
 * throwing.
 */
export interface PdfRemediator {
  readonly wcagId: string;
  canFix(violation: A11yViolation, session: PdfEditSession): boolean;
  fix(violation: A11yViolation, session: PdfEditSession): Promise<FixResult>;
}

/**
 * Ordered list of PDF remediators; the first whose `canFix` matches a violation
 * wins — the same dispatch discipline as {@link FixerRegistry}, so AI
 * remediators (registered first) can shadow a deterministic fallback for the
 * same WCAG id.
 */
export class PdfRemediatorRegistry {
  private readonly remediators: PdfRemediator[] = [];

  register(remediator: PdfRemediator): void {
    this.remediators.push(remediator);
  }

  getRemediator(
    violation: A11yViolation,
    session: PdfEditSession,
  ): PdfRemediator | undefined {
    return this.remediators.find(r => r.canFix(violation, session));
  }

  /**
   * Apply every matching remediator to the session, in violation order,
   * collecting one {@link FixResult} per violation (unmatched → human-flagged).
   * Mutates the session in place; the caller serializes afterwards.
   */
  async applyAll(
    violations: A11yViolation[],
    session: PdfEditSession,
  ): Promise<FixResult[]> {
    const results: FixResult[] = [];
    for (const violation of violations) {
      const remediator = this.getRemediator(violation, session);
      if (!remediator) {
        results.push({
          wcagId: violation.wcagId,
          bucket: 'human-flagged',
          applied: false,
          description: `No PDF remediator for WCAG ${violation.wcagId}`,
          before: violation.nodes[0]?.failureSummary ?? '',
          humanNote: `Manual fix required: ${violation.description}`,
        });
        continue;
      }
      try {
        results.push(await remediator.fix(violation, session));
      } catch (err) {
        results.push({
          wcagId: violation.wcagId,
          bucket: 'human-flagged',
          applied: false,
          description: `PDF remediator failed: ${err instanceof Error ? err.message : String(err)}`,
          before: violation.nodes[0]?.failureSummary ?? '',
        });
      }
    }
    return results;
  }
}
