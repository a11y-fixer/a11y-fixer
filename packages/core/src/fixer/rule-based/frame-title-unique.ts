import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import { readAttr, escapeAttr } from '../shared/attrs.js';
import { titleFromSrc } from '../shared/title-from-src.js';

/**
 * Disambiguates a frame whose `title` duplicates another frame's by appending a
 * distinguishing suffix derived from the frame's own `src` (or `name`) — e.g.
 * two `title="Advertisement"` frames become `Advertisement (banner)` /
 * `Advertisement (sidebar)`. Operates per node, so each duplicate is rewritten
 * from its own attributes and the suffixes differ when the frames differ.
 *
 * Returns `null` when nothing deterministic can be done: no `<iframe>`/`<frame>`
 * on the line, no existing non-empty `title` (that is `frame-title`'s job, not
 * this one), the title already carries the derived suffix, or no `src`/`name`
 * yields a distinct word to append.
 */
export function disambiguateFrameTitle(line: string): string | null {
  const tagMatch = line.match(/<(iframe|frame)\b([^>]*?)(\s*\/?)>/i);
  if (!tagMatch) return null;

  const [whole, name, attrs, close] = tagMatch;

  const title = readAttr(attrs, 'title');
  if (title === null || title.trim().length === 0) return null;

  const suffix =
    (readAttr(attrs, 'src') ? titleFromSrc(readAttr(attrs, 'src')!) : null) ||
    readAttr(attrs, 'name')?.trim() ||
    null;
  if (!suffix) return null;

  const disambiguated = `${title.trim()} (${suffix})`;
  // Idempotent: don't re-append a suffix a prior run already added.
  if (title.trim() === disambiguated) return null;
  if (title.trim().endsWith(`(${suffix})`)) return null;

  const fixedAttrs = attrs.replace(
    /\btitle\s*=\s*(["'])[\s\S]*?\1/i,
    `title="${escapeAttr(disambiguated)}"`,
  );
  const fixedTag = `<${name}${fixedAttrs}${close}>`;
  return line.replace(whole, fixedTag);
}

/**
 * Fixes axe `frame-title-unique` (WCAG 4.1.2) by making a duplicated frame
 * `title` unique, appending a word derived deterministically from the frame's
 * `src`/`name`. Screen-reader users pick a frame by its title, so duplicates are
 * indistinguishable. When no distinct word can be derived the fixer human-flags
 * rather than inventing one; the derivation is deterministic, so it lives in the
 * rule-based bucket.
 */
export class FrameTitleUniqueFixer implements Fixer {
  readonly wcagId = '4.1.2';
  readonly bucket = 'rule-based' as const;
  readonly perNode = true;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'frame-title-unique';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');
    if (!node.sourceFile || !node.sourceLine) {
      return this.humanFlag(violation, 'No source location to disambiguate the frame title');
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

    const updated = disambiguateFrameTitle(original);
    if (updated === null) {
      return this.humanFlag(
        violation,
        'Recorded line has no titled frame, or no src/name to derive a distinct suffix from',
      );
    }
    lines[idx] = updated;

    try {
      await writeFile(node.sourceFile, lines.join('\n'), 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the disambiguated frame title');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Made the frame title unique so assistive tech can tell frames apart',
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
