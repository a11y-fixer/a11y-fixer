import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';

/**
 * Handles axe `th-has-data-cells` (WCAG 1.3.1) — a `<th>` header cell that has no
 * data cells associated with it (an empty column/row of headers, a header stranded
 * in a layout table, or a `<th>` that is really a caption/label). There is no safe
 * *deterministic* repair: giving the header real data cells means restructuring the
 * table, and choosing between "add a `scope`", "demote to `<td>`" and "this table
 * is layout, drop the `<th>`s" is an authoring decision. So — like the inverse
 * `td-headers-attr` case and `region`/`landmark-unique` — this always human-flags
 * with an actionable note rather than guessing. Claims only the axe id.
 */
export class ThHasDataCellsFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'rule-based' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'th-has-data-cells';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    return this.humanFlag(
      violation,
      'This <th> header cell has no data cells associated with it. Give it a ' +
        'scope="row"/"col" that points at real data cells, change it to <td> if it ' +
        'is not actually a header, or — if the table is used only for layout — ' +
        'remove the header cells (and consider using CSS instead). Rebuilding the ' +
        'header/data association is an authoring decision left to you.',
    );
  }

  private humanFlag(violation: A11yViolation, note: string): FixResult {
    return {
      wcagId: this.wcagId,
      bucket: 'human-flagged',
      applied: false,
      description: note,
      before: violation.nodes[0]?.html ?? '',
      humanNote: note,
    };
  }
}
