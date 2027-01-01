import { describe, it, expect } from 'vitest';
import { judgeErrorIdentification } from './error-identification-judge.js';
import type {
  ErrorIdentificationFacts,
  ErrorFormObservation,
} from './error-identification-facts.js';

const form = (over: Partial<ErrorFormObservation> = {}): ErrorFormObservation => ({
  formSigHash: 'h1',
  errorDetected: true,
  identifiedInText: true,
  erroringFieldSigHashes: ['f1'],
  ...over,
});

function facts(over: Partial<ErrorIdentificationFacts> = {}): ErrorIdentificationFacts {
  return { routeLabel: '/signup', settled: true, forms: [form()], ...over };
}

describe('judgeErrorIdentification', () => {
  it('not-evaluated when the page never settled', () => {
    expect(judgeErrorIdentification(facts({ settled: false }))).toBe('not-evaluated');
  });

  it('not-evaluated when no form detected an error', () => {
    expect(judgeErrorIdentification(facts({ forms: [] }))).toBe('not-evaluated');
    expect(
      judgeErrorIdentification(facts({ forms: [form({ errorDetected: false })] })),
    ).toBe('not-evaluated');
  });

  it('pass when every form that detected an error identified it in text', () => {
    expect(judgeErrorIdentification(facts({ forms: [form(), form({ formSigHash: 'h2' })] }))).toBe(
      'pass',
    );
  });

  it('fail when any detecting form did not identify the error in text', () => {
    expect(
      judgeErrorIdentification(
        facts({ forms: [form(), form({ formSigHash: 'h2', identifiedInText: false })] }),
      ),
    ).toBe('fail');
  });

  it('ignores non-detecting forms when deciding pass/fail', () => {
    // One clean (non-detecting) form + one detecting-and-identified form ⇒ pass.
    expect(
      judgeErrorIdentification(
        facts({ forms: [form({ errorDetected: false, identifiedInText: false }), form()] }),
      ),
    ).toBe('pass');
  });
});
