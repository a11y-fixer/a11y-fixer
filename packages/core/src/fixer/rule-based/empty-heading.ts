import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';

/**
 * Removes a *strictly empty* heading element from a source line: an `<h1>`–`<h6>`
 * whose content between the open and close tags is whitespace only. Such a
 * heading names nothing and only adds an empty node to the outline, so deleting
 * it is a safe mechanical fix. The surrounding line is preserved.
 *
 * Returns `null` — so the caller human-flags instead — whenever the fix is NOT
 * purely mechanical: no empty heading on the line, or a heading that contains
 * child markup (e.g. an `<img>` or `<a>`). Those need an accessible name, not
 * deletion, which is the AI/human path's job.
 */
export function removeEmptyHeading(line: string): string | null {
  // Anchored on the `<hN ...>` open and matching `</hN>` close; inner must be
  // whitespace only. `[^<>]*` on the inner forbids any child tag, so a heading
  // wrapping an image or link never matches here and is left for a human.
  const match = line.match(/<h([1-6])\b[^>]*>\s*<\/h\1>/i);
  if (!match) return null;
  // Also reject a heading whose inner holds a self-closed/void child with no
  // text — `[^<>]*` already blocks `<`, so this is covered; the guard is the
  // whitespace-only inner enforced by `\s*` above.
  const removed = line.replace(match[0], '');
  // Collapse a now-doubled space left by removing an inline heading, but keep
  // leading indentation intact.
  return removed.replace(/([^\s])  +/g, '$1 ');
}

/**
 * Fixes axe `empty-heading` (WCAG 1.3.1) for the mechanical case only: a heading
 * element with no content at all is deleted, since an empty heading pollutes the
 * document outline without naming a section. A heading that contains child
 * markup needing an accessible name is human-flagged rather than deleted — that
 * is a content decision, not a mechanical one. Deletion is deterministic, so
 * this stays in the rule-based bucket.
 */
export class EmptyHeadingFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'rule-based' as const;
  readonly perNode = true;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'empty-heading';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');
    if (!node.sourceFile || !node.sourceLine) {
      return this.humanFlag(violation, 'No source location to remove the empty heading');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const lines = content.split('\n');
    const idx = node.sourceLine - 1;
    const original = lines[idx];
    if (original === undefined) {
      return this.humanFlag(violation, 'Recorded line is out of range');
    }

    const updated = removeEmptyHeading(original);
    if (updated === null) {
      return this.humanFlag(
        violation,
        'Heading is not strictly empty (has child markup); needs an accessible name, not deletion',
      );
    }
    lines[idx] = updated;

    try {
      await writeFile(node.sourceFile, lines.join('\n'), 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the removed heading');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Removed an empty heading that added nothing to the document outline',
      before: node.html,
      after: updated.trim(),
      sourceLocation: { file: node.sourceFile, line: node.sourceLine, column: node.sourceColumn ?? 1 },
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
