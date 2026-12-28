import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation, A11yNode } from '../../detector/index.js';

/**
 * Names the landmark in an offending node for the review note: its explicit
 * `role`, else its element tag. Bounded, anchored matches (ReDoS-safe).
 */
function landmarkName(node: A11yNode | undefined): string {
  const html = node?.html ?? '';
  const role = html.match(/\brole\s*=\s*["']([a-z]+)["']/i);
  if (role) return `role="${role[1].toLowerCase()}"`;
  const tag = html.match(/^\s*<([a-z0-9]+)/i);
  return tag ? `<${tag[1].toLowerCase()}>` : 'landmark';
}

/**
 * Fixes axe `landmark-unique` (WCAG 1.3.1) — two or more landmarks of the same
 * role that share no distinguishing accessible name, so screen-reader users
 * can't tell them apart.
 *
 * This is always human-flagged, never auto-fixed: disambiguating requires a
 * *meaningful* name ("Primary navigation", "Footer navigation"), which can't be
 * derived mechanically. Inventing a generic label ("Navigation 2") would ship a
 * useless name into warranted output, so — as with `empty-heading` — we refuse
 * to guess and emit a specific, actionable review note instead.
 */
export class LandmarkUniqueFixer implements Fixer {
  readonly wcagId = '1.3.1';
  readonly bucket = 'human-flagged' as const;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'landmark-unique';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    const which = landmarkName(node);
    const note =
      `Multiple ${which} landmarks share no distinguishing accessible name. ` +
      'Add a unique, meaningful aria-label to each (e.g. "Primary", "Footer") so ' +
      'screen-reader users can tell them apart.';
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
