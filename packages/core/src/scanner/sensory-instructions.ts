// A conservative DETECTOR for WCAG 1.3.3 (Sensory Characteristics): it surfaces
// candidate instructions that point at a UI target using only a sensory cue —
// shape, color, size, or visual position ("click the green button", "the round
// icon on the right") — with no programmatic name the instruction also gives.
//
// This is a CANDIDATE detector, not a verdict: it emits standard `A11yViolation`s
// (wcagId `1.3.3`) that feed the semantic producer — the AI proposes a reworded
// instruction, the deterministic veto floor re-checks it, and a human approves.
// So the detector is tuned for LOW false positives (a triple gate: instruction
// verb + a sensory word adjacent to a UI noun + no explicit label), accepting
// that it will miss subtly-worded cases; precision upstream, recall is a follow-up.
//
// It shares ONE sensory vocabulary with the veto floor via `@a11y-fixer/core/
// semantic` (relative import — both are pure core modules), so the two can never
// drift. Opt-in (like the Markdown/component scanners): the caller merges its
// output into the scan only when asked.
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import { stripTags } from '../fixer/shared/strip-tags.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  SENSORY_WORDS,
  UI_NOUNS,
  INSTRUCTION_VERBS,
} from '../semantic/sensory-characteristics.js';

/** Text-bearing files whose visible prose can carry user instructions. */
const SENSORY_FILE_RE = /\.(html?|md|markdown|mdx)$/i;

/** The axe-style rule id this detector stamps on its violations. */
export const SENSORY_INSTRUCTION_RULE = 'sensory-instruction';

/** Lowercase alphanumeric word tokens (mirrors the shared `tokens` splitter). */
function wordTokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Stopwords allowed BETWEEN a sensory word and the UI noun it modifies. */
const CONNECTORS: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'on', 'in', 'at', 'to', 'of', 'is', 'and',
]);

/**
 * Does a sensory word modify a UI noun in this token list — "green button",
 * "button on the right" — with only connector words between them? Window of 3
 * each side keeps the modification local (not a distant, unrelated sensory word).
 */
function hasSensoryModifiedTarget(toks: string[]): boolean {
  for (let i = 0; i < toks.length; i++) {
    if (!UI_NOUNS.has(toks[i])) continue;
    const lo = Math.max(0, i - 3);
    const hi = Math.min(toks.length - 1, i + 3);
    for (let j = lo; j <= hi; j++) {
      if (j === i || !SENSORY_WORDS.has(toks[j])) continue;
      const [a, b] = j < i ? [j, i] : [i, j];
      let onlyConnectors = true;
      for (let k = a + 1; k < b; k++) {
        if (!CONNECTORS.has(toks[k])) {
          onlyConnectors = false;
          break;
        }
      }
      if (onlyConnectors) return true;
    }
  }
  return false;
}

/**
 * True when the text already gives a programmatic identifier for its target — a
 * quoted label (`"Save"`), or a labeling word (`labeled`, `named`, `called`,
 * `titled`, `aria-label`). Such an instruction is NOT a 1.3.3 failure, so a
 * candidate carrying one is dropped. Quote match is linear (a literal quote, a
 * bounded non-quote run, a closing quote) — ReDoS-safe on untrusted input.
 */
function hasExplicitLabel(text: string): boolean {
  if (/"[^"]{2,}"|'[^']{2,}'/.test(text)) return true;
  return /\b(labell?ed|named|called|titled|aria-label)\b/i.test(text);
}

/**
 * Inspect one line's visible text for a sensory-only instruction. Returns the
 * trimmed instruction text to flag, or null. The triple gate — an instruction
 * verb, a sensory word modifying a UI noun, and no explicit label — keeps the
 * false-positive rate low.
 */
export function detectSensoryInstruction(lineHtml: string): string | null {
  const text = stripTags(lineHtml);
  if (!text) return null;
  if (hasExplicitLabel(text)) return null;
  const toks = wordTokens(text);
  if (!toks.some(t => INSTRUCTION_VERBS.has(t))) return null;
  if (!hasSensoryModifiedTarget(toks)) return null;
  return text;
}

/** Scan a single file's source for sensory-only instructions. */
function scanContent(file: string, content: string): A11yViolation[] {
  const lines = content.split('\n');
  const nodes: A11yNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const flagged = detectSensoryInstruction(lines[i]);
    if (!flagged) continue;
    nodes.push({
      html: lines[i].trim(),
      target: [`${file}:${i + 1}`],
      failureSummary: `Instruction relies on sensory characteristics: "${flagged}"`,
      sourceFile: file,
      sourceLine: i + 1,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: SENSORY_INSTRUCTION_RULE,
      wcagId: SENSORY_CHARACTERISTICS_CRITERION,
      impact: 'moderate',
      description:
        'Instructions must not rely solely on sensory characteristics such as shape, color, size, or visual location',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/sensory-characteristics.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's text-bearing files and emit a 1.3.3 violation per file that
 * contains sensory-only instructions. Opt-in: callers merge this into the scan
 * only when the sensory flag is set. Unreadable files are skipped silently.
 */
export async function scanSensoryInstructions(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, SENSORY_FILE_RE);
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
