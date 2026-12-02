// The pure, browser-free logic the focus-visible observer runs over raw page
// snapshots — kept separate from the Puppeteer glue (excluded from coverage) so
// the parts that decide what a 2.4.7 fact says are unit-tested without a browser.
import { redactRouteLabel } from './facts.js';
import {
  hashText,
  hasVisibleIndicatorDelta,
  type FocusStyleProps,
  type FocusTarget,
  type FocusVisibleFacts,
} from './focus-visible-facts.js';

/** One keyboard-focusable element captured in the page, before hashing. */
export interface RawFocusTarget {
  /** Structural signature (tag|role|name|text) — hashed into the fact. */
  sig: string;
  /** Computed style while NOT focused. */
  unfocused: FocusStyleProps;
  /** Computed style while focused (reached via keyboard Tab, so `:focus-visible` applies). */
  focused: FocusStyleProps;
}

/** Build one target's fact: hash its identity, decide whether an indicator showed. */
export function buildFocusTarget(raw: RawFocusTarget): FocusTarget {
  return {
    sigHash: hashText(raw.sig),
    hasIndicator: hasVisibleIndicatorDelta(raw.unfocused, raw.focused),
  };
}

/** Assemble the raw focus-visible facts for one page from its captured targets. */
export function buildFocusVisibleFacts(opts: {
  routePath: string;
  settled: boolean;
  targets: RawFocusTarget[];
}): FocusVisibleFacts {
  return {
    routeLabel: redactRouteLabel(opts.routePath),
    settled: opts.settled,
    targets: opts.targets.map(buildFocusTarget),
  };
}
