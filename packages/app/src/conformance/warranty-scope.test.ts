import { describe, expect, it } from 'vitest';
import { crossesFloor } from './warranty-scope.js';

describe('crossesFloor (warranty floor F = 1.0)', () => {
  it('covers pass + deterministic @ 1.0', () => {
    expect(crossesFloor('pass', 'deterministic', 1)).toBe(true);
  });
  it('covers pass + runtime @ 1.0 (directly observed)', () => {
    expect(crossesFloor('pass', 'runtime', 1)).toBe(true);
  });
  it('covers human-reviewed @ 1.0', () => {
    expect(crossesFloor('human-reviewed', 'human', 1)).toBe(true);
  });
  it('excludes everything below confidence 1.0', () => {
    expect(crossesFloor('pass', 'deterministic', 0.99)).toBe(false);
    expect(crossesFloor('pass', 'runtime', 0.5)).toBe(false);
  });
  it('excludes all semantic (AI) claims, even a pass', () => {
    expect(crossesFloor('pass', 'semantic', 1)).toBe(false);
  });
  it('excludes fail, not-evaluated, and not-applicable', () => {
    expect(crossesFloor('fail', 'deterministic', 1)).toBe(false);
    expect(crossesFloor('not-evaluated', 'deterministic', 1)).toBe(false);
    expect(crossesFloor('not-applicable', 'deterministic', 1)).toBe(false);
  });
});
