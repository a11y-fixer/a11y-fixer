import { describe, it, expect } from 'vitest';
import {
  buildErrorFormObservation,
  buildErrorIdentificationFacts,
  type RawErrorForm,
} from './error-identification-observe-logic.js';

function raw(partial: Partial<RawErrorForm> = {}): RawErrorForm {
  return {
    sig: 'FORM|||signup',
    escaped: false,
    errorDetected: true,
    identifiedInText: true,
    erroringFieldSigs: ['INPUT|||email'],
    ...partial,
  };
}

describe('buildErrorFormObservation', () => {
  it('builds a hashed observation for a detecting, identified form', () => {
    const f = buildErrorFormObservation(raw());
    expect(f).not.toBeNull();
    expect(f!.errorDetected).toBe(true);
    expect(f!.identifiedInText).toBe(true);
    // Identity travels hashed, never the raw signature or field names.
    expect(f!.formSigHash).not.toContain('signup');
    expect(f!.erroringFieldSigHashes[0]).not.toContain('email');
  });

  it('drops (null) a form that escaped the probe — state may have mutated', () => {
    expect(buildErrorFormObservation(raw({ escaped: true }))).toBeNull();
  });

  it('drops (null) a form that detected no error — nothing for 3.3.1 to judge', () => {
    expect(buildErrorFormObservation(raw({ errorDetected: false }))).toBeNull();
  });

  it('keeps a detecting form that did NOT identify the error (the litigated fail)', () => {
    const f = buildErrorFormObservation(raw({ identifiedInText: false }));
    expect(f).not.toBeNull();
    expect(f!.identifiedInText).toBe(false);
  });
});

describe('buildErrorIdentificationFacts', () => {
  it('settles only when a form was found AND a probe ran', () => {
    expect(
      buildErrorIdentificationFacts({ routePath: '/a', formsFound: 0, anyProbed: false, forms: [] }).settled,
    ).toBe(false);
    expect(
      buildErrorIdentificationFacts({ routePath: '/a', formsFound: 2, anyProbed: false, forms: [] }).settled,
    ).toBe(false);
    expect(
      buildErrorIdentificationFacts({ routePath: '/a', formsFound: 1, anyProbed: true, forms: [raw()] }).settled,
    ).toBe(true);
  });

  it('redacts the route label and keeps only recorded (detecting, non-escaped) forms', () => {
    const facts = buildErrorIdentificationFacts({
      routePath: '/users/42/edit',
      formsFound: 3,
      anyProbed: true,
      forms: [raw(), raw({ escaped: true }), raw({ errorDetected: false })],
    });
    expect(facts.forms).toHaveLength(1);
    expect(facts.routeLabel).not.toContain('42');
  });
});
