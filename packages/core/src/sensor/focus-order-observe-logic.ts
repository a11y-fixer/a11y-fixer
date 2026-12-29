// The pure, browser-free logic the focus-order observer runs over raw page
// snapshots — kept separate from the Puppeteer glue (excluded from coverage) so
// the parts that decide what a 2.4.3 fact says are unit-tested without a browser.
import { redactRouteLabel } from './facts.js';
import { hashText, type FocusOrderTarget, type FocusOrderFacts } from './focus-order-facts.js';

/** One keyboard-focusable element captured in the page, in tab order, pre-hash. */
export interface RawFocusOrderTarget {
  /** Structural signature (tag|role|name|text) — hashed into the fact. */
  sig: string;
  /** Bounding-box geometry from `getBoundingClientRect` at a fixed viewport. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Build one target's fact: hash its identity, round its geometry (A5). */
export function buildFocusOrderTarget(raw: RawFocusOrderTarget): FocusOrderTarget {
  return {
    sigHash: hashText(raw.sig),
    x: Math.round(raw.x),
    y: Math.round(raw.y),
    width: Math.round(raw.width),
    height: Math.round(raw.height),
  };
}

/**
 * Assemble the raw focus-order facts for one page from its captured targets,
 * preserving tab order (the signal). The route is redacted (A8).
 */
export function buildFocusOrderFacts(opts: {
  routePath: string;
  settled: boolean;
  targets: RawFocusOrderTarget[];
}): FocusOrderFacts {
  return {
    routeLabel: redactRouteLabel(opts.routePath),
    settled: opts.settled,
    targets: opts.targets.map(buildFocusOrderTarget),
  };
}
