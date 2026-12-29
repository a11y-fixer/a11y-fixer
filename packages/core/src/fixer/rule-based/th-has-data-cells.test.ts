import { describe, it, expect } from 'vitest';
import { ThHasDataCellsFixer } from './th-has-data-cells.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(id = 'th-has-data-cells'): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'serious',
    description: 'All th elements and elements with role=columnheader/rowheader must have data cells',
    helpUrl: '',
    nodes: [{ html: '<th>Lonely header</th>', target: ['th'], failureSummary: '' }],
  };
}

describe('ThHasDataCellsFixer', () => {
  const fixer = new ThHasDataCellsFixer('/tmp');

  it('canFix matches the axe id only', () => {
    expect(fixer.canFix(violation())).toBe(true);
    expect(fixer.canFix(violation('td-headers-attr'))).toBe(false);
  });

  it('human-flags with an actionable note (no structural guess)', async () => {
    const result = await fixer.fix(violation());
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    expect(result.wcagId).toBe('1.3.1');
    expect(result.humanNote).toMatch(/scope|<td>|layout/);
    expect(result.before).toBe('<th>Lonely header</th>');
  });
});
