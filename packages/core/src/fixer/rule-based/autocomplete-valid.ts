import { readFile, writeFile } from 'node:fs/promises';
import type { Fixer, FixResult } from '../index.js';
import type { A11yViolation } from '../../detector/index.js';
import { readAttr, escapeAttr } from '../shared/attrs.js';

/**
 * Valid HTML autofill detail tokens we recognise for case-normalisation. Not the
 * full WHATWG set — just the common ones a real form uses — so an input whose
 * only fault is casing (e.g. `Email`) can be lowercased deterministically.
 */
const VALID_TOKENS = new Set<string>([
  'name', 'given-name', 'additional-name', 'family-name', 'honorific-prefix',
  'honorific-suffix', 'nickname', 'username', 'new-password', 'current-password',
  'one-time-code', 'organization', 'organization-title', 'street-address',
  'address-line1', 'address-line2', 'address-line3', 'address-level1',
  'address-level2', 'address-level3', 'address-level4', 'country', 'country-name',
  'postal-code', 'cc-name', 'cc-given-name', 'cc-additional-name',
  'cc-family-name', 'cc-number', 'cc-exp', 'cc-exp-month', 'cc-exp-year',
  'cc-csc', 'cc-type', 'transaction-currency', 'transaction-amount', 'language',
  'bday', 'bday-day', 'bday-month', 'bday-year', 'sex', 'url', 'photo',
  'tel', 'tel-country-code', 'tel-national', 'tel-area-code', 'tel-local',
  'tel-extension', 'email', 'impp',
]);

/**
 * Deterministic aliases: well-known invalid tokens → the correct autofill token.
 * Only unambiguous corrections belong here. Ambiguous cases (e.g. a bare
 * `password`, which could be current or new) are deliberately absent so the
 * fixer human-flags them rather than guessing.
 */
const ALIASES: Record<string, string> = {
  'fname': 'given-name',
  'firstname': 'given-name',
  'first-name': 'given-name',
  'given_name': 'given-name',
  'lname': 'family-name',
  'lastname': 'family-name',
  'last-name': 'family-name',
  'surname': 'family-name',
  'family_name': 'family-name',
  'fullname': 'name',
  'full-name': 'name',
  'e-mail': 'email',
  'emailaddress': 'email',
  'email-address': 'email',
  'phone': 'tel',
  'phonenumber': 'tel',
  'phone-number': 'tel',
  'telephone': 'tel',
  'mobile': 'tel',
  'zip': 'postal-code',
  'zipcode': 'postal-code',
  'zip-code': 'postal-code',
  'postalcode': 'postal-code',
  'postcode': 'postal-code',
  'city': 'address-level2',
  'state': 'address-level1',
  'province': 'address-level1',
  'country-code': 'country',
  'org': 'organization',
  'company': 'organization',
  'cardnumber': 'cc-number',
  'card-number': 'cc-number',
  'ccnumber': 'cc-number',
  'cvc': 'cc-csc',
  'cvv': 'cc-csc',
  'dob': 'bday',
  'birthday': 'bday',
  'birthdate': 'bday',
  'user-name': 'username',
  'login': 'username',
};

/**
 * Maps an invalid `autocomplete` value to a valid autofill token when the
 * correction is unambiguous: either the value is a known valid token in the
 * wrong case (lowercased), or it is a recognised alias. Returns `null` when
 * there is no deterministic answer (unknown/compound token) so the caller flags
 * it for a human instead of guessing.
 */
export function correctAutocomplete(value: string): string | null {
  const token = value.trim().toLowerCase();
  if (token.length === 0) return null;
  // A compound value ("shipping postal-code", "section-a email") needs intent we
  // can't infer deterministically — flag it.
  if (/\s/.test(token)) return null;
  if (VALID_TOKENS.has(token)) {
    return token === value ? null : token; // only act if casing actually changed
  }
  return ALIASES[token] ?? null;
}

/**
 * Rewrites the first `autocomplete` attribute on a source line to a valid token.
 * Returns the rewritten line, or `null` when the line has no `autocomplete`
 * attribute or no deterministic correction applies.
 */
export function fixAutocompleteLine(line: string): string | null {
  const current = readAttr(line, 'autocomplete');
  if (current === null) return null;
  const corrected = correctAutocomplete(current);
  if (corrected === null) return null;
  return line.replace(
    /\bautocomplete\s*=\s*(["'])[\s\S]*?\1/i,
    `autocomplete="${escapeAttr(corrected)}"`,
  );
}

/**
 * Fixes axe `autocomplete-valid` (WCAG 1.3.5 Identify Input Purpose) by
 * correcting an input's `autocomplete` token to a valid HTML autofill value when
 * the correction is unambiguous (wrong casing, or a well-known alias such as
 * `fname` → `given-name`). Unknown or compound tokens are human-flagged: the
 * mapping is deterministic, so this stays in the rule-based bucket.
 */
export class AutocompleteValidFixer implements Fixer {
  readonly wcagId = '1.3.5';
  readonly bucket = 'rule-based' as const;
  readonly perNode = true;

  constructor(private readonly rootDir: string) {}

  canFix(violation: A11yViolation): boolean {
    return violation.id === 'autocomplete-valid';
  }

  async fix(violation: A11yViolation): Promise<FixResult> {
    const node = violation.nodes[0];
    if (!node) return this.humanFlag(violation, 'No node data');
    if (!node.sourceFile || !node.sourceLine) {
      return this.humanFlag(violation, 'No source location to correct autocomplete');
    }

    let content: string;
    try {
      content = await readFile(node.sourceFile, 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not read source file');
    }

    const lines = content.split('\n');
    const idx = node.sourceLine - 1;
    const original = lines[idx];
    if (original === undefined) {
      return this.humanFlag(violation, 'Recorded line is out of range');
    }

    const updated = fixAutocompleteLine(original);
    if (updated === null) {
      return this.humanFlag(
        violation,
        'Autocomplete token is unknown or compound; needs a human to map it',
      );
    }
    lines[idx] = updated;

    try {
      await writeFile(node.sourceFile, lines.join('\n'), 'utf8');
    } catch {
      return this.humanFlag(violation, 'Could not write the corrected autocomplete');
    }

    return {
      wcagId: this.wcagId,
      bucket: 'rule-based',
      applied: true,
      description: 'Corrected the autocomplete attribute to a valid autofill token',
      before: node.html,
      after: updated.trim(),
      sourceLocation: { file: node.sourceFile, line: node.sourceLine, column: node.sourceColumn ?? 1 },
    };
  }

  private humanFlag(violation: A11yViolation, note: string): FixResult {
    return {
      wcagId: this.wcagId,
      bucket: 'human-flagged',
      applied: false,
      description: note,
      before: violation.nodes[0]?.html ?? '',
      humanNote: note,
    };
  }
}
