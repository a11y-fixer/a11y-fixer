// The pure, browser-free logic the non-text-contrast observer runs over raw page
// snapshots — kept separate from the Puppeteer glue (excluded from coverage) so
// the parts that decide what a 1.4.11 fact says are unit-tested without a
// browser. The observer measures distinguishing/adjacent color PAIRS; this module
// turns each pair into a contrast ratio and a pass/fail-per-element boolean.
import { redactRouteLabel } from './facts.js';
import { contrastRatio, parseColor } from '../fixer/rule-based/contrast-math.js';
import {
  hashText,
  meetsThreshold,
  type NonTextTargetKind,
  type NonTextTarget,
  type NonTextContrastFacts,
} from './non-text-contrast-facts.js';

/**
 * One measured element captured in the page, before hashing. `foreground` is the
 * element's distinguishing color (border/outline/fill/stroke) and `adjacent` is
 * the color it must stand out against — both as computed-style color strings.
 */
export interface RawNonTextTarget {
  /** Structural signature (tag|role|name) — hashed into the fact. */
  sig: string;
  kind: NonTextTargetKind;
  foreground: string;
  adjacent: string;
}

/**
 * Build one target's fact, or null when it can't be confidently measured. We
 * EXCLUDE (never fail) an element whose foreground or adjacent color is
 * unparseable (keyword/gradient/image) or semi-transparent (alpha < 1) — without
 * the real composited color we'd be guessing, and a guessed fail cries wolf.
 */
export function buildNonTextTarget(raw: RawNonTextTarget): NonTextTarget | null {
  const fg = parseColor(raw.foreground);
  const bg = parseColor(raw.adjacent);
  if (!fg || !bg) return null;
  if (fg.alpha < 1 || bg.alpha < 1) return null;
  const ratio = Math.round(contrastRatio(fg.rgb, bg.rgb) * 100) / 100;
  return {
    sigHash: hashText(raw.sig),
    kind: raw.kind,
    ratio,
    meets: meetsThreshold(ratio),
  };
}

/** Assemble the raw non-text-contrast facts for one page from its captured targets. */
export function buildNonTextContrastFacts(opts: {
  routePath: string;
  settled: boolean;
  targets: RawNonTextTarget[];
}): NonTextContrastFacts {
  const targets: NonTextTarget[] = [];
  for (const raw of opts.targets) {
    const t = buildNonTextTarget(raw);
    if (t) targets.push(t);
  }
  return {
    routeLabel: redactRouteLabel(opts.routePath),
    settled: opts.settled,
    targets,
  };
}
