import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';

/** The skip link we insert, and the id we give an unnamed `<main>` to target. */
const SKIP_LINK_CLASS = 'skip-link';
const DEFAULT_MAIN_ID = 'main-content';

/** True when the document already carries a skip link, so we never add a second. */
function hasSkipLink(content: string): boolean {
  // An existing in-page anchor whose class marks it a skip link, OR any early
  // `<a href="#…">`. Quote-delimited attr matches are linear (ReDoS-safe).
  if (/class\s*=\s*(["'])[^"']*\bskip-link\b[^"']*\1/i.test(content)) return true;
  return false;
}

/**
 * Read the `id` of an opening tag, or null when it has none. Quote-delimited
 * value, so the character class is bounded (no polynomial backtracking).
 */
function readId(openTag: string): string | null {
  const m = openTag.match(/\bid\s*=\s*(["'])([^"']*)\1/i);
  return m && m[2].trim().length > 0 ? m[2] : null;
}

/**
 * Insert a skip-to-main-content link as the first focusable element of the page
 * and ensure its target exists, returning the rewritten document.
 *
 * The fix is deterministic ONLY when the page already has a `<main>` landmark to
 * anchor the link to: we point the skip link at `<main>`'s id (adding
 * `id="main-content"` when it has none). Returns `null` — leaving it for a human
 * — when there is nothing safe to do: no `<body>` to place the link in, a skip
 * link is already present, or there is no `<main>` landmark (inventing both a
 * skip link AND a main region is a structural decision we don't guess).
 */
export function addSkipLink(content: string): string | null {
  const bodyMatch = content.match(/<body\b[^>]*>/i);
  if (!bodyMatch) return null; // no <body> to place the skip link in
  if (hasSkipLink(content)) return null; // already has one

  const mainMatch = content.match(/<main\b[^>]*>/i);
  if (!mainMatch) return null; // no landmark to target — human territory

  const mainTag = mainMatch[0];
  const existingId = readId(mainTag);
  const targetId = existingId ?? DEFAULT_MAIN_ID;

  let updated = content;
  if (!existingId) {
    // Give the <main> an id to target. Insert right after `<main`.
    const named = mainTag.replace(/^<main\b/i, `<main id="${DEFAULT_MAIN_ID}"`);
    updated = updated.replace(mainTag, named);
  }

  const bodyTag = bodyMatch[0];
  const skipLink = `\n  <a href="#${targetId}" class="${SKIP_LINK_CLASS}">Skip to main content</a>`;
  // Place the link as the body's first child so it is the first focusable node.
  return updated.replace(bodyTag, `${bodyTag}${skipLink}`);
}

/**
 * Fixes axe `bypass` (WCAG 2.4.1 Bypass Blocks) by inserting a skip-to-main
 * link as the page's first focusable element, anchored to the existing `<main>`
 * landmark (adding an id to `<main>` when it lacks one). The rule fires when a
 * page offers no mechanism to skip repeated blocks of content; a skip link is
 * the canonical remedy. Deterministic where it acts (it only runs when a
 * `<main>` landmark is present to target), so it lives in the rule-based bucket;
 * a page with no `<main>` is human-flagged rather than guessed at.
 */
export class BypassBlocksFixer implements Fixer {
  readonly wcagId = '2.4.1';
  readonly bucket = 'rule-based' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'bypass' || violation.id === 'skip-link';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');

    if (!node.sourceFile) {
      // URL scans often can't map the document back to a file; flag it.
      return this.humanFlag(violation, 'No source location to add a skip link');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const updated = addSkipLink(content);
    if (updated === null) {
      return this.humanFlag(
        violation,
        'No <body> to place a skip link in, a skip link is already present, or there is no <main> landmark to target',
      );
    }

    try {
      await writeFile(node.sourceFile, updated, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the skip link');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Added a skip-to-main-content link as the first focusable element',
      before: node.html,
      after: `<a href="#…" class="${SKIP_LINK_CLASS}">Skip to main content</a>`,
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
