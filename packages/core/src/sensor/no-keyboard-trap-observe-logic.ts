// The pure, browser-free logic the keyboard-trap observer runs over a raw Tab
// walk — kept separate from the Puppeteer glue (excluded from coverage) so the
// parts that decide what a 2.1.2 fact says are unit-tested without a browser.
import { redactRouteLabel } from './facts.js';
import { hashText, type KeyboardTrapFacts } from './no-keyboard-trap-facts.js';

/** The raw forward-Tab walk + escape probes a page produced, before hashing. */
export interface RawKeyboardTrapObservation {
  /** The route path this page was observed at. */
  routePath: string;
  /** True when focusables were enumerated AND the Tab walk ran to its bound. */
  settled: boolean;
  /** Structural signatures of every keyboard-focusable element enumerated. */
  focusableSigs: string[];
  /** Ordered signatures focus landed on during the forward-Tab walk (bounded). */
  visitedSigs: string[];
  /** Did Shift+Tab, pressed from inside a confined subset, land focus OUTSIDE it? */
  shiftTabEscaped: boolean;
  /** Did Escape, pressed from inside a confined subset, land focus OUTSIDE it? */
  escapeKeyEscaped: boolean;
}

/**
 * Decide whether the forward-Tab walk was CONFINED to a proper subset of the
 * page's focusables — the keyboard-trap signature. Returns the distinct confined
 * signatures, or `null` when focus traversed cleanly. Pure; set membership only.
 *
 * A trap is NOT "Tab wraps back to the first element" (normal tab order loops):
 * it is focus revisiting an element (a cycle) while OTHER focusables were never
 * reached. So confinement requires BOTH that the visited set is a proper subset
 * of all focusables AND that the walk actually cycled (revisited a signature) —
 * a walk merely cut short by the press bound, with no repeat, is not a proven
 * trap and yields `null` (A4: never a false fail).
 */
export function detectConfinedCycle(
  visitedSigs: string[],
  focusableSigs: string[],
): string[] | null {
  const total = new Set(focusableSigs);
  if (total.size === 0) return null;
  const visited = new Set(visitedSigs);
  // Reached every distinct focusable → no confinement.
  if (visited.size >= total.size) return null;
  // The forward walk revisited a signature while focusables remained unreached.
  const cycled = visitedSigs.length > visited.size;
  if (!cycled) return null;
  return [...visited];
}

/** Assemble the raw keyboard-trap facts for one page from its Tab walk. */
export function buildKeyboardTrapFacts(raw: RawKeyboardTrapObservation): KeyboardTrapFacts {
  const confinedSubset = raw.settled
    ? detectConfinedCycle(raw.visitedSigs, raw.focusableSigs)
    : null;
  return {
    routeLabel: redactRouteLabel(raw.routePath),
    settled: raw.settled,
    focusableCount: raw.focusableSigs.length,
    confinement:
      confinedSubset === null
        ? null
        : {
            cycleSigHashes: confinedSubset.map(hashText),
            escapedByShiftTab: raw.shiftTabEscaped,
            escapedByEscape: raw.escapeKeyEscaped,
          },
  };
}
