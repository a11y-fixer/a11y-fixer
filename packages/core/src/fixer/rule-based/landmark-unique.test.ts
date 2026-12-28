import { describe, it, expect } from 'vitest';
import { LandmarkUniqueFixer } from './landmark-unique.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(html: string, id = 'landmark-unique'): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'moderate',
    description: 'Ensures landmarks are unique',
    helpUrl: '',
    nodes: [{ html, target: ['nav'], failureSummary: '' }],
  };
}

describe('LandmarkUniqueFixer', () => {
  const fixer = new LandmarkUniqueFixer('/repo');

  it('canFix matches landmark-unique, not another id', () => {
    expect(fixer.canFix(violation('<nav>'))).toBe(true);
    expect(fixer.canFix(violation('<nav>', 'region'))).toBe(false);
  });

  it('always human-flags (never auto-fixes) with a note naming the tag', async () => {
    const result = await fixer.fix(violation('<nav aria-label="">'));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('<nav>');
    expect(result.humanNote).toContain('aria-label');
  });

  it('names the landmark by its explicit role when present', async () => {
    const result = await fixer.fix(violation('<div role="navigation">'));
    expect(result.humanNote).toContain('role="navigation"');
  });

  it('degrades gracefully when there is no node html', async () => {
    const v = violation('');
    v.nodes = [];
    const result = await fixer.fix(v);
    expect(result.bucket).toBe('human-flagged');
    expect(result.humanNote).toContain('landmark');
  });
});
