import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import { editRecordedLine } from '../shared/line-edit.js';

/**
 * Normalizes a `tabindex` value for axe `tabindex` (WCAG 2.4.3). A positive
 * value forces an element ahead of the natural DOM focus order; rewriting it to
 * `0` keeps the element focusable without hijacking the order.
 *
 * Returns `'0'` when the value is a positive integer, or `null` when it is
 * already compliant (`0`, negative, or non-numeric) and there is nothing to do.
 */
export function normalizeTabindex(value: string): string | null {
  const num = Number.parseInt(value.trim(), 10);
  if (Number.isInteger(num) && num > 0) return '0';
  return null;
}

/**
 * Rewrites a positive `tabindex`/`tabIndex` on `line` to `0`, handling both the
 * quoted HTML/JSX form (`tabindex="3"`) and the JSX expression-container form
 * with a numeric literal (`tabIndex={3}` → `tabIndex={0}`). Returns the rewritten
 * line, or `null` when there is no positive tabindex to normalize.
 *
 * A dynamic JSX value (`tabIndex={someVar}`) is intentionally left untouched —
 * eslint-plugin-jsx-a11y's `tabindex-no-positive` only fires when it can prove the
 * value is a positive literal, so a brace value we can't read is not ours to edit.
 */
export function fixTabindexOnLine(line: string): string | null {
  // Quoted form (HTML and JSX string values), case-insensitive attribute name.
  const quoted = /tabindex(\s*=\s*)(["'])([^"']*)\2/i;
  const qm = line.match(quoted);
  if (qm && normalizeTabindex(qm[3]) !== null) {
    const name = line.slice(qm.index!, qm.index! + 'tabindex'.length);
    return line.replace(quoted, `${name}$1${qm[2]}0${qm[2]}`);
  }

  // JSX expression-container form with a numeric literal: tabIndex={3}.
  const brace = /tabindex(\s*=\s*)\{\s*(-?\d+)\s*\}/i;
  const bm = line.match(brace);
  if (bm && normalizeTabindex(bm[2]) !== null) {
    // Preserve the original attribute-name casing (tabIndex in JSX).
    const name = line.slice(bm.index!, bm.index! + 'tabindex'.length);
    return line.replace(brace, `${name}$1{0}`);
  }

  return null;
}

/**
 * Fixes a positive `tabindex`/`tabIndex` (WCAG 2.4.3) by rewriting it to `0` on
 * the recorded source line. Deterministic, so it lives in the rule-based bucket
 * alongside {@link MetaViewportFixer}.
 *
 * Claims both the axe id (`tabindex`, HTML/component path) and the ESLint id
 * (`jsx-a11y/tabindex-no-positive`, static-JSX path) — the same line rewrite
 * fixes either, and `fixTabindexOnLine` handles the JSX `tabIndex={3}` form.
 */
export class TabindexFixer implements Fixer {
  readonly wcagId = '2.4.3';
  readonly bucket = 'rule-based' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'tabindex' || violation.id === 'jsx-a11y/tabindex-no-positive';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');

    const result = await editRecordedLine(
      node,
      fixTabindexOnLine,
      'No positive tabindex to normalize on the recorded line',
    );
    if (result.status === 'flag') return this.humanFlag(violation, result.note);

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Rewrote positive tabindex to 0 to restore natural focus order',
      before: node.html,
      after: result.updated.trim(),
      sourceLocation: { file: node.sourceFile!, line: node.sourceLine!, column: node.sourceColumn ?? 1 },
    };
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
