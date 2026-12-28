import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import {
  parseWithLocations,
  childElements,
  findElement,
  hasRole,
  renameEdits,
  applyEdits,
} from '../shared/html-edit.js';
import type { Element, ParentNode } from '../shared/html-edit.js';

/** Generic, non-semantic container tags safe to promote to `<main>`. */
const GENERIC_CONTAINERS = new Set(['div', 'section']);

/** Reads an element's `role` attribute value (trimmed), or `null` when absent. */
function roleAttr(el: Element): string | null {
  const attr = el.attrs.find(a => a.name === 'role');
  return attr ? attr.value.trim().toLowerCase() : null;
}

/** Whether `el` is a main landmark: a `<main>` element or anything `role="main"`. */
function isMainLandmark(el: Element): boolean {
  return el.tagName === 'main' || roleAttr(el) === 'main';
}

/** Counts main landmarks anywhere in the subtree rooted at `parent`. */
function countMainLandmarks(parent: ParentNode): number {
  let count = 0;
  for (const el of childElements(parent)) {
    if (isMainLandmark(el)) count++;
    count += countMainLandmarks(el);
  }
  return count;
}

/**
 * Ensures a document has exactly one `<main>` landmark, returning the rewritten
 * content or `null` when there is nothing to safely do.
 *
 * The only deterministic fix is the unambiguous one: a page with **zero** main
 * landmarks whose `<body>` holds exactly one top-level element, and that element
 * is a generic, role-less container (`<div>`/`<section>`). That wrapper is
 * promoted to `<main>` (attributes and content preserved via `renameEdits`).
 *
 * Returns `null` — leaving it for a human — in every other case: exactly one
 * main already present (the rule shouldn't have fired), multiple mains (choosing
 * the primary is a structural judgment), or zero mains with no single
 * safe-to-promote wrapper (inventing which content is "main" is a decision we
 * don't guess, mirroring `bypass-blocks`).
 */
export function ensureOneMain(content: string): string | null {
  const doc = parseWithLocations(content);
  const mainCount = countMainLandmarks(doc);
  if (mainCount >= 1) return null; // one main → no-op; many → human territory

  const body = findElement(doc, el => el.tagName === 'body');
  if (!body) return null;

  const topLevel = childElements(body);
  if (topLevel.length !== 1) return null; // 0 or >1 top-level blocks: ambiguous

  const wrapper = topLevel[0];
  if (!GENERIC_CONTAINERS.has(wrapper.tagName) || hasRole(wrapper)) return null;

  const edits = renameEdits(wrapper, 'main', content);
  if (!edits) return null;
  return applyEdits(content, edits);
}

/**
 * Fixes axe `landmark-one-main` (WCAG 1.3.1) by ensuring a page exposes exactly
 * one `<main>` landmark for screen-reader navigation. Deterministic only in the
 * single unambiguous case (zero mains + one generic top-level wrapper to
 * promote); every ambiguous case is human-flagged rather than guessed at.
 */
export class LandmarkOneMainFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'rule-based' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'landmark-one-main';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');

    if (!node.sourceFile) {
      return this.humanFlag(violation, 'No source location to add a <main> landmark');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const updated = ensureOneMain(content);
    if (updated === null) {
      return this.humanFlag(
        violation,
        'Page does not have exactly one <main> landmark and there is no single generic ' +
          'top-level wrapper to promote safely. Mark the primary content region with <main> ' +
          '(or role="main") manually, leaving exactly one main landmark.',
      );
    }

    try {
      await writeFile(node.sourceFile, updated, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the <main> landmark');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Promoted the sole top-level content wrapper to a <main> landmark',
      before: node.html,
      after: '<main>…</main>',
      sourceLocation: {
        file: node.sourceFile,
        line: node.sourceLine ?? 1,
        column: node.sourceColumn ?? 1,
      },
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
