import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import { parseWithLocations, childElements, applyEdits } from '../shared/html-edit.js';
import type { Edit, Element, ParentNode } from '../shared/html-edit.js';

/** An element's `id` attribute: its value and the attribute's byte range. */
interface IdOccurrence {
  value: string;
  start: number;
  end: number;
}

/** Reads an element's `id` attribute value, or `null` when it has none. */
function idAttr(el: Element): string | null {
  const attr = el.attrs.find(a => a.name === 'id');
  return attr ? attr.value : null;
}

/** Pre-order DFS collecting every element's `id` occurrence in document order. */
function collectIdOccurrences(parent: ParentNode, out: IdOccurrence[]): void {
  for (const el of childElements(parent)) {
    const value = idAttr(el);
    const loc = el.sourceCodeLocation?.attrs?.['id'];
    // Only de-duplicate ids we can place in the source. A non-empty id that the
    // parser couldn't locate (rare) is skipped rather than guessed at.
    if (value !== null && value.length > 0 && loc) {
      out.push({ value, start: loc.startOffset, end: loc.endOffset });
    }
    collectIdOccurrences(el, out);
  }
}

/**
 * De-duplicates colliding `id`s in an HTML document. Operates on the full file
 * `content` and returns the rewritten content, or `null` when every id is
 * already unique (nothing to do).
 *
 * The first element carrying a given id keeps it; each later collision is
 * renamed to the first free `${id}-2`, `${id}-3`, … (checked against every id in
 * the document so a generated name never collides with an existing or
 * already-generated one). References (`for`, `aria-labelledby`,
 * `aria-describedby`, `headers`, `href="#id"`) are intentionally left untouched:
 * per HTML semantics they resolve to the first matching element, which keeps its
 * id, so they stay valid. Rewriting a reference to point at a renamed duplicate
 * would require guessing which element the author meant, so that is not done.
 *
 * Ids are placed from the parse5 AST (no scanning regex over untrusted markup),
 * and only the attribute's own byte range is rewritten, so the original quote
 * style and the rest of the tag are preserved.
 */
export function deduplicateIds(content: string): string | null {
  const doc = parseWithLocations(content);
  const occurrences: IdOccurrence[] = [];
  collectIdOccurrences(doc, occurrences);
  if (occurrences.length === 0) return null;

  // Every id value present, so generated names avoid existing ids too.
  const taken = new Set(occurrences.map(o => o.value));
  const seen = new Set<string>();
  const edits: Edit[] = [];

  for (const occ of occurrences) {
    if (!seen.has(occ.value)) {
      seen.add(occ.value);
      continue; // first occurrence keeps its id
    }
    // Collision: find the first free suffix.
    let n = 2;
    let candidate = `${occ.value}-${n}`;
    while (taken.has(candidate)) {
      n++;
      candidate = `${occ.value}-${n}`;
    }
    taken.add(candidate);
    seen.add(candidate);

    // Rewrite only the value portion (after the first `=`), preserving the
    // original quote style, so an id whose value happens to contain "id" or the
    // attr name isn't mangled.
    const original = content.slice(occ.start, occ.end);
    const eq = original.indexOf('=');
    const name = original.slice(0, eq); // e.g. `id` (keeps any odd spacing/casing)
    const rawValue = original.slice(eq + 1).trim();
    const quote = rawValue.startsWith('"') || rawValue.startsWith("'") ? rawValue[0] : '';
    const rewritten = `${name}=${quote}${candidate}${quote}`;
    edits.push({ start: occ.start, end: occ.end, text: rewritten });
  }

  if (edits.length === 0) return null;
  return applyEdits(content, edits);
}

/**
 * Fixes axe `duplicate-id-aria` (WCAG 4.1.2) by making colliding `id`s unique so
 * `label[for]` / `aria-labelledby` / `aria-describedby` / `headers` associations
 * resolve unambiguously. The de-duplication is document-wide and deterministic,
 * so it runs once over the whole file and is a no-op on re-invocation.
 */
export class DuplicateIdFixer implements Fixer {
  readonly wcagId = '4.1.2';
  readonly bucket = 'rule-based' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'duplicate-id-aria';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');

    if (!node.sourceFile) {
      // URL scans can't map the id collision back to a source file; flag it.
      return this.humanFlag(violation, 'No source location to de-duplicate ids');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const updated = deduplicateIds(content);
    if (updated === null) {
      return this.humanFlag(violation, 'No duplicate ids to de-duplicate');
    }

    try {
      await writeFile(node.sourceFile, updated, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the de-duplicated ids');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Renamed duplicate ids to unique values so associations resolve unambiguously',
      before: node.html,
      sourceLocation: node.sourceLine
        ? { file: node.sourceFile, line: node.sourceLine, column: node.sourceColumn ?? 1 }
        : undefined,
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
