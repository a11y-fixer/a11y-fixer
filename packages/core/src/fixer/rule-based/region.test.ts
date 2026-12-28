import { describe, it, expect } from 'vitest';
import { RegionFixer } from './region.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(html: string, id = 'region'): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'moderate',
    description: 'All page content should be contained by landmarks',
    helpUrl: '',
    nodes: [{ html, target: ['p'], failureSummary: '' }],
  };
}

describe('RegionFixer', () => {
  const fixer = new RegionFixer('/repo');

  it('canFix matches region, not another id', () => {
    expect(fixer.canFix(violation('<p>stray</p>'))).toBe(true);
    expect(fixer.canFix(violation('<p>stray</p>', 'landmark-unique'))).toBe(false);
  });

  it('always human-flags with a note quoting the orphaned content', async () => {
    const result = await fixer.fix(violation('<p>Orphaned paragraph</p>'));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.humanNote).toContain('Orphaned paragraph');
    expect(result.humanNote).toContain('landmark');
  });

  it('truncates a long snippet', async () => {
    const long = `<p>${'x'.repeat(200)}</p>`;
    const result = await fixer.fix(violation(long));
    expect(result.humanNote).toContain('…');
    expect(result.humanNote!.length).toBeLessThan(long.length + 200);
  });

  it('degrades gracefully when there is no node html', async () => {
    const v = violation('');
    v.nodes = [];
    const result = await fixer.fix(v);
    expect(result.bucket).toBe('human-flagged');
    expect(result.humanNote).toContain('landmark');
  });
});
