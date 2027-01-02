import { FixerRegistry } from './registry.js';
import { EslintFixer } from './rule-based/eslint-fixer.js';
import { HtmlLangFixer } from './rule-based/html-lang.js';
import { HtmlLangValidFixer } from './rule-based/html-lang-valid.js';
import { HtmlXmlLangMismatchFixer } from './rule-based/html-xml-lang-mismatch.js';
import { HeadingOrderFixer } from './rule-based/heading-order.js';
import { MarkdownHeadingOrderFixer } from './rule-based/markdown-heading-order.js';
import { MarkdownTableHeaderFixer } from './rule-based/markdown-table-header.js';
import { MetaViewportFixer } from './rule-based/meta-viewport.js';
import { MetaViewportLargeFixer } from './rule-based/meta-viewport-large.js';
import { ColorContrastFixer } from './rule-based/color-contrast.js';
import { TabindexFixer } from './rule-based/tabindex.js';
import { MetaRefreshFixer } from './rule-based/meta-refresh.js';
import { ScrollableRegionFocusableFixer } from './rule-based/scrollable-region-focusable.js';
import { AriaHiddenBodyFixer } from './rule-based/aria-hidden-body.js';
import { DocumentTitleFixer } from './rule-based/document-title.js';
import { BlinkMarqueeFixer } from './rule-based/blink-marquee.js';
import { AriaHiddenFocusFixer } from './rule-based/aria-hidden-focus.js';
import { FrameTitleFixer } from './rule-based/frame-title.js';
import { ListFixer } from './rule-based/list.js';
import { DefinitionListFixer } from './rule-based/definition-list.js';
import { AriaAllowedAttrFixer } from './rule-based/aria-allowed-attr.js';
import { LinkInTextBlockFixer } from './rule-based/link-in-text-block.js';
import { LabelFixer } from './rule-based/label.js';
import { InputImageAltFixer } from './rule-based/input-image-alt.js';
import { ImageAltFixer } from './rule-based/image-alt.js';
import { ValidLangFixer } from './rule-based/valid-lang.js';
import { AutoplayAudioFixer } from './rule-based/no-autoplay-audio.js';
import { ServerSideImageMapFixer } from './rule-based/server-side-image-map.js';
import { AriaRolesFixer } from './rule-based/aria-roles.js';
import { PresentationRoleConflictFixer } from './rule-based/presentation-role-conflict.js';
import { ScopeAttrValidFixer } from './rule-based/scope-attr-valid.js';
import { AriaDeprecatedRoleFixer } from './rule-based/aria-deprecated-role.js';
import { ImageRedundantAltFixer } from './rule-based/image-redundant-alt.js';
import { AriaAllowedRoleFixer } from './rule-based/aria-allowed-role.js';
import { AriaRoledescriptionFixer } from './rule-based/aria-roledescription.js';
import { AriaBrailleLabelEquivalentFixer } from './rule-based/aria-braillelabel-equivalent.js';
import { AriaBrailleRoledescriptionEquivalentFixer } from './rule-based/aria-brailleroledescription-equivalent.js';
import { AriaValidAttrFixer } from './rule-based/aria-valid-attr.js';
import { AriaConditionalAttrFixer } from './rule-based/aria-conditional-attr.js';
import { AriaValidAttrValueFixer } from './rule-based/aria-valid-attr-value.js';
import { TableDuplicateNameFixer } from './rule-based/table-duplicate-name.js';
import { TdHeadersAttrFixer } from './rule-based/td-headers-attr.js';
import { ThHasDataCellsFixer } from './rule-based/th-has-data-cells.js';
import { FakeTableCaptionFixer } from './rule-based/fake-table-caption.js';
import { MetaRefreshNoExceptionsFixer } from './rule-based/meta-refresh-no-exceptions.js';
import { AvoidInlineSpacingFixer } from './rule-based/avoid-inline-spacing.js';
import { AccesskeysFixer } from './rule-based/accesskeys.js';
import { BypassBlocksFixer } from './rule-based/bypass-blocks.js';
import { AutocompleteValidFixer } from './rule-based/autocomplete-valid.js';
import { FrameTitleUniqueFixer } from './rule-based/frame-title-unique.js';
import { EmptyHeadingFixer } from './rule-based/empty-heading.js';
import { LabelInNameFixer } from './rule-based/label-in-name.js';
import { DuplicateIdFixer } from './rule-based/duplicate-id.js';
import { LandmarkOneMainFixer } from './rule-based/landmark-one-main.js';
import { LandmarkUniqueFixer } from './rule-based/landmark-unique.js';
import { RegionFixer } from './rule-based/region.js';
import { VideoCaptionFixer } from './rule-based/video-caption.js';

