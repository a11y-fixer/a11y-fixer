// Pure runtime-sensor surface — the facts/judge/discovery pieces with NO browser
// (puppeteer) dependency, published as the `@a11y-fixer/core/sensor` subpath so a
// consumer (the backend's sensor-derive) can import the judge WITHOUT dragging in
// the main barrel's component scanner (Vue compiler + optional template engines
// that a server bundle can't resolve). The browser observer stays on the main
// barrel for the Action only.
export {
  hashText,
  hashContent,
  normalizeText,
  redactRouteLabel,
  canonicalizeFacts,
  liveRegionTextChanged,
  EMPTY_TEXT_HASH,
} from './facts.js';
export type { RegionFingerprint, RouteChangeFacts } from './facts.js';
export { judgeObservation } from './judge.js';
export type { Observation } from './judge.js';
export {
  hasVisibleIndicatorDelta,
  canonicalizeFocusVisibleFacts,
} from './focus-visible-facts.js';
export type {
  FocusStyleProps,
  FocusTarget,
  FocusVisibleFacts,
} from './focus-visible-facts.js';
export { judgeFocusVisible } from './focus-visible-judge.js';
export type { FocusVisibleObservation as FocusVisibleVerdict } from './focus-visible-judge.js';
export { canonicalizeKeyboardTrapFacts } from './no-keyboard-trap-facts.js';
export type {
  KeyboardTrapConfinement,
  KeyboardTrapFacts,
} from './no-keyboard-trap-facts.js';
export { judgeKeyboardTrap } from './no-keyboard-trap-judge.js';
export type { KeyboardTrapObservation as KeyboardTrapVerdict } from './no-keyboard-trap-judge.js';
export {
  countFocusOrderRegressions,
  canonicalizeFocusOrderFacts,
  verticalCenter,
  FOCUS_ORDER_BAND,
  FOCUS_ORDER_TOLERANCE,
} from './focus-order-facts.js';
export type { FocusOrderTarget, FocusOrderFacts } from './focus-order-facts.js';
export { judgeFocusOrder } from './focus-order-judge.js';
export type { FocusOrderObservation as FocusOrderVerdict } from './focus-order-judge.js';
export {
  meetsThreshold,
  canonicalizeNonTextContrastFacts,
  NON_TEXT_CONTRAST_THRESHOLD,
} from './non-text-contrast-facts.js';
export type {
  NonTextTargetKind,
  NonTextTarget,
  NonTextContrastFacts,
} from './non-text-contrast-facts.js';
export { judgeNonTextContrast } from './non-text-contrast-judge.js';
export type { NonTextContrastObservation as NonTextContrastVerdict } from './non-text-contrast-judge.js';
export { canonicalizeErrorIdentificationFacts } from './error-identification-facts.js';
export type {
  ErrorFormObservation,
  ErrorIdentificationFacts,
} from './error-identification-facts.js';
export { judgeErrorIdentification } from './error-identification-judge.js';
export type { ErrorIdentificationObservation as ErrorIdentificationVerdict } from './error-identification-judge.js';
export { canonicalizeHoverFocusFacts } from './hover-focus-facts.js';
export type { HoverTarget, HoverFocusFacts } from './hover-focus-facts.js';
export { judgeHoverFocus } from './hover-focus-judge.js';
export type { HoverFocusObservation as HoverFocusVerdict } from './hover-focus-judge.js';
export { NextAppRouterDiscovery, resolveFlowName } from './route-discovery.js';
export type { RouteDiscovery, DiscoveredRoute } from './route-discovery.js';
