// A conservative DETECTOR for WCAG 2.4.6 (Headings and Labels): it surfaces
// headings and `<label>`s that ARE present but vague — they name no topic or
// purpose ("Section", "More", "Info", "Untitled"). Unlike 1.3.1 (a MISSING label)
// or axe's name checks, this is about a present-but-uninformative name, which no
// axe rule flags.
//
// This is a CANDIDATE detector, not a verdict: it emits standard `A11yViolation`s
// (wcagId `2.4.6`) that feed the semantic producer — the AI proposes a descriptive
// heading/label, the deterministic veto floor re-checks it, and a human approves.
// Tuned for LOW false positives: it flags only text whose every content word is in
// the shared VAGUE vocabulary (so a genuinely descriptive short heading passes),
// skips a heading/label that wraps child markup (its name comes from there), and
// shares ONE vocabulary with the veto floor via `../semantic/descriptive-text.js`
// so detector and gate can never drift. Opt-in, like the sensory/Markdown scanners.
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import { stripTags } from '../fixer/shared/strip-tags.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import {
  DESCRIPTIVE_TEXT_CRITERION,
  isVague,
} from '../semantic/descriptive-text.js';

/** Files whose markup/prose can carry a heading or label. */
const HEADING_FILE_RE = /\.(html?|jsx|tsx|md|markdown|mdx)$/i;

/** The axe-style rule id this detector stamps on its violations. */
export const VAGUE_HEADING_RULE = 'vague-heading-label';

/** A heading element on one line: `<h2 ...>inner</h2>`. Line-local, ReDoS-safe. */
const HEADING_RE = /<h([1-6])\b[^>]*>(.*?)<\/h\1>/i;
/** A label element on one line: `<label ...>inner</label>`. */
const LABEL_RE = /<label\b[^>]*>(.*?)<\/label>/i;
/**
 * A Markdown ATX heading: `## Topic`. The capture starts with `\S` so the
 * leading-space run `[ \t]+` and the capture can never both consume the same
 * whitespace — adjacent quantifiers over the same class are polynomial (ReDoS),
 * which CodeQL flags. The optional trailing closing-`#` run is stripped in code.
 */
const MD_HEADING_RE = /^[ \t]{0,3}#{1,6}[ \t]+(\S.*)$/;
/** Trailing whitespace — single quantifier, anchored: linear, ReDoS-safe. */
const TRAILING_WS_RE = /[ \t]+$/;
/**
 * An ATX closing sequence: a single space/tab followed by a run of `#` at EOL
 * (`## Title ##`). The leading `[ \t]` is one literal char (not quantified) and
 * `#+` is the only quantifier, over a disjoint class — no ambiguous adjacency, so
 * it is linear (ReDoS-safe). Requires the space, so a heading like `C#` is kept.
 */
const ATX_CLOSING_RE = /[ \t]#+$/;

/**
 * Extract a heading/label's inner text from one line when it is PRESENT, carries
 * no child markup, and is vague. Returns the trimmed vague text to flag, or null.
 * Child markup (`<`) in the inner means the accessible name comes from there, not
 * this text — not a 2.4.6 candidate, so it is skipped.
 */
export function detectVagueHeading(line: string): string | null {
  const html = HEADING_RE.exec(line) ?? LABEL_RE.exec(line);
  if (html) {
    const inner = html[html.length - 1];
    if (inner.includes('<')) return null; // wraps child markup → name is elsewhere
    const text = stripTags(inner).trim();
    return text && isVague(text) ? text : null;
  }
  const md = MD_HEADING_RE.exec(line);
  if (md) {
    // Drop trailing whitespace, then an optional ATX closing sequence
    // (`## Title ##` → `Title`). Both regexes use single, anchored quantifiers
    // over disjoint classes — no ambiguous adjacency, so each pass is linear
    // (ReDoS-safe). ATX_CLOSING_RE requires a space before the `#` run, so a
    // heading like `C#` is preserved.
    const text = md[1]
      .replace(TRAILING_WS_RE, '')
      .replace(ATX_CLOSING_RE, '')
      .trim();
    return text && isVague(text) ? text : null;
  }
  return null;
}

/** Scan a single file's source for vague headings/labels. */
function scanContent(file: string, content: string): A11yViolation[] {
  const lines = content.split('\n');
  const nodes: A11yNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const flagged = detectVagueHeading(lines[i]);
    if (!flagged) continue;
    nodes.push({
      html: lines[i].trim(),
      target: [`${file}:${i + 1}`],
      failureSummary: `Heading or label does not describe its topic or purpose: "${flagged}"`,
      sourceFile: file,
      sourceLine: i + 1,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: VAGUE_HEADING_RULE,
      wcagId: DESCRIPTIVE_TEXT_CRITERION,
      impact: 'moderate',
      description:
        'Headings and labels must describe the topic or purpose of the section or control',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's markup/prose files and emit a 2.4.6 violation per file that
 * contains vague headings/labels. Opt-in (like the sensory scanner): the caller
 * merges this into the scan only when the flag is set. Unreadable files are
 * skipped silently.
 */
export async function scanVagueHeadings(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, HEADING_FILE_RE);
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
