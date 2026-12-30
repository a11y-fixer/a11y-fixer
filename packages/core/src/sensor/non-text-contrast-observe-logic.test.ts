import { describe, it, expect } from 'vitest';
import {
  buildNonTextTarget,
  buildNonTextContrastFacts,
  type RawNonTextTarget,
} from './non-text-contrast-observe-logic.js';

function raw(partial: Partial<RawNonTextTarget> = {}): RawNonTextTarget {
  return { sig: 'BUTTON|||Save', kind: 'control', foreground: 'rgb(0, 0, 0)', adjacent: 'rgb(255, 255, 255)', ...partial };
}

describe('buildNonTextTarget', () => {
  it('measures contrast and marks a high-contrast boundary as meeting 3:1', () => {
    const t = buildNonTextTarget(raw());
    expect(t).not.toBeNull();
    expect(t!.ratio).toBe(21); // black on white
    expect(t!.meets).toBe(true);
    expect(t!.kind).toBe('control');
    // Identity travels hashed, never the raw signature.
    expect(t!.sigHash).not.toContain('Save');
  });

  it('marks a low-contrast boundary as failing', () => {
    const t = buildNonTextTarget(raw({ foreground: 'rgb(200, 200, 200)', adjacent: 'rgb(255, 255, 255)' }));
    expect(t!.meets).toBe(false);
    expect(t!.ratio).toBeLessThan(3);
  });

  it('excludes (null) an unparseable color rather than guessing a fail', () => {
    expect(buildNonTextTarget(raw({ foreground: 'none' }))).toBeNull();
    expect(buildNonTextTarget(raw({ adjacent: 'linear-gradient(red, blue)' }))).toBeNull();
  });

  it('excludes (null) a semi-transparent color — can\'t reliably composite', () => {
    expect(buildNonTextTarget(raw({ foreground: 'rgba(0, 0, 0, 0.4)' }))).toBeNull();
    expect(buildNonTextTarget(raw({ adjacent: 'rgb(255 255 255 / 0.5)' }))).toBeNull();
  });
});

describe('buildNonTextContrastFacts', () => {
  it('redacts the route label and drops unmeasurable targets', () => {
    const facts = buildNonTextContrastFacts({
      routePath: '/app',
      settled: true,
      targets: [
        raw(),
        raw({ foreground: 'transparent' }), // dropped
        raw({ kind: 'graphical', foreground: 'rgb(100, 100, 100)', adjacent: 'rgb(255, 255, 255)' }),
      ],
    });
    expect(facts.settled).toBe(true);
    expect(facts.targets).toHaveLength(2);
    expect(facts.targets.map(t => t.kind)).toEqual(['control', 'graphical']);
  });
});
