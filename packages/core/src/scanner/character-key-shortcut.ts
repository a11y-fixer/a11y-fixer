// A conservative DETECTOR for WCAG 2.1.4 (Character Key Shortcuts): it surfaces
// keyboard shortcut handlers bound to a SINGLE character key (a letter, number,
// punctuation or symbol) with NO Ctrl/Alt/Meta modifier. Such a shortcut traps
// speech-input and switch users unless the app lets them turn it off, remap it,
// or limit it to component focus. No axe / `jsx-a11y` rule flags this.
//
// This is a CANDIDATE detector, not a verdict: a static scan cannot prove that
// an app-wide disable/remap control is ABSENT, so every match is emitted as a
// standard `A11yViolation` (wcagId `2.1.4`) with no fixer registered — the fixer
// registry then routes it straight to the `human-flagged` bucket for a person to
// confirm. Tuned for LOW false positives: a line must look like a key handler,
// compare a key to a single-character literal (named keys like `'Enter'` are
// multi-char and excluded by construction), and carry no modifier guard. Opt-in,
// like the error-suggestion/sensory/descriptive scanners.
//
// All regexes are line-local with no adjacent quantifiers over the same class
// (CodeQL `js/polynomial-redos`).
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';

/** Source files that can carry a keyboard event handler. */
const SHORTCUT_FILE_RE = /\.(html?|jsx|tsx|js|mjs|ts)$/i;

/** The axe-style rule id this detector stamps on its violations. */
export const CHARACTER_KEY_SHORTCUT_RULE = 'character-key-shortcut';

/** The WCAG success criterion this detector reports. */
const CHARACTER_KEY_SHORTCUT_CRITERION = '2.1.4';

/**
 * The line looks like a keyboard event handler: a JSX `onKeyDown|onKeyPress|
 * onKeyUp` attribute, a DOM `addEventListener('keydown'|'keypress'|'keyup', …)`,
 * or a `.onkeydown|.onkeypress|.onkeyup =` property assignment. ReDoS-safe.
 */
const KEY_HANDLER_RE =
  /\bon[Kk]ey(?:Down|Press|Up|down|press|up)\b|addEventListener\(\s*['"]key(?:down|press|up)['"]/;

/**
 * A key compared against a single-character string literal: `e.key === 's'`,
 * `event.code == '/'`. The literal captures exactly ONE character, so named
 * keys (`'Enter'`, `'Escape'`, `'ArrowUp'`) never match. ReDoS-safe (no
 * adjacent quantifiers over the same class).
 */
const KEY_COMPARE_RE = /\.(?:key|code)\s*===?\s*['"](.)['"]/;

/**
 * A numeric key comparison: `e.keyCode === 83` / `e.which == 65`. Paired with a
 * printable-key code range check in `isPrintableKeyCode`. ReDoS-safe.
 */
const KEYCODE_COMPARE_RE = /\.(?:keyCode|which)\s*===?\s*(\d{1,3})\b/;

/** A modifier guard exempts the shortcut from 2.1.4. ReDoS-safe. */
const MODIFIER_RE = /\b(?:ctrlKey|metaKey|altKey)\b/;

/** `keyCode`/`which` values for printable keys: 0-9, A-Z, and common punctuation. */
function isPrintableKeyCode(code: number): boolean {
  if (code >= 48 && code <= 57) return true; // 0-9
  if (code >= 65 && code <= 90) return true; // A-Z
  if (code >= 186 && code <= 192) return true; // ;=,-./`
  if (code >= 219 && code <= 222) return true; // [\]'
  return false;
}

/**
 * Inspect one line for a single-character keyboard shortcut handler without a
 * modifier. Returns the matched key (the character literal, or `code:<n>` for a
 * numeric match) to flag, or null. Line-local and ReDoS-safe.
 */
export function detectKeyShortcut(line: string): string | null {
  if (!KEY_HANDLER_RE.test(line)) return null;
  if (MODIFIER_RE.test(line)) return null; // modifier-gated → exempt
  const literal = KEY_COMPARE_RE.exec(line);
  if (literal) return literal[1];
  const numeric = KEYCODE_COMPARE_RE.exec(line);
  if (numeric && isPrintableKeyCode(Number(numeric[1]))) return `code:${numeric[1]}`;
  return null;
}

/** Scan a single file's source for single-character key shortcut handlers. */
function scanContent(file: string, content: string): A11yViolation[] {
  const lines = content.split('\n');
  const nodes: A11yNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const key = detectKeyShortcut(lines[i]);
    if (!key) continue;
    nodes.push({
      html: lines[i].trim(),
      target: [`${file}:${i + 1}`],
      failureSummary: `Single-character key shortcut ("${key}") with no modifier — provide a way to turn it off, remap it, or limit it to component focus (WCAG 2.1.4)`,
      sourceFile: file,
      sourceLine: i + 1,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: CHARACTER_KEY_SHORTCUT_RULE,
      wcagId: CHARACTER_KEY_SHORTCUT_CRITERION,
      impact: 'serious',
      description:
        'A keyboard shortcut using only a single character key (letter, number, punctuation, or symbol) must be turnable off, remappable, or active only on component focus',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's source files and emit a 2.1.4 violation per file that binds a
 * single-character key shortcut without a modifier. Opt-in (like the
 * error-suggestion/sensory/descriptive scanners): the caller merges this into the
 * scan only when the flag is set. Unreadable files are skipped silently.
 */
export async function scanCharacterKeyShortcuts(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, SHORTCUT_FILE_RE);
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
