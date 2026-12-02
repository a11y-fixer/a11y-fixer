import { describe, it, expect } from 'vitest';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  isSensoryOnly,
  sensoryCharacteristicsVeto,
} from './sensory-characteristics.js';

describe('SENSORY_CHARACTERISTICS_CRITERION', () => {
  it('is 1.3.3', () => {
    expect(SENSORY_CHARACTERISTICS_CRITERION).toBe('1.3.3');
  });
});

describe('isSensoryOnly', () => {
  it('is true for a sensory word + UI noun with no real identifier', () => {
    expect(isSensoryOnly('click the green button')).toBe(true);
    expect(isSensoryOnly('the round icon')).toBe(true);
    expect(isSensoryOnly('select the button on the right')).toBe(true);
  });

  it('is false once a programmatic identifier is present', () => {
    expect(isSensoryOnly('click the green Save button')).toBe(false);
    expect(isSensoryOnly('select the "Submit" button on the right')).toBe(false);
  });

  it('is false when there is no sensory word at all', () => {
    expect(isSensoryOnly('click the submit button')).toBe(false);
    expect(isSensoryOnly('press continue')).toBe(false);
  });

  it('is false for empty/whitespace text', () => {
    expect(isSensoryOnly('')).toBe(false);
    expect(isSensoryOnly('   ')).toBe(false);
  });

  it('does not count a bare number as a real identifier', () => {
    expect(isSensoryOnly('click the red button 2')).toBe(true);
  });
});

describe('sensoryCharacteristicsVeto', () => {
  it('passes a rewrite that names the target (no veto)', () => {
    expect(
      sensoryCharacteristicsVeto({
        instructionText: 'Click the "Save" button to continue',
        context: 'A toolbar with a Save button on the right',
      }),
    ).toEqual({ vetoed: false, reason: null });
  });

  it('vetoes when there is no context to rewrite from', () => {
    expect(
      sensoryCharacteristicsVeto({ instructionText: 'Click Save', context: '   ' }),
    ).toEqual({ vetoed: true, reason: 'empty-context' });
  });

  it('vetoes degenerate output (refusal / echoed markup / empty)', () => {
    expect(
      sensoryCharacteristicsVeto({ instructionText: '', context: 'ctx' }).reason,
    ).toBe('degenerate-output');
    expect(
      sensoryCharacteristicsVeto({
        instructionText: 'I cannot determine the control name',
        context: 'ctx',
      }).reason,
    ).toBe('degenerate-output');
  });

  it('vetoes a rewrite that is STILL sensory-only', () => {
    expect(
      sensoryCharacteristicsVeto({
        instructionText: 'Click the green button on the right',
        context: 'A page with a Save button',
      }),
    ).toEqual({ vetoed: true, reason: 'sensory-only' });
  });
});
