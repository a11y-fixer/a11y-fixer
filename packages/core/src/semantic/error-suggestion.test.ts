import { describe, it, expect } from 'vitest';
import {
  ERROR_SUGGESTION_CRITERION,
  lacksSuggestion,
  errorSuggestionVeto,
} from './error-suggestion.js';

describe('lacksSuggestion', () => {
  it('flags messages that only identify the error', () => {
    expect(lacksSuggestion('Invalid')).toBe(true);
    expect(lacksSuggestion('Error')).toBe(true);
    expect(lacksSuggestion('Invalid input')).toBe(true);
    expect(lacksSuggestion('This field is wrong')).toBe(true);
  });

  it('passes messages that offer an actionable correction', () => {
    expect(lacksSuggestion('Enter an email like name@example.com')).toBe(false);
    expect(lacksSuggestion('Must be at least 8 characters')).toBe(false); // marker + digit
    expect(lacksSuggestion('Use only letters and numbers')).toBe(false);
    expect(lacksSuggestion('Password should contain a symbol')).toBe(false);
    expect(lacksSuggestion('This field is required')).toBe(false); // "required" is a known cue
  });

  it('counts a bare expected value (a digit) as a suggestion', () => {
    expect(lacksSuggestion('Code is 6 long')).toBe(false);
  });

  it('returns false for empty (that is the degenerate check’s job)', () => {
    expect(lacksSuggestion('')).toBe(false);
    expect(lacksSuggestion('   ')).toBe(false);
  });
});

describe('errorSuggestionVeto', () => {
  const context = '<input type="email" name="email" /><span role="alert">Invalid</span>';

  it('does not veto a corrective rewrite', () => {
    expect(errorSuggestionVeto({ suggestionText: 'Enter an email like name@example.com', context }))
      .toEqual({ vetoed: false, reason: null });
  });

  it('vetoes a rewrite that still only identifies the error (low-signal)', () => {
    expect(errorSuggestionVeto({ suggestionText: 'Invalid input', context }))
      .toEqual({ vetoed: true, reason: 'low-signal' });
  });

  it('vetoes when there is no context to work from (empty-context)', () => {
    expect(errorSuggestionVeto({ suggestionText: 'Enter a valid email', context: '  ' }))
      .toEqual({ vetoed: true, reason: 'empty-context' });
  });

  it('vetoes degenerate output (a refusal / echoed markup)', () => {
    expect(errorSuggestionVeto({ suggestionText: 'I cannot determine this', context }).vetoed).toBe(true);
    expect(errorSuggestionVeto({ suggestionText: '<span role="alert">Invalid</span>', context }).vetoed).toBe(true);
  });

  it('exposes the criterion id', () => {
    expect(ERROR_SUGGESTION_CRITERION).toBe('3.3.3');
  });
});
