import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation, A11yNode } from '../../detector/index.js';

/** A short, single-line snippet of the orphaned content for the review note. */
function snippet(node: A11yNode | undefined): string {
  const html = (node?.html ?? '').replace(/\s+/g, ' ').trim();
  return html.length > 80 ? `${html.slice(0, 77)}…` : html;
}

/**
 * Fixes axe `region` (WCAG 1.3.1) — page content that sits outside any landmark
 * region, so it is invisible to screen-reader landmark navigation.
 *
 * Always human-flagged, never auto-fixed: wrapping orphaned content requires
 * choosing the right landmark type (`<main>`, `<nav>`, `<aside>`, …), which is a
 * structural judgment about the content's purpose. Guessing it would invent page
 * structure (the same reason `bypass-blocks` refuses to invent a `<main>`), so
 * we emit a specific, actionable review note instead.
 */
export class RegionFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'human-flagged' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'region';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    const content = snippet(node);
    const where = content ? `: ${content}` : '';
    const note =
      `Content sits outside any landmark region${where}. Wrap it in an appropriate ` +
      'landmark (<main>, <nav>, <aside>, <header>, <footer>, …) based on its purpose ' +
      'so it is reachable by landmark navigation.';
    return {
      wcagId: this.wcagId,
      bucket: 'human-flagged',
      applied: false,
      description: note,
      before: node?.html ?? '',
      humanNote: note,
    };
  }
}
