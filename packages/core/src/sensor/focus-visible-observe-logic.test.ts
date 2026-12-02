import { describe, it, expect } from 'vitest';
import { buildFocusTarget, buildFocusVisibleFacts } from './focus-visible-observe-logic.js';
import { hashText, type FocusStyleProps } from './focus-visible-facts.js';

const UNFOCUSED: FocusStyleProps = {
  outlineStyle: 'none',
  outlineWidth: '0px',
  outlineColor: 'rgb(0,0,0)',
  boxShadow: 'none',
  borderTopWidth: '1px',
  borderTopColor: 'rgb(200,200,200)',
  backgroundColor: 'rgb(255,255,255)',
};
const FOCUSED_OK: FocusStyleProps = { ...UNFOCUSED, outlineStyle: 'solid', outlineWidth: '2px' };

describe('buildFocusTarget', () => {
  it('hashes the signature (no raw text) and records the indicator decision', () => {
    const t = buildFocusTarget({ sig: 'BUTTON||Save|Save', unfocused: UNFOCUSED, focused: FOCUSED_OK });
    expect(t.sigHash).toBe(hashText('BUTTON||Save|Save'));
    expect(t.sigHash).not.toContain('Save'); // identity is hashed, never verbatim
    expect(t.hasIndicator).toBe(true);
  });

  it('records hasIndicator=false when focus produces no visible delta', () => {
    const t = buildFocusTarget({ sig: 'A|||Home', unfocused: UNFOCUSED, focused: { ...UNFOCUSED } });
    expect(t.hasIndicator).toBe(false);
  });
});

describe('buildFocusVisibleFacts', () => {
  it('redacts the route label and maps every raw target', () => {
    const facts = buildFocusVisibleFacts({
      routePath: '/orders/8821',
      settled: true,
      targets: [
        { sig: 'BUTTON||Save|Save', unfocused: UNFOCUSED, focused: FOCUSED_OK },
        { sig: 'A|||Home', unfocused: UNFOCUSED, focused: { ...UNFOCUSED } },
      ],
    });
    expect(facts.routeLabel).toBe('/orders/:param'); // id-shaped segment redacted
    expect(facts.settled).toBe(true);
    expect(facts.targets).toHaveLength(2);
    expect(facts.targets[0].hasIndicator).toBe(true);
    expect(facts.targets[1].hasIndicator).toBe(false);
  });
});
