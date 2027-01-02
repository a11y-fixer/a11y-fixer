export type { Detector, DetectorOptions, A11yViolation, A11yNode, PdfRef } from './detector/index.js';
export { AxeDetector } from './detector/axe.js';

export type { SourceMapper, SourceLocation } from './mapper/index.js';
export { ReactJSXMapper } from './mapper/react-jsx.js';
export { HtmlMapper } from './mapper/html.js';
export { locateElementInHtml } from './mapper/html-locate.js';
export type { HtmlPosition } from './mapper/html-locate.js';

export type { Fixer, FixResult, FixerBucket } from './fixer/index.js';
export { dedupeFixFiles } from './fixer/index.js';
export { FixerRegistry } from './fixer/registry.js';
export { registerCoreFixers, buildCoreRegistry } from './fixer/defaults.js';
export type { CoreFixerOptions } from './fixer/defaults.js';

export { addAttributeToElement } from './fixer/shared/apply-attribute.js';
export { canonicalizeLangTag } from './fixer/shared/lang-tag.js';
export { detectLangFromSource } from './fixer/shared/detect-lang.js';

export { EslintRunner } from './runners/eslint-runner.js';
export { HtmlFileRunner } from './runners/html-runner.js';
export { PuppeteerRunner } from './runners/puppeteer-runner.js';
export { scanSource } from './runners/scan-source.js';
export type { ScanSourceOptions } from './runners/scan-source.js';
export { WCAG_TO_ESLINT, ESLINT_TO_WCAG, AUTO_FIXABLE_RULES } from './runners/wcag-eslint-map.js';

// Runtime sensor (Phase 2 — WCAG 4.1.3 SPA route-change). The pure facts/judge/
// discovery pieces carry no browser dependency (the backend imports the judge);
// the observer reuses the shared puppeteer loader.
export {
  hashText,
  hashContent,
  normalizeText,
  redactRouteLabel,
  canonicalizeFacts,
  liveRegionTextChanged,
  EMPTY_TEXT_HASH,
} from './sensor/facts.js';
export type { RegionFingerprint, RouteChangeFacts } from './sensor/facts.js';
export { judgeObservation } from './sensor/judge.js';
export type { Observation } from './sensor/judge.js';
export { judgeFocusVisible } from './sensor/focus-visible-judge.js';
export { judgeKeyboardTrap } from './sensor/no-keyboard-trap-judge.js';
export { judgeFocusOrder } from './sensor/focus-order-judge.js';
export { judgeNonTextContrast } from './sensor/non-text-contrast-judge.js';
export { judgeErrorIdentification } from './sensor/error-identification-judge.js';
export { judgeHoverFocus } from './sensor/hover-focus-judge.js';
export {
  NextAppRouterDiscovery,
  resolveFlowName,
} from './sensor/route-discovery.js';
export type { RouteDiscovery, DiscoveredRoute } from './sensor/route-discovery.js';
export { runRouteSensor } from './sensor/observer.js';
export type { RunSensorOptions, SensorObservation } from './sensor/observer.js';
export { runFocusVisibleSensor } from './sensor/observer-focus-visible.js';
export type {
  RunFocusVisibleSensorOptions,
  FocusVisibleObservation,
} from './sensor/observer-focus-visible.js';
export { runKeyboardTrapSensor } from './sensor/observer-no-keyboard-trap.js';
export type {
  RunKeyboardTrapSensorOptions,
  KeyboardTrapObservation,
} from './sensor/observer-no-keyboard-trap.js';
export { runFocusOrderSensor } from './sensor/observer-focus-order.js';
export type {
  RunFocusOrderSensorOptions,
  FocusOrderObservation,
} from './sensor/observer-focus-order.js';
export { runNonTextContrastSensor } from './sensor/observer-non-text-contrast.js';
export type {
  RunNonTextContrastSensorOptions,
  NonTextContrastObservation,
} from './sensor/observer-non-text-contrast.js';
export { runErrorIdentificationSensor } from './sensor/observer-error-identification.js';
export type {
  RunErrorIdentificationSensorOptions,
  ErrorIdentificationObservation,
} from './sensor/observer-error-identification.js';
export { runHoverFocusSensor } from './sensor/observer-hover-focus.js';
export type {
  RunHoverFocusSensorOptions,
  HoverFocusObservation,
} from './sensor/observer-hover-focus.js';

export {
  SUCCESS_CRITERIA,
  SECTION_508_INCORPORATION,
  getSuccessCriterion,
  isKnownCriterion,
  criteriaWithAutomatedCoverage,
} from './wcag/catalog.js';
export type {
  SuccessCriterion,
  SuccessCriterionMeta,
  ConformanceLevel,
  WcagVersion,
} from './wcag/catalog.js';

