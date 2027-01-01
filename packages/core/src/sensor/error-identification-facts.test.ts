import { describe, it, expect } from 'vitest';
import {
  canonicalizeErrorIdentificationFacts,
  ERROR_IDENTIFICATION_CRITERION,
  type ErrorIdentificationFacts,
} from './error-identification-facts.js';

describe('ERROR_IDENTIFICATION_CRITERION', () => {
  it('is the Level A criterion 3.3.1', () => {
    expect(ERROR_IDENTIFICATION_CRITERION).toBe('3.3.1');
  });
});

describe('canonicalizeErrorIdentificationFacts', () => {
  it('sorts forms and each form field-hash list so order cannot perturb the hash (A5)', () => {
    const facts: ErrorIdentificationFacts = {
      routeLabel: '/signup',
      settled: true,
      forms: [
        { formSigHash: 'c', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: ['z', 'a'] },
        { formSigHash: 'a', errorDetected: true, identifiedInText: true, erroringFieldSigHashes: ['m', 'b'] },
      ],
    };
    const once = canonicalizeErrorIdentificationFacts(facts);
    const twiceFromShuffle = canonicalizeErrorIdentificationFacts({
      ...facts,
      forms: [facts.forms[1]!, facts.forms[0]!],
    });
    expect(JSON.stringify(once)).toBe(JSON.stringify(twiceFromShuffle));
    expect(once.forms.map(f => f.formSigHash)).toEqual(['a', 'c']);
    expect(once.forms[0]!.erroringFieldSigHashes).toEqual(['b', 'm']);
    expect(once.forms[1]!.erroringFieldSigHashes).toEqual(['a', 'z']);
  });
});
