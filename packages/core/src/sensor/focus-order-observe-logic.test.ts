import { describe, it, expect } from 'vitest';
import { buildFocusOrderTarget, buildFocusOrderFacts } from './focus-order-observe-logic.js';
import { hashText } from './focus-order-facts.js';

describe('buildFocusOrderTarget', () => {
  it('hashes the signature (no raw text) and rounds geometry', () => {
    const t = buildFocusOrderTarget({ sig: 'BUTTON||Save|Save', x: 5.6, y: 10.4, width: 99.9, height: 20.2 });
    expect(t.sigHash).toBe(hashText('BUTTON||Save|Save'));
    expect(t.sigHash).not.toContain('Save'); // identity is hashed, never verbatim
    expect(t).toMatchObject({ x: 6, y: 10, width: 100, height: 20 });
  });
});

describe('buildFocusOrderFacts', () => {
  it('redacts the route label and preserves tab order', () => {
    const facts = buildFocusOrderFacts({
      routePath: '/orders/8821',
      settled: true,
      targets: [
        { sig: 'A|||Home', x: 0, y: 0, width: 50, height: 20 },
        { sig: 'BUTTON||Save|Save', x: 0, y: 100, width: 80, height: 20 },
      ],
    });
    expect(facts.routeLabel).toBe('/orders/:param'); // id-shaped segment redacted
    expect(facts.settled).toBe(true);
    expect(facts.targets).toHaveLength(2);
    expect(facts.targets[0].sigHash).toBe(hashText('A|||Home')); // order unchanged
    expect(facts.targets[1].sigHash).toBe(hashText('BUTTON||Save|Save'));
  });
});
