// A conservative DETECTOR for WCAG 2.4.9 (Link Purpose — Link Only, Level AAA):
// it surfaces links whose visible text does not convey the link's purpose FROM
// THE TEXT ALONE — empty, generic ("click here", "read more"), or a bare URL
// repeated as its own text. 2.4.9 is the stricter AAA sibling of 2.4.4 (Link
// Purpose In Context): where 2.4.4 lets surrounding text disambiguate, 2.4.9 does
// not, so these same non-descriptive links must be flagged on their own.
//
// This is a CANDIDATE detector, not a verdict: it emits standard `A11yViolation`s
// (wcagId `2.4.9`) that feed the semantic producer — the AI proposes a
// self-describing link text, the deterministic veto floor re-checks it (dropping
// the empty-context step), and a human approves. The AAA claim is below the
// warranty floor (the warranty is A/AA only). Shares ONE generic-text vocabulary
// with the veto floor via `../scanner/markdown.js`'s `GENERIC_LINK_PATTERNS` so
// detector and gate can never drift. Opt-in, like the sensory/headings scanners.
import { readFile } from 'node:fs/promises';
import { collectFiles } from '../mapper/walk-files.js';
import type { A11yViolation, A11yNode } from '../detector/index.js';
import { GENERIC_LINK_PATTERNS } from './markdown.js';

/** Files whose markup/prose can carry a link. */
const LINK_FILE_RE = /\.(html?|jsx|tsx|md|markdown|mdx)$/i;

/** The axe-style rule id this detector stamps on its violations. */
export const LINK_ONLY_PURPOSE_RULE = 'link-only-purpose';

/**
 * A link on one line, in HTML (`<a ...>text</a>`) or Markdown (`[text](url)`)
 * form. Both are line-local with a single lazy/negated-class capture — linear,
 * ReDoS-safe on untrusted source.
 */
const HTML_LINK_RE = /<a\b[^>]*>(.*?)<\/a>/i;
const HTML_HREF_RE = /href=["']([^"']*)["']/i;
const MD_LINK_RE = /\[([^\]]*)\]\(([^)\s]+)/;

/** Empty, generic, or a bare URL repeated as its own visible text — unclear alone. */
function isNonDescriptive(text: string, href: string): boolean {
  if (text === '') return true;
  if (GENERIC_LINK_PATTERNS.test(text)) return true;
  if (text === href && /^(https?:\/\/|www\.)/i.test(text)) return true;
  return false;
}

/**
 * Extract the first link on a line and return its visible text when that text is
 * non-descriptive on its own, else null. HTML is tried first; a link that wraps
 * child markup (`<` inside the text) takes its name from there and is skipped.
 */
export function detectNonDescriptiveLink(line: string): string | null {
  const html = HTML_LINK_RE.exec(line);
  if (html) {
    const inner = html[1];
    if (inner.includes('<')) return null; // wraps child markup → name is elsewhere
    const text = inner.trim();
    const href = HTML_HREF_RE.exec(html[0])?.[1]?.trim() ?? '';
    return isNonDescriptive(text, href) ? text : null;
  }
  const md = MD_LINK_RE.exec(line);
  if (md) {
    const text = md[1].trim();
    const href = md[2].trim();
    return isNonDescriptive(text, href) ? text : null;
  }
  return null;
}

/** Scan a single file's source for links that are non-descriptive on their own. */
function scanContent(file: string, content: string): A11yViolation[] {
  const lines = content.split('\n');
  const nodes: A11yNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const flagged = detectNonDescriptiveLink(lines[i]);
    if (flagged === null) continue;
    nodes.push({
      html: lines[i].trim(),
      target: [`${file}:${i + 1}`],
      failureSummary: `Link purpose is not clear from the link text alone: "${flagged || '(empty)'}"`,
      sourceFile: file,
      sourceLine: i + 1,
      sourceColumn: 1,
    });
  }
  if (nodes.length === 0) return [];
  return [
    {
      id: LINK_ONLY_PURPOSE_RULE,
      wcagId: '2.4.9',
      impact: 'minor',
      description: 'Link text must describe the link purpose without relying on surrounding context',
      helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-link-only.html',
      nodes,
    },
  ];
}

/**
 * Walk the repo's markup/prose files and emit a 2.4.9 violation per file that
 * contains links whose purpose is unclear from the text alone. Opt-in (like the
 * headings/sensory scanners): the caller merges this in only when the flag is set.
 * Unreadable files are skipped silently.
 */
export async function scanLinkPurposeLinkOnly(rootDir: string): Promise<A11yViolation[]> {
  const files = await collectFiles(rootDir, LINK_FILE_RE);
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
