import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import {
  parseWithLocations,
  findElement,
  childElements,
  applyEdits,
} from '../shared/html-edit.js';
import type { Edit, Element } from '../shared/html-edit.js';
import {
  FAKE_TABLE_CAPTION_RULE,
  elementText,
  hasBoldFirstRowCaption,
} from '../../scanner/fake-table-caption.js';

/** Escapes text so it is safe between `<caption>` tags. */
function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Collapses runs of whitespace to single spaces and trims (linear, ReDoS-safe). */
function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** The first `<tr>` descendant of a table (through thead/tbody/tfoot), or null. */
function firstRow(table: Element): Element | null {
  return findElement(table, el => el.tagName === 'tr');
}

/**
 * Builds the edit that deletes `el`, also swallowing the leading indentation on
 * its line when that is all whitespace. The trailing newline is deliberately
 * KEPT so the total line count is unchanged — `perNode` fan-out re-reads the file
 * for each remaining node and matches tables by recorded source line, which would
 * drift if an earlier fix deleted a line. A blank line is left where the banner
 * row was. Returns `null` without placeable source offsets.
 */
function removeElementEdit(content: string, el: Element): Edit | null {
  const loc = el.sourceCodeLocation;
  const s = loc?.startTag?.startOffset;
  const e = loc?.endTag?.endOffset ?? loc?.endOffset;
  if (s === undefined || e === undefined) return null;

  let start = s;
  const lineStart = content.lastIndexOf('\n', s - 1) + 1;
  if (content.slice(lineStart, s).trim() === '') start = lineStart;

  return { start, end: e, text: '' };
}

/**
 * Fixes a fake table caption (our `fake-table-caption` rule, WCAG 1.3.1).
 *
 * Deterministic only for the unambiguous **bold first row** pattern: a table
 * with no `<caption>` whose first row is a single full-width cell of emphasized
 * text. That text becomes a real `<caption>` (inserted right after the `<table>`
 * start tag) and the banner row is removed. Every other case the scanner
 * surfaces — adjacent bolded text, or anything we can't place by source offset —
 * is human-flagged rather than guessed at, since we won't decide which nearby
 * text is really the table's title. Claims only our rule id.
 */
export class FakeTableCaptionFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'rule-based' as const;
  // Each node is a distinct table; fix (or flag) every one, not just nodes[0].
  // Safe because `removeElementEdit` preserves line count, so the recorded source
  // line of later nodes stays valid across the fan-out's per-node re-reads.
  readonly perNode = true;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === FAKE_TABLE_CAPTION_RULE;
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node?.sourceFile || !node.sourceLine) {
      return this.humanFlag(violation, 'No source location to add a <caption>');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const doc = parseWithLocations(content);
    const table = findElement(
      doc,
      el => el.tagName === 'table' && el.sourceCodeLocation?.startTag?.startLine === node.sourceLine,
    );
    if (!table) {
      return this.humanFlag(violation, 'Could not locate the <table> on the recorded line');
    }

    const manualNote =
      'This table uses styled or adjacent text as a caption. Move that title into a ' +
      '<caption> element as the first child of the <table> so assistive tech announces it. ' +
      'Which text is the caption is an authoring decision we will not guess.';

    if (!hasBoldFirstRowCaption(table)) {
      return this.humanFlag(violation, manualNote);
    }

    const row = firstRow(table);
    const cell = row ? childElements(row).find(c => c.tagName === 'td' || c.tagName === 'th') : undefined;
    const tableStart = table.sourceCodeLocation?.startTag?.endOffset;
    if (!row || !cell || tableStart === undefined) {
      return this.humanFlag(violation, manualNote);
    }

    const captionText = collapse(elementText(cell));
    if (captionText === '') {
      return this.humanFlag(violation, manualNote);
    }

    const removeRow = removeElementEdit(content, row);
    if (!removeRow) {
      return this.humanFlag(violation, manualNote);
    }

    const edits: Edit[] = [
      { start: tableStart, end: tableStart, text: `<caption>${escapeText(captionText)}</caption>` },
      removeRow,
    ];
    const updated = applyEdits(content, edits);

    try {
      await writeFile(node.sourceFile, updated, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the <caption>');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Converted a bold banner row into a real <caption> element',
      before: node.html,
      after: `<caption>${escapeText(captionText)}</caption>`,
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