export { EslintFixer } from './fixer/rule-based/eslint-fixer.js';
export { HtmlLangFixer } from './fixer/rule-based/html-lang.js';
export { ColorContrastFixer, parseContrastFailure } from './fixer/rule-based/color-contrast.js';
export { TabindexFixer, normalizeTabindex } from './fixer/rule-based/tabindex.js';
export { MetaRefreshFixer, isPureTimedRefresh, removeTimedMetaRefresh } from './fixer/rule-based/meta-refresh.js';
export { HtmlXmlLangMismatchFixer, primarySubtag } from './fixer/rule-based/html-xml-lang-mismatch.js';
export { MarkdownHeadingOrderFixer } from './fixer/rule-based/markdown-heading-order.js';
export { MarkdownTableHeaderFixer } from './fixer/rule-based/markdown-table-header.js';
export { AriaAllowedAttrFixer, offendingAriaAttrs } from './fixer/rule-based/aria-allowed-attr.js';
export { LinkInTextBlockFixer, addUnderlineToLink } from './fixer/rule-based/link-in-text-block.js';
export { DefinitionListFixer, fixDefinitionList, fixDlItem } from './fixer/rule-based/definition-list.js';
export { ValidLangFixer, canonicalizeLangOnLine } from './fixer/rule-based/valid-lang.js';
export { AutoplayAudioFixer, removeAutoplay } from './fixer/rule-based/no-autoplay-audio.js';
export { ServerSideImageMapFixer, removeIsMap } from './fixer/rule-based/server-side-image-map.js';
export { AriaRolesFixer, removeRole } from './fixer/rule-based/aria-roles.js';
export { PresentationRoleConflictFixer, removePresentationRole } from './fixer/rule-based/presentation-role-conflict.js';
export { ScopeAttrValidFixer, normalizeScope, fixScopeOnLine } from './fixer/rule-based/scope-attr-valid.js';
export { AriaDeprecatedRoleFixer, replacementRole, fixDeprecatedRoleOnLine } from './fixer/rule-based/aria-deprecated-role.js';
export { ImageRedundantAltFixer, emptyRedundantAlt } from './fixer/rule-based/image-redundant-alt.js';
export { AriaAllowedRoleFixer, removeAllowedRole } from './fixer/rule-based/aria-allowed-role.js';
export { AriaRoledescriptionFixer, removeRoledescription } from './fixer/rule-based/aria-roledescription.js';
export { AriaBrailleLabelEquivalentFixer, removeDanglingBrailleLabel } from './fixer/rule-based/aria-braillelabel-equivalent.js';
export { AriaBrailleRoledescriptionEquivalentFixer, removeDanglingBrailleRoledescription } from './fixer/rule-based/aria-brailleroledescription-equivalent.js';
export { AriaValidAttrFixer } from './fixer/rule-based/aria-valid-attr.js';
export { AriaConditionalAttrFixer } from './fixer/rule-based/aria-conditional-attr.js';
export { AriaValidAttrValueFixer, normalizeAriaValueOnLine } from './fixer/rule-based/aria-valid-attr-value.js';
export { TableDuplicateNameFixer, removeDuplicateTableSummary } from './fixer/rule-based/table-duplicate-name.js';
export { TdHeadersAttrFixer, removeBrokenHeaders } from './fixer/rule-based/td-headers-attr.js';
export { MetaRefreshNoExceptionsFixer } from './fixer/rule-based/meta-refresh-no-exceptions.js';
export { readAttr, removeAttribute, removeNamedAttrs } from './fixer/shared/attrs.js';
export { setElementText } from './fixer/shared/html-edit.js';
export { editRecordedLine } from './fixer/shared/line-edit.js';
export type { LineEdit } from './fixer/shared/line-edit.js';

export { scanMarkdown, scanContent, collectMarkdownHeadings, GENERIC_LINK_PATTERNS } from './scanner/markdown.js';
export type { MarkdownHeading } from './scanner/markdown.js';
export { scanComponents, maskNonTemplate } from './scanner/components/index.js';
export { scanSensoryInstructions, detectSensoryInstruction, SENSORY_INSTRUCTION_RULE } from './scanner/sensory-instructions.js';
export { scanVagueHeadings, detectVagueHeading, VAGUE_HEADING_RULE } from './scanner/vague-headings.js';
export { scanErrorSuggestions, detectErrorMessage, ERROR_SUGGESTION_RULE } from './scanner/error-suggestion.js';
export { scanImagesOfText, detectImageOfText, IMAGES_OF_TEXT_RULE } from './scanner/images-of-text.js';
export { scanFakeTableCaptions, FAKE_TABLE_CAPTION_RULE } from './scanner/fake-table-caption.js';
export { scanCharacterKeyShortcuts, detectKeyShortcut, CHARACTER_KEY_SHORTCUT_RULE } from './scanner/character-key-shortcut.js';
export { stripTags } from './fixer/shared/strip-tags.js';
export { scanHtmlContent } from './runners/render-locate.js';
export {
  sanitizeInlineLabel,
  locateAtColumn,
  writeReplacement,
  rewriteLine,
} from './fixer/markdown-source.js';
export type { Located } from './fixer/markdown-source.js';

export { PullRequestBuilder } from './pr/pull-request-builder.js';
export type { PROptions, PRResult } from './pr/pull-request-builder.js';

export {
  nodeKey,
  fingerprintKey,
  fingerprintViolations,
  loadBaseline,
  buildBaseline,
  saveBaseline,
  diffAgainstBaseline,
} from './baseline/index.js';
export type { Baseline, BaselineDiff } from './baseline/index.js';
