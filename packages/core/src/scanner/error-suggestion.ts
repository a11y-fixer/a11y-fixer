// A conservative DETECTOR for WCAG 3.3.3 (Error Suggestion): it surfaces form
// error messages that IDENTIFY an error but suggest no correction ("Invalid",
// "Required", "Error", "This field is required"). Unlike 3.3.1 (whether an error
// is detected and surfaced at all — a RUNTIME concern on the sensor path), this is
// about a present-but-unhelpful message, which no axe rule flags.
//
// This is a CANDIDATE detector, not a verdict: it emits standard `A11yViolation`s
// (wcagId `3.3.3`) that feed the semantic producer — the AI proposes a corrective
// message, the deterministic veto floor re-checks it, and a human approves. Tuned
// for LOW false positives: it flags only error-signalled elements (`role="alert"`,
// `aria-live`, or an `error`/`invalid` class) whose text already offers no
// actionable cue (`lacksSuggestion`), skips an element that wraps child markup,
// and shares ONE vocabulary with the veto floor via `../semantic/error-suggestion.js`
// so detector and gate can never drift. Opt-in, like the sensory/descriptive scanners.
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import { stripTags } from '../fixer/shared/strip-tags.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import {
  ERROR_SUGGESTION_CRITERION,
  lacksSuggestion,
} from '../semantic/error-suggestion.js';

/** Files whose markup/prose can carry a form error message. */
const ERROR_FILE_RE = /\.(html?|jsx|tsx)$/i;

/** The axe-style rule id this detector stamps on its violations. */
export const ERROR_SUGGESTION_RULE = 'error-suggestion-missing';

/** `role="alert"` on one line — the canonical error-message signal. */
const ROLE_ALERT_RE = /role=["']alert["']/i;
/** `aria-live="assertive"|"polite"` — a live region that announces errors. */
const ARIA_LIVE_RE = /aria-live=["'](?:assertive|polite)["']/i;
/** Each `class="..."` value on the line (captured, then token-checked for `error`/`invalid`). */
const CLASS_RE = /class=["']([^"']*)["']/gi;
/** The first element with inner text on one line: `<tag ...>inner</tag>`. Line-local, ReDoS-safe. */
const ELEMENT_RE = /<([a-z][a-z0-9]*)\b[^>]*>(.*?)<\/\1>/i;

/** Does any `class="..."` value on the line carry an error/invalid token? ReDoS-safe. */
function hasErrorClass(line: string): boolean {
  CLASS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CLASS_RE.exec(line)) !== null) {
    for (const token of m[1].toLowerCase().split(/[^a-z0-9]+/)) {
      if (token === 'error' || token === 'errors' || token === 'invalid') return true;
    }
  }
  return false;
}

/**
 * Extract an error message's inner text from one line when the line is an error-
 * signalled element (`role="alert"`, `aria-live`, or an `error`/`invalid` class),
 * the element carries no child markup, and its text offers no correction. Returns
 * the trimmed suggestion-less text to flag, or null. Child markup (`<`) in the
 * inner means the message is composed elsewhere — not a line-local candidate.
 */
export function detectErrorMessage(line: string): string | null {
  const signalled = ROLE_ALERT_RE.test(line) || ARIA_LIVE_RE.test(line) || hasErrorClass(line);
  if (!signalled) return null;
  const el = ELEMENT_RE.exec(line);
  if (!el) return null;
  const inner = el[2];
  if (inner.includes('<')) return null; // wraps child markup → message is elsewhere
  const text = stripTags(inner).trim();
  return text && lacksSuggestion(text) ? text : null;
}

/** Scan a single file's source for suggestion-less error messages. */
function scanContent(file: string, content: string): A11yViolation[] {
  const lines = content.split('\n');
  const nodes: A11yNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const flagged = detectErrorMessage(lines[i]);
    if (!flagged) continue;
    nodes.push({
      html: lines[i].trim(),
      target: [`${file}:${i + 1}`],
      failureSummary: `Error message identifies the error but suggests no correction: "${flagged}"`,
      sourceFile: file,
      sourceLine: i + 1,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: ERROR_SUGGESTION_RULE,
      wcagId: ERROR_SUGGESTION_CRITERION,
      impact: 'moderate',
      description:
        'When an input error is detected and a correction is known, the error message must suggest how to fix it',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's markup files and emit a 3.3.3 violation per file that contains
 * suggestion-less error messages. Opt-in (like the descriptive scanner): the
 * caller merges this into the scan only when the flag is set. Unreadable files are
 * skipped silently.
 */
export async function scanErrorSuggestions(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, ERROR_FILE_RE);
  const violations: A11yViolation[] = [];
  for (const file of files) {
    let content: string;
    try {
      content = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    violations.push(...scanContent(file, content));
  }
  return violations;
}
