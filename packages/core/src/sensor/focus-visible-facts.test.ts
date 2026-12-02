import { describe, it, expect } from 'vitest';
import {
  hasVisibleIndicatorDelta,
  canonicalizeFocusVisibleFacts,
  type FocusStyleProps,
  type FocusVisibleFacts,
} from './focus-visible-facts.js';

const BASE: FocusStyleProps = {
  outlineStyle: 'none',
  outlineWidth: '0px',
  outlineColor: 'rgb(0, 0, 0)',
  boxShadow: 'none',
  borderTopWidth: '1px',
  borderTopColor: 'rgb(200, 200, 200)',
  backgroundColor: 'rgb(255, 255, 255)',
};

describe('hasVisibleIndicatorDelta', () => {
  it('true when a visible outline appears on focus', () => {
    const focused = { ...BASE, outlineStyle: 'solid', outlineWidth: '2px' };
    expect(hasVisibleIndicatorDelta(BASE, focused)).toBe(true);
  });

  it('false when the outline is always-on (no delta)', () => {
    const alwaysOutlined = { ...BASE, outlineStyle: 'solid', outlineWidth: '2px' };
    expect(hasVisibleIndicatorDelta(alwaysOutlined, alwaysOutlined)).toBe(false);
  });

  it('true when a box-shadow appears on focus', () => {
    const focused = { ...BASE, boxShadow: 'rgb(0, 90, 200) 0px 0px 0px 2px' };
    expect(hasVisibleIndicatorDelta(BASE, focused)).toBe(true);
  });

  it('true when the border changes on focus', () => {
    expect(hasVisibleIndicatorDelta(BASE, { ...BASE, borderTopColor: 'rgb(0, 90, 200)' })).toBe(true);
    expect(hasVisibleIndicatorDelta(BASE, { ...BASE, borderTopWidth: '2px' })).toBe(true);
  });

  it('true when the background changes on focus', () => {
    expect(hasVisibleIndicatorDelta(BASE, { ...BASE, backgroundColor: 'rgb(230, 240, 255)' })).toBe(true);
  });

  it('false when nothing visibly changes on focus', () => {
    expect(hasVisibleIndicatorDelta(BASE, { ...BASE })).toBe(false);
  });

  it('does not count a box-shadow that is removed on focus (focused is none)', () => {
    const unfocused = { ...BASE, boxShadow: 'rgb(0,0,0) 0px 0px 1px' };
    expect(hasVisibleIndicatorDelta(unfocused, { ...BASE, boxShadow: 'none' })).toBe(false);
  });
});

describe('canonicalizeFocusVisibleFacts', () => {
  it('sorts targets so observation order cannot perturb the hash', () => {
    const facts: FocusVisibleFacts = {
      routeLabel: '/x',
      settled: true,
      targets: [
        { sigHash: 'c', hasIndicator: true },
        { sigHash: 'a', hasIndicator: false },
        { sigHash: 'b', hasIndicator: true },
      ],
    };
    const a = canonicalizeFocusVisibleFacts(facts);
    const b = canonicalizeFocusVisibleFacts({ ...facts, targets: [...facts.targets].reverse() });
    expect(a.targets.map(t => t.sigHash)).toEqual(['a', 'b', 'c']);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); // byte-identical regardless of input order
  });
});
