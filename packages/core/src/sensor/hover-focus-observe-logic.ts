// The pure, browser-free logic the hover/focus observer runs over raw per-trigger
// captures — kept separate from the Puppeteer glue (excluded from coverage) so
// the parts that decide what a 1.4.13 fact says are unit-tested without a browser.
// The observer hovers/focuses each candidate trigger, detects whether content was
// revealed, and measures the three properties; this module turns those raw
// captures into facts.
import { redactRouteLabel } from './facts.js';
import {
  hashText,
  type HoverTarget,
  type HoverFocusFacts,
} from './hover-focus-facts.js';

/**
 * One trigger's raw capture after the hover/focus probe, before hashing. `sig` is
 * the trigger's structural signature. `revealed` is true when hovering/focusing
 * it surfaced new content; a trigger that revealed nothing is dropped (not in
 * scope for 1.4.13). The three booleans are only meaningful when `revealed`.
 */
export interface RawHoverTarget {
  sig: string;
  via: 'hover' | 'focus';
  revealed: boolean;
  dismissable: boolean;
  hoverable: boolean;
  persistent: boolean;
}

/**
 * Build one trigger's observation, or null when the trigger revealed no content
 * (and so has nothing for 1.4.13 to say). A revealing trigger is recorded with
 * its three measured properties; identity is hashed, never stored verbatim (A8).
 */
export function buildHoverTarget(raw: RawHoverTarget): HoverTarget | null {
  if (!raw.revealed) return null;
  return {
    sigHash: hashText(raw.sig),
    via: raw.via,
    dismissable: raw.dismissable,
    hoverable: raw.hoverable,
    persistent: raw.persistent,
  };
}

/**
 * Assemble the raw hover/focus facts for one page from its probed triggers.
 * `candidatesFound` is the count of candidate triggers present before the probe;
 * the page is settled only when a candidate existed AND at least one was probed
 * (so we have a real observation to judge). A page with no candidates, or where
 * none was probed, is not-evaluated (A4).
 */
export function buildHoverFocusFacts(opts: {
  routePath: string;
  candidatesFound: number;
  anyProbed: boolean;
  targets: RawHoverTarget[];
}): HoverFocusFacts {
  const targets: HoverTarget[] = [];
  for (const raw of opts.targets) {
    const t = buildHoverTarget(raw);
    if (t) targets.push(t);
  }
  return {
    routeLabel: redactRouteLabel(opts.routePath),
    settled: opts.candidatesFound > 0 && opts.anyProbed,
    targets,
  };
}