/** WCAG ids whose ESLint rules eslint-plugin-jsx-a11y can auto-fix with --fix. */
const ESLINT_FIXABLE_WCAG_IDS = ['3.1.1', '4.1.2', '1.3.1', '2.4.6', '2.4.4'];

/**
 * Registers the deterministic (rule-based) fixers into an existing registry.
 *
 * Kept as a mutating helper so the paid `@a11y-fixer/ai` package can register
 * its AI-assisted fixers *first* and then call this to append the rule-based
 * ones: with canFix-based dispatch, an AI fixer claims the axe rules
 * (button-name, label, …) that share a WCAG id with an ESLint rule before the
 * generic EslintFixer — whose canFix only matches jsx-a11y/ ids anyway. Keeping
 * the registration order (AI fixers, then these) preserves that routing.
 */
/** Options that tune individual core fixers. */
export interface CoreFixerOptions {
  /** Explicit BCP-47 language tag stamped on `<html>` when `lang` is missing. */
  lang?: string;
}

export function registerCoreFixers(
  registry: FixerRegistry,
  rootDir: string,
  options: CoreFixerOptions = {},
): FixerRegistry {
  registry.register(new HtmlLangFixer(rootDir, options.lang));
  registry.register(new HtmlLangValidFixer(rootDir));
  registry.register(new HtmlXmlLangMismatchFixer(rootDir));
  registry.register(new HeadingOrderFixer(rootDir));
  // Markdown rule-based fixers — id-keyed (`md-*`), no collision with HTML fixers.
  registry.register(new MarkdownHeadingOrderFixer(rootDir));
  registry.register(new MarkdownTableHeaderFixer(rootDir));
  registry.register(new MetaViewportFixer(rootDir));
  registry.register(new MetaViewportLargeFixer(rootDir));
  registry.register(new ColorContrastFixer(rootDir));
  registry.register(new TabindexFixer(rootDir));
  registry.register(new MetaRefreshFixer(rootDir));
  registry.register(new ScrollableRegionFocusableFixer(rootDir));
  registry.register(new AriaHiddenBodyFixer(rootDir));
  registry.register(new DocumentTitleFixer(rootDir));
  registry.register(new BlinkMarqueeFixer(rootDir));
  registry.register(new AriaHiddenFocusFixer(rootDir));
  registry.register(new FrameTitleFixer(rootDir));
  registry.register(new ListFixer(rootDir));
  registry.register(new DefinitionListFixer(rootDir));
  registry.register(new AriaAllowedAttrFixer(rootDir));
  registry.register(new LinkInTextBlockFixer(rootDir));
  registry.register(new LabelFixer(rootDir));
  registry.register(new InputImageAltFixer(rootDir));
  registry.register(new ImageAltFixer(rootDir));
  // All id-keyed on a unique axe rule id, so position among the core fixers is
  // free — none shares a broad wcagId-keyed collider with another core fixer.
  registry.register(new ValidLangFixer(rootDir));
  registry.register(new AutoplayAudioFixer(rootDir));
  registry.register(new ServerSideImageMapFixer(rootDir));
  registry.register(new AriaRolesFixer(rootDir));
  registry.register(new PresentationRoleConflictFixer(rootDir));
  registry.register(new ScopeAttrValidFixer(rootDir));
  registry.register(new AriaDeprecatedRoleFixer(rootDir));
  registry.register(new ImageRedundantAltFixer(rootDir));
  // Batch 3 — ARIA / table / meta hygiene. All id-keyed on a unique axe rule id,
  // so position among the core fixers is free.
  registry.register(new AriaAllowedRoleFixer(rootDir));
  registry.register(new AriaRoledescriptionFixer(rootDir));
  registry.register(new AriaBrailleLabelEquivalentFixer(rootDir));
  registry.register(new AriaBrailleRoledescriptionEquivalentFixer(rootDir));
  registry.register(new AriaValidAttrFixer(rootDir));
  registry.register(new AriaConditionalAttrFixer(rootDir));
  registry.register(new AriaValidAttrValueFixer(rootDir));
  registry.register(new TableDuplicateNameFixer(rootDir));
  registry.register(new TdHeadersAttrFixer(rootDir));
  // 1.3.1 table associations/captions (issue #146). Each id-keyed on a unique id
  // (`th-has-data-cells` axe; `fake-table-caption` our own custom scanner id), so
  // position is free. th-has-data-cells always human-flags (rebuilding header/data
  // structure is an authoring decision); fake-table-caption auto-fixes only the
  // unambiguous bold-banner-row case and human-flags the rest.
  registry.register(new ThHasDataCellsFixer(rootDir));
  registry.register(new FakeTableCaptionFixer(rootDir));
  registry.register(new MetaRefreshNoExceptionsFixer(rootDir));
  // Batch 4 — inline-spacing / accesskey hygiene. Both id-keyed on a unique axe
  // rule id, so position among the core fixers is free.
  registry.register(new AvoidInlineSpacingFixer(rootDir));
  registry.register(new AccesskeysFixer(rootDir));
  registry.register(new BypassBlocksFixer(rootDir));
  // Batch 5 — close detect-only gaps with deterministic fixers. Each is id-keyed
  // on a unique axe rule id (`autocomplete-valid`, `frame-title-unique`,
  // `empty-heading`), so position among the core fixers is free. In the AI path
  // an AI fixer registered earlier may claim a shared axe id first; these run in
  // the open-source (no-AI) path and for the mechanical cases AI declines.
  registry.register(new AutocompleteValidFixer(rootDir));
  registry.register(new FrameTitleUniqueFixer(rootDir));
  registry.register(new EmptyHeadingFixer(rootDir));
  // Batch 6 — 2.5.3 Label in Name. Keyed on the unique axe id
  // `label-content-name-mismatch` (axe-only; no jsx-a11y equivalent), so
  // position among the core fixers is free.
  registry.register(new LabelInNameFixer(rootDir));
  // 4.1.2 duplicate ids. Keyed on the unique axe id `duplicate-id-aria`
  // (axe-only), so position among the core fixers is free.
  registry.register(new DuplicateIdFixer(rootDir));

  // Batch 7 — 1.3.1 landmark / region structure. Each keyed on a unique axe id
  // (`landmark-one-main` / `landmark-unique` / `region`; axe-only, no jsx-a11y
  // equivalent), so position among the core fixers is free. Only
  // landmark-one-main auto-fixes (the one unambiguous case); the other two
  // always human-flag rather than invent landmark names or structure.
  registry.register(new LandmarkOneMainFixer(rootDir));
  registry.register(new LandmarkUniqueFixer(rootDir));
  registry.register(new RegionFixer(rootDir));
  registry.register(new VideoCaptionFixer(rootDir));

  for (const wcagId of ESLINT_FIXABLE_WCAG_IDS) {
    registry.register(new EslintFixer(wcagId, rootDir));
  }

  return registry;
}

/**
 * Builds a registry with only the free, deterministic fixers — used by the
 * open-source CLI. AI-assisted fixing lives in the paid `@a11y-fixer/ai`
 * package, which composes on top of {@link registerCoreFixers}.
 */
export function buildCoreRegistry(
  rootDir: string,
  options: CoreFixerOptions = {},
): FixerRegistry {
  return registerCoreFixers(new FixerRegistry(), rootDir, options);
}
