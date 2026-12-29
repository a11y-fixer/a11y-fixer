// A conservative DETECTOR for WCAG 1.3.1 (Info and Relationships): it surfaces
// data tables that fake a caption instead of using a real <caption> element — a
// "bold first row" spanning banner, or a wholly-emphasized paragraph sitting
// right above the table. axe-core only checks this via its EXPERIMENTAL
// `table-fake-caption` rule, which the default scan deliberately does NOT run
// (see detector/axe-wcag-map.ts), so we coin our OWN rule id here rather than
// map that experimental axe id — keeping the axe honesty guard intact.
//
// Like the vague-headings / sensory scanners this is a low-false-positive
// CANDIDATE detector, not a verdict: it emits standard `A11yViolation`s
// (wcagId `1.3.1`) pointing at the <table>. The paired FakeTableCaptionFixer is
// the arbiter — it deterministically converts the unambiguous bold-first-row
// case to a real <caption> and human-flags everything else. Opt-in (HTML only).
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import {
  parseWithLocations,
  childElements,
  isElement,
} from '../fixer/shared/html-edit.js';
import type { Element, ParentNode, ChildNode } from '../fixer/shared/html-edit.js';

/** HTML files whose markup can carry a table. */
const TABLE_FILE_RE = /\.html?$/i;

/** The rule id this detector stamps on its violations (ours, not axe's). */
export const FAKE_TABLE_CAPTION_RULE = 'fake-table-caption';

/** Inline tags that mark a run of text as emphasized (a fake caption's styling). */
const EMPHASIS = new Set(['strong', 'b', 'em', 'i']);

/** An element's visible text, concatenating descendant text nodes. */
export function elementText(el: ParentNode): string {
  let out = '';
  const children = (el as { childNodes?: ChildNode[] }).childNodes ?? [];
  for (const child of children) {
    if (isElement(child)) {
      out += elementText(child);
    } else if ('value' in child && typeof (child as { value?: unknown }).value === 'string') {
      out += (child as { value: string }).value;
    }
  }
  return out;
}

/** Whether `el` has element children and every one of them is an emphasis tag. */
function whollyEmphasized(el: Element): boolean {
  const kids = childElements(el);
  return kids.length > 0 && kids.every(k => EMPHASIS.has(k.tagName));
}

/** Reads a cell's numeric `colspan` (defaulting to 1 when absent/invalid). */
function colspanOf(cell: Element): number {
  const attr = cell.attrs.find(a => a.name === 'colspan');
  const n = attr ? Number.parseInt(attr.value, 10) : 1;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** All `<tr>` descendants of a table, in document order (through thead/tbody/tfoot). */
function tableRows(table: Element): Element[] {
  const rows: Element[] = [];
  const walk = (parent: ParentNode): void => {
    for (const el of childElements(parent)) {
      if (el.tagName === 'tr') rows.push(el);
      else walk(el);
    }
  };
  walk(table);
  return rows;
}

/** The `<td>`/`<th>` cells of a row. */
function rowCells(tr: Element): Element[] {
  return childElements(tr).filter(c => c.tagName === 'td' || c.tagName === 'th');
}

/** Whether the table already has a real `<caption>` child (then it's not faking one). */
function hasRealCaption(table: Element): boolean {
  return childElements(table).some(c => c.tagName === 'caption');
}

/**
 * Whether the table's first row is a single full-width cell holding only
 * emphasized text — the classic "bold banner row" used in place of a caption.
 * Full-width means an explicit `colspan >= 2` or a later row with more cells, so
 * a one-column table's first bold cell is not mistaken for a caption.
 */
export function hasBoldFirstRowCaption(table: Element): boolean {
  const rows = tableRows(table);
  if (rows.length === 0) return false;
  const cells = rowCells(rows[0]);
  if (cells.length !== 1) return false;
  const cell = cells[0];
  if (!whollyEmphasized(cell)) return false;
  if (elementText(cell).trim() === '') return false;
  const maxCells = Math.max(...rows.map(r => rowCells(r).length));
  const fullWidth = colspanOf(cell) >= 2 || (rows.length >= 2 && maxCells >= 2);
  return fullWidth;
}

/**
 * Whether `prev` is a wholly-emphasized `<p>` acting as an adjacent fake caption
 * (a bolded title line sitting right above the table).
 */
export function isAdjacentFakeCaption(prev: Element | null): boolean {
  if (!prev || prev.tagName !== 'p') return false;
  return whollyEmphasized(prev) && elementText(prev).trim() !== '';
}

/** A caption-less table paired with the element immediately preceding it. */
interface TableHit {
  table: Element;
  prevSibling: Element | null;
}

/** Collect every table in the tree with its immediately-preceding element sibling. */
function collectTables(parent: ParentNode): TableHit[] {
  const hits: TableHit[] = [];
  const kids = childElements(parent);
  for (let i = 0; i < kids.length; i++) {
    const el = kids[i];
    if (el.tagName === 'table') {
      hits.push({ table: el, prevSibling: i > 0 ? kids[i - 1] : null });
    }
    hits.push(...collectTables(el));
  }
  return hits;
}

/** Scan one file's markup for caption-less tables that fake a caption. */
function scanContent(file: string, content: string): A11yViolation[] {
  const doc = parseWithLocations(content);
  const nodes: A11yNode[] = [];
  for (const { table, prevSibling } of collectTables(doc)) {
    if (hasRealCaption(table)) continue;
    if (!hasBoldFirstRowCaption(table) && !isAdjacentFakeCaption(prevSibling)) continue;
    const line = table.sourceCodeLocation?.startTag?.startLine;
    if (line === undefined) continue;
    nodes.push({
      html: content.split('\n')[line - 1]?.trim() ?? '<table>',
      target: [`${file}:${line}`],
      failureSummary:
        'Table uses a styled row or adjacent text as a caption instead of a real <caption> element',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: FAKE_TABLE_CAPTION_RULE,
      wcagId: '1.3.1',
      impact: 'moderate',
      description:
        'Data tables should use a <caption> element for their title, not a styled row or adjacent text',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's HTML files and emit a 1.3.1 violation per file that contains a
 * caption-less table faking a caption. Opt-in (like the sensory/vague-heading
 * scanners): the caller merges this into the scan only when the flag is set.
 * Unreadable files are skipped silently.
 */
export async function scanFakeTableCaptions(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, TABLE_FILE_RE);
  const violations: A11yViolation[] = [];
  for (const file of files) {
    let content: string;
    try {
      content = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    violations.push(...scanContent(file, content));
  }
  return violations;
}
