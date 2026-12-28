import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import { readAttr } from '../shared/attrs.js';
import { stripTags } from '../shared/strip-tags.js';
import { editRecordedLine } from '../shared/line-edit.js';

/** Collapses whitespace and lowercases for a case/whitespace-insensitive compare. */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Pulls the inline visible text of the first element on `line` — the text
 * between its opening tag's `>` and its matching `</tag>` on the same line.
 * Returns `''` when the element has no inline close tag (void element, or an
 * element whose content spans lines), which the caller treats as "not
 * deterministically reconcilable here".
 *
 * The opening-tag match is anchored on a literal `<` + tag name and the close
 * tag on a literal `</` + the captured name, so neither regex scans unbounded
 * input under backtracking (CodeQL `js/polynomial-redos`).
 */
function inlineVisibleText(line: string): string {
  const open = line.match(/<([a-zA-Z][\w-]*)\b[^>]*>/);
  if (!open || open.index === undefined) return '';
  const openEnd = open.index + open[0].length;
  const close = new RegExp(`</${open[1]}\\s*>`, 'i');
  const rest = line.slice(openEnd);
  const m = rest.match(close);
  if (!m || m.index === undefined) return '';
  return stripTags(rest.slice(0, m.index));
}

/**
 * Deterministic repair for WCAG 2.5.3 on a single recorded line: when the first
 * element carries an `aria-label` that does not contain its visible label text,
 * prepend the visible text into the `aria-label` (`aria-label="{visible}
 * {original}"`). This guarantees the accessible name contains the visible label
 * — so speech-input users can activate the control — while preserving any extra
 * context the author put in the original label.
 *
 * Returns `null` (caller human-flags) when there is nothing safe to do: no
 * `aria-label` on the line (an `aria-labelledby`/no-aria mismatch references text
 * elsewhere), no inline visible text, or the `aria-label` already contains the
 * visible label. The attribute rewrite is anchored on the literal `aria-label=`
 * and its value is bounded by its own opening quote, so it is ReDoS-safe.
 */
export function reconcileLabelInName(line: string): string | null {
  const original = readAttr(line, 'aria-label');
  if (original === null) return null;

  const visible = inlineVisibleText(line);
  if (visible.length === 0) return null;

  if (normalize(original).includes(normalize(visible))) return null;

  // `visible` and `original` are raw source text (already entity-encoded), so we
  // must NOT re-escape `&` — that would turn `&amp;` into `&amp;amp;`. We only
  // escape the `"` delimiter, since visible text content may contain a literal
  // quote. The rewritten attribute is emitted double-quoted.
  const next = `${visible} ${original}`.replace(/"/g, '&quot;');
  return line.replace(
    /(\baria-label\s*=\s*)(["'])[\s\S]*?\2/i,
    (_full, prefix: string) => `${prefix}"${next}"`,
  );
}

/**
 * Fixes axe `label-content-name-mismatch` (WCAG 2.5.3, Label in Name) — a
 * control whose accessible name (`aria-label`) does not contain its visible
 * label text. The deterministic repair folds the visible label into the
 * `aria-label`; cases that cannot be reconciled on the recorded line
 * (`aria-labelledby`, non-inline text) are left for a human. `label-content-name-mismatch`
 * is an axe-only rule (no `jsx-a11y/` equivalent), so it claims just that id.
 */
export class LabelInNameFixer implements Fixer {
  readonly wcagId = '2.5.3';
  readonly bucket = 'rule-based' as const;
  readonly perNode = true;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'label-content-name-mismatch';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');

    const result = await editRecordedLine(
      node,
      reconcileLabelInName,
      'Recorded line has no aria-label with inline visible text to reconcile',
    );
    if (result.status === 'flag') return this.humanFlag(violation, result.note);

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Folded the visible label into aria-label so the accessible name contains it',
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
