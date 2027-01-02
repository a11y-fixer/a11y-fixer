# Coverage: what we fix vs. what we only detect

**Scope in one line:** two fixer tiers. The paid **AI tier** targets
**accessible-name, alt-text and title** problems (**28 AI fixers** across WCAG
1.1.1, 1.3.1, 1.3.5, 2.4.2, 2.4.4, 4.1.2, plus 2 Markdown rules), and the free
**deterministic core tier** ([`@a11y-fixer/core`](https://www.npmjs.com/package/@a11y-fixer/core))
repairs a broad set of structural, language, contrast, keyboard, timing, motion,
ARIA-role/attribute/value hygiene, media-autoplay and list/table problems
rule-by-rule (no API key needed).
Everything else axe-core and `jsx-a11y` surface is **detected but not
auto-fixed** — see [Detected but not fixable](#detected-but-not-fixable).

This file is the human-readable coverage map. The machine-checked sources of
truth are the two registries —
[`packages/ai/src/fixers/registry.ts`](./packages/ai/src/fixers/registry.ts)
(`buildFullRegistry`) and
[`packages/core/src/fixer/defaults.ts`](./packages/core/src/fixer/defaults.ts)
(`registerCoreFixers`) — plus the benchmark's `COVERED_RULES`
([`benchmarks/act-detection/rules.mjs`](./benchmarks/act-detection/rules.mjs)).
**When you add a fixer, update the right table below, `rules.mjs` (if the ACT
corpus has fixtures), and both benchmark baselines.**

The effective fixable set is the **union** of the two tiers: the paid GitHub
Action registers the AI fixers first and then every core fixer, so AI fixers win
on overlap by registration order. The free OSS CLI ships the core tier alone.

## What we can fix — AI tier (`packages/ai/src/fixers/`)

Every AI fixer, the axe/scanner rule ID it claims, how it matches (`id ===` is
rule-specific; `wcagId ===` is a broad catch-all that also absorbs the
`jsx-a11y` equivalents on the JSX path), and the scan path that surfaces it.

| WCAG | Fixer | File | Matches | Scan path |
|---|---|---|---|---|
| 1.1.1 | `MarkdownAltTextFixer` | `markdown-alt-text.ts` | `id === 'md-image-alt'` or `'md-html-img-alt'` | Markdown |
| 1.1.1 | `AltTextFixer` | `alt-text.ts` | `wcagId === '1.1.1'` (axe `image-alt` + `jsx-a11y` alt rules) | HTML + JSX |
| 1.1.1 | `InputImageAltFixer` | `input-image-alt.ts` | `id === 'input-image-alt'` | HTML |
| 1.1.1 | `AreaAltFixer` | `area-alt.ts` | `id === 'area-alt'` | HTML |
| 1.1.1 | `ObjectAltFixer` | `object-alt.ts` | `id === 'object-alt'` | HTML |
| 1.1.1 | `SvgImgAltFixer` | `svg-img-alt.ts` | `id === 'svg-img-alt'` | HTML |
| 1.1.1 | `RoleImgAltFixer` | `role-img-alt.ts` | `id === 'role-img-alt'` | HTML |
| 1.1.1 | `AriaMeterNameFixer` | `aria-meter-name.ts` | `id === 'aria-meter-name'` | HTML |
| 1.1.1 | `AriaProgressbarNameFixer` | `aria-progressbar-name.ts` | `id === 'aria-progressbar-name'` | HTML |
| 1.3.1 | `FormLabelFixer` | `form-label.ts` | `id === 'label'` | HTML |
| 1.3.1 | `InputLabelFixer` | `input-label.ts` | `id === 'a11y-custom/input-must-have-label'` | JSX |
| 1.3.1 | `SelectNameFixer` | `select-name.ts` | `id === 'select-name'` | HTML |
| 1.3.1 | `AriaInputFieldNameFixer` | `aria-input-field-name.ts` | `id === 'aria-input-field-name'` | HTML |
| 1.3.1 | `AriaToggleFieldNameFixer` | `aria-toggle-field-name.ts` | `id === 'aria-toggle-field-name'` | HTML |
| 1.3.1 | `EmptyHeadingFixer` | `empty-heading.ts` | `id === 'empty-heading'` (AI-generated heading text) | HTML |
| 1.3.1 | `EmptyTableHeaderFixer` | `empty-table-header.ts` | `id === 'empty-table-header'` (AI-generated `<th>` text) | HTML |
| 1.3.5 | `AutocompleteValidFixer` | `autocomplete-valid.ts` | `id === 'autocomplete-valid'` (heuristic token correction; `rule-based` bucket) | HTML |
| 2.4.2 | `DocumentTitleFixer` | `document-title.ts` | `id === 'document-title'` | HTML |
| 2.4.4 | `MarkdownLinkTextFixer` | `markdown-link-text.ts` | `id === 'md-link-text'` | Markdown |
| 2.4.4 | `LinkNameFixer` | `link-name.ts` | `id === 'link-name'` | HTML |
| 2.4.4 | `LinkTextFixer` | `link-text.ts` | `wcagId === '2.4.4'` (`jsx-a11y` `anchor-has-content`; usually **human-flags**) | JSX |
| 4.1.2 | `ButtonNameFixer` | `button-name.ts` | `id === 'button-name'` | HTML |
| 4.1.2 | `InputButtonNameFixer` | `input-button-name.ts` | `id === 'input-button-name'` | HTML |
| 4.1.2 | `AriaCommandNameFixer` | `aria-command-name.ts` | `id === 'aria-command-name'` | HTML |
| 4.1.2 | `AriaTooltipNameFixer` | `aria-tooltip-name.ts` | `id === 'aria-tooltip-name'` | HTML |
| 4.1.2 | `AriaDialogNameFixer` | `aria-dialog-name.ts` | `id === 'aria-dialog-name'` | HTML |
| 4.1.2 | `FrameTitleFixer` | `frame-title.ts` | `id === 'frame-title'` | HTML |
| 4.1.2 | `FrameTitleUniqueFixer` | `frame-title-unique.ts` | `id === 'frame-title-unique'` (AI-generated distinct `<iframe>` title) | HTML |

The core-tier `ImageRedundantAltFixer` (`id === 'image-redundant-alt'`, 1.1.1) is
also registered in the AI block — ahead of the broad `AltTextFixer` — so the full
Action routes redundant-alt to the deterministic fixer; it is listed in the core
table below.

`element-tag.ts`, `source-line.ts` and `aria-named-widget.ts` in that directory
are shared helpers/base classes, not fixers.

## What we can fix — core tier (`packages/core/src/fixer/rule-based/`)

Deterministic, no API key. Registered by `registerCoreFixers()` and shipped in
the free OSS CLI; the paid Action layers these under the AI tier.

| WCAG | Fixer | File | Matches |
|---|---|---|---|
| 1.1.1 | `ImageAltFixer` | `image-alt.ts` | `id === 'image-alt'` / `jsx-a11y/alt-text` |
| 1.1.1 | `InputImageAltFixer` | `input-image-alt.ts` | `id === 'input-image-alt'` |
| 1.1.1 | `ImageRedundantAltFixer` | `image-redundant-alt.ts` | `id === 'image-redundant-alt'` (empties alt that duplicates adjacent text) |
| 1.3.1 | `LabelFixer` | `label.ts` | `id === 'label'` |
| 1.3.1 | `ListFixer` | `list.ts` | `id === 'list'` / `'listitem'` |
| 1.3.1 | `DefinitionListFixer` | `definition-list.ts` | `id === 'definition-list'` / `'dlitem'` |
| 1.3.1 | `ScopeAttrValidFixer` | `scope-attr-valid.ts` | `id === 'scope-attr-valid'` (corrects invalid `scope` token) |
| 1.3.1 | `TableDuplicateNameFixer` | `table-duplicate-name.ts` | `id === 'table-duplicate-name'` (removes a `summary` that duplicates the `<caption>`) |
| 1.3.1 | `TdHeadersAttrFixer` | `td-headers-attr.ts` | `id === 'td-headers-attr'` (removes a broken `headers` attribute) |
| 1.3.1 | `ThHasDataCellsFixer` | `th-has-data-cells.ts` | `id === 'th-has-data-cells'` (**human-flag only** — a `<th>` with no associated data cells; rebuilding the header/data structure is an authoring decision) |
| 1.3.1 | `FakeTableCaptionFixer` | `fake-table-caption.ts` | `id === 'fake-table-caption'` (our own scanner id; converts an unambiguous bold banner-row to a real `<caption>`, **human-flags** adjacent-text and ambiguous cases) |
| 1.3.1 | `MarkdownTableHeaderFixer` | `markdown-table-header.ts` | `id === 'md-table-header'` |
| 1.3.1 | `LandmarkOneMainFixer` | `landmark-one-main.ts` | `id === 'landmark-one-main'` (promotes the sole generic top-level wrapper to `<main>` when there are zero mains; human-flags every ambiguous case) |
| 1.3.1 | `LandmarkUniqueFixer` | `landmark-unique.ts` | `id === 'landmark-unique'` (**human-flag only** — disambiguating same-role landmarks needs a meaningful `aria-label` we won't invent) |
| 1.3.1 | `RegionFixer` | `region.ts` | `id === 'region'` (**human-flag only** — wrapping orphaned content needs a landmark-type choice we won't guess) |
| 1.4.1 | `LinkInTextBlockFixer` | `link-in-text-block.ts` | `id === 'link-in-text-block'` (adds `text-decoration: underline`) |
| 1.4.2 | `AutoplayAudioFixer` | `no-autoplay-audio.ts` | `id === 'no-autoplay-audio'` (removes `autoplay` from `<audio>`/`<video>`) |
| 1.4.3 | `ColorContrastFixer` | `color-contrast.ts` | `id === 'color-contrast'` (luminance-adjusts inline colors) |
| 1.4.4 | `MetaViewportFixer` / `MetaViewportLargeFixer` | `meta-viewport*.ts` | `id === 'meta-viewport'` / `'meta-viewport-large'` |
| 1.4.12 | `AvoidInlineSpacingFixer` | `avoid-inline-spacing.ts` | `id === 'avoid-inline-spacing'` (drops `!important` from inline `letter-spacing`/`word-spacing`/`line-height`) |
| 2.1.1 | `ScrollableRegionFocusableFixer` | `scrollable-region-focusable.ts` | `id === 'scrollable-region-focusable'` |
| 2.1.1 | `ServerSideImageMapFixer` | `server-side-image-map.ts` | `id === 'server-side-image-map'` (removes `ismap`) |
| 2.1.1 | `AccesskeysFixer` | `accesskeys.ts` | `id === 'accesskeys'` (removes a duplicate `accesskey`) |
| 2.2.1 | `MetaRefreshFixer` | `meta-refresh.ts` | `id === 'meta-refresh'` |
| 2.2.4 | `MetaRefreshNoExceptionsFixer` | `meta-refresh-no-exceptions.ts` | `id === 'meta-refresh-no-exceptions'` (removes a pure timed refresh) |
| 2.2.2 | `BlinkMarqueeFixer` | `blink-marquee.ts` | `id === 'blink'` / `'marquee'` |
| 2.4.1 | `BypassBlocksFixer` | `bypass-blocks.ts` | `id === 'bypass'` / `'skip-link'` (inserts a skip-to-main link when `<main>` exists; human-flags otherwise) |
| 2.4.2 | `DocumentTitleFixer` | `document-title.ts` | `id === 'document-title'` |
| 2.4.3 | `TabindexFixer` | `tabindex.ts` | `id === 'tabindex'` |
| 2.4.6 | `HeadingOrderFixer` | `heading-order.ts` | `id === 'heading-order'` |
| 2.4.6 | `MarkdownHeadingOrderFixer` | `markdown-heading-order.ts` | `id === 'md-heading-order'` |
| 2.5.3 | `LabelInNameFixer` | `label-in-name.ts` | `id === 'label-content-name-mismatch'` (folds the visible label into `aria-label`; human-flags `aria-labelledby`/non-inline cases) |
| 3.1.1 | `HtmlLangFixer` / `HtmlLangValidFixer` / `HtmlXmlLangMismatchFixer` | `html-lang*.ts` | `id === 'html-has-lang'` / `'html-lang-valid'` / `'html-xml-lang-mismatch'` |
| 3.1.2 | `ValidLangFixer` | `valid-lang.ts` | `id === 'valid-lang'` (canonicalizes element `lang`/`xml:lang`) |
| 4.1.2 | `AriaHiddenBodyFixer` / `AriaHiddenFocusFixer` | `aria-hidden-*.ts` | `id === 'aria-hidden-body'` / `'aria-hidden-focus'` |
| 4.1.2 | `AriaAllowedAttrFixer` | `aria-allowed-attr.ts` | `id === 'aria-allowed-attr'` / `'aria-prohibited-attr'` (strips disallowed ARIA attrs) |
| 4.1.2 | `AriaRolesFixer` | `aria-roles.ts` | `id === 'aria-roles'` (removes an invalid/abstract `role`) |
| 4.1.2 | `AriaAllowedRoleFixer` | `aria-allowed-role.ts` | `id === 'aria-allowed-role'` (removes a `role` not allowed on the element) |
| 4.1.2 | `AriaRoledescriptionFixer` | `aria-roledescription.ts` | `id === 'aria-roledescription'` (removes an unsupported `aria-roledescription`) |
| 4.1.2 | `AriaBrailleLabelEquivalentFixer` | `aria-braillelabel-equivalent.ts` | `id === 'aria-braillelabel-equivalent'` (removes an `aria-braillelabel` with no `aria-label`) |
| 4.1.2 | `AriaBrailleRoledescriptionEquivalentFixer` | `aria-brailleroledescription-equivalent.ts` | `id === 'aria-brailleroledescription-equivalent'` (removes an `aria-brailleroledescription` with no `aria-roledescription`) |
| 4.1.2 | `AriaValidAttrFixer` | `aria-valid-attr.ts` | `id === 'aria-valid-attr'` (removes misspelled/unknown `aria-*` names from the failure summary) |
| 4.1.2 | `AriaConditionalAttrFixer` | `aria-conditional-attr.ts` | `id === 'aria-conditional-attr'` (removes a conflicting conditional `aria-*` from the failure summary) |
| 4.1.2 | `AriaValidAttrValueFixer` | `aria-valid-attr-value.ts` | `id === 'aria-valid-attr-value'` (normalizes a near-miss boolean ARIA value to `true`/`false`) |
| 4.1.2 | `AriaDeprecatedRoleFixer` | `aria-deprecated-role.ts` | `id === 'aria-deprecated-role'` (maps a deprecated role to its replacement) |
| 4.1.2 | `PresentationRoleConflictFixer` | `presentation-role-conflict.ts` | `id === 'presentation-role-conflict'` (drops a conflicting `role="presentation"`/`"none"`) |
| 4.1.2 | `DuplicateIdFixer` | `duplicate-id.ts` | `id === 'duplicate-id-aria'` (renames later id collisions so `for`/`aria-labelledby`/`aria-describedby`/`headers` resolve unambiguously) |
| 4.1.2 | `FrameTitleFixer` | `frame-title.ts` | `id === 'frame-title'` |
| various | `EslintFixer` | `eslint-fixer.ts` | any `jsx-a11y/*` rule whose WCAG id ∈ {3.1.1, 4.1.2, 1.3.1, 2.4.6, 2.4.4} |

When a fixer can't safely apply a change — no source location, a conflicting
`role`, a missing `<head>`, structurally ambiguous markup, or no API key — it
**human-flags** the violation instead of guessing. A human-flag still counts the
rule as "covered"; it just routes that instance to a person.

## What we can fix — PDF path (`packages/core/src/pdf/`)

PDF accessibility is a **separate engine**: there is no DOM and no axe. Detection
(`detectPdf`) analyzes the PDF/UA (ISO 14289) object model with `pdf-lib` and
emits the same `A11yViolation` shape; remediation (`remediatePdf`) mutates the
binary object model rather than rewriting source lines, so it uses the parallel
`PdfRemediator` interface, not `Fixer`. Surfaced by `scan --pdf <file>` /
`fix --pdf <file>` in the CLI. Mechanical (free, deterministic) tier:

Mechanical (free, deterministic core) tier:

| WCAG | PDF/UA | Rule id | Remediator | Action |
|---|---|---|---|---|
| 2.4.2 | 7.1 | `pdf-document-title` | `PdfTitleRemediator` | Set a title derived from the filename and turn on `DisplayDocTitle` (or just enable display when a title exists) |
| 3.1.1 | 7.2 | `pdf-lang` | `PdfLangRemediator` | Stamp a canonical `/Lang` from the supplied `--lang` (human-flags without one — never guesses the language) |
| 1.3.1 | 7.1 | `pdf-untagged` | **detect-only** | Generating the structure/tag tree and reading order is out of scope; always human-flagged |

AI tier (`packages/ai/src/pdf/`, paid — reuses the shared semantic veto floors):

| WCAG | PDF/UA | Rule id | Remediator | Action |
|---|---|---|---|---|
| 1.1.1 | 7.3 | `pdf-figure-alt` | `PdfFigureAltRemediator` | Propose alt text for an unnamed tagged `/Figure`, write `/Alt` only if it survives `altTextVeto` + the queue threshold |
| 2.4.4 | 7.18 | `pdf-link-name` | `PdfLinkNameRemediator` | Propose an accessible name for an unnamed `/Link` (destination URI resolved for context), gated by `linkNameVeto` |

PDF semantic claims thread through the SAME producer → veto → signed-ledger path
as the web flow: a PDF is a `page` conformance subject and its figures/links are
`component` subjects; `packages/app/src/conformance/pdf-derive.ts` emits the
deterministic document claims (title/lang pass, untagged `fail` as the honest
known-gap) and routes the figure/link proposals through `deriveSemantic`.

Remediation **refuses to touch a digitally signed PDF** (pdf-lib's full-rewrite
save would invalidate the signature) and writes nothing when no fix applies.

## Runtime sensors (`packages/core/src/sensor/`)

Runtime sensors observe live behavior in headless Chrome (`puppeteer-core`)
against a running app when enabled with `runtime-sensor: 'true'` and
`runtime-sensor-url` (routes are auto-discovered from Next.js App Router via
`NextAppRouterDiscovery`). Each sensor posts a facts-only Check Run from the
GitHub Action (`packages/github-action/src/*-report.ts`) and shares a single pure
judge (`@a11y-fixer/core/sensor`) with the conformance ledger
(`packages/app/src/conformance/*-derive.ts`). Verdicts are `'pass'`, `'fail'`,
or `'not-evaluated'` (unsettled or empty runs never emit a guessed pass). Every
sensor's signed claim is proven to survive `verifyLedger` (signature + chain +
evidence) and to fail closed on tampering by
`packages/app/src/conformance/runtime-ledger-roundtrip.test.ts` (#151).

| WCAG | Criterion | Judge (`@a11y-fixer/core/sensor`) | Check Run (`schema`) | What it observes |
|---|---|---|---|---|
| 2.4.7 | Focus Visible | `judgeFocusVisible` (`focus-visible-judge.ts`) | `a11y-fixer-focus-visible` (`a11y-fixer.focus-visible/1`) | Walks keyboard focus order on each discovered page to verify a visible focus-indicator delta (`hasVisibleIndicatorDelta`) |
| 4.1.3 | Status Messages | `judgeObservation` (`judge.ts`) | `a11y-fixer-runtime` (`a11y-fixer.sensor/1`) | Drives SPA client-side route transitions and checks for a live-region text change or focus moving into newly rendered content |
| 2.1.2 | No Keyboard Trap | `judgeKeyboardTrap` (`no-keyboard-trap-judge.ts`) | `a11y-fixer-no-keyboard-trap` (`a11y-fixer.no-keyboard-trap/1`) | Tabs through each discovered page's focus order; fails when focus is confined to a proper subset with no keyboard escape (Shift+Tab or Escape) |
| 2.4.3 | Focus Order | `judgeFocusOrder` (`focus-order-judge.ts`) | `a11y-fixer-focus-order` (`a11y-fixer.focus-order/1`) | Walks the real keyboard tab order on each discovered page and flags a meaningful regression of the visual (geometric) reading order (`countFocusOrderRegressions`) |
| 1.4.11 | Non-text Contrast | `judgeNonTextContrast` (`non-text-contrast-judge.ts`) | `a11y-fixer-non-text-contrast` (`a11y-fixer.non-text-contrast/1`) | Measures computed-style contrast of UI-component boundaries, focus indicators, and graphical objects against the 3:1 threshold (`contrastRatio`). Detect/fail-only — NOT `RUNTIME_PASS_ELIGIBLE` (graphical objects can't be exhaustively enumerated, so a clean page is `not-evaluated`, never a warranted pass) |
| 3.3.1 | Error Identification | `judgeErrorIdentification` (`error-identification-judge.ts`) | `a11y-fixer-error-identification` (`a11y-fixer.error-identification/1`) | Probes each form with a bounded invalid submit (required fields left empty, `requestSubmit()`) and fails when a detected error is not described in programmatically-associated text. A form that navigates or fires a mutating network request is dropped (no data written). Detect/fail-only — NOT `RUNTIME_PASS_ELIGIBLE` (a clean probe can't prove every error path identifies itself, so a clean page is `not-evaluated`). 3.3.3 Error Suggestion is the separate semantic producer |

When adding a new runtime sensor: add its pure facts/judge modules under
`packages/core/src/sensor/`, export them from `@a11y-fixer/core/sensor`, post
its facts-only Check Run from `packages/github-action/src/`, wire its ledger
deriver in `packages/app/src/conformance/` (and `RUNTIME_PASS_ELIGIBLE` in
`evaluated-set.ts` if R-primary), and add a row to this table.

## Detected but not fixable

Detection runs the real scanner, `scanSource()` from `@a11y-fixer/core`, over one
of two **disjoint** core paths per run, plus two optional source-tree paths
(Markdown, components) layered on top:

- **HTML path** (`html: true`): **axe-core** (~90+ rules) against rendered HTML.
- **JSX path** (default): **ESLint + `jsx-a11y`** (~30+ rules).
- **Markdown path** (`markdown: true`): a remark/mdast scanner
  ([`packages/core/src/scanner/markdown.ts`](./packages/core/src/scanner/markdown.ts))
  for image alt, non-descriptive link text, heading order, and empty table
  headers, over `.md`/`.markdown`/`.mdx`. MDX additionally flags JSX `<img>`
  without alt (emitted as `md-html-img-alt`).
- **Component path** (`components: true`): a scanner
  ([`packages/core/src/scanner/components/`](./packages/core/src/scanner/components/))
  that isolates the template markup of each supported format and runs it through
  the **same axe-core** detector as the HTML path — so it surfaces, and fixes,
  the same element-level rules. How each format is masked is declared once as a
  `FrameworkSpec` (`specs.ts`); adding a format is one spec entry. Supported:
  - `.vue`/`.svelte`/`.astro` — blank `<script>`/`<style>`/frontmatter in place.
  - Handlebars (`.hbs`/`.handlebars`) — pure HTML; `{{…}}`/`{{#if}}`/`{{> …}}` are inert.
  - Blade (`.blade.php`) — blank `<?php ?>`, `@php…@endphp`, and `{{-- --}}` comments;
    `{{ $x }}`, `{!! !!}`, and `@directives` are left inert.
  - Angular — external `.component.html` templates (routed here as fragments, *not*
    through the `--html` document path, to avoid false document-level findings) and
    inline `template:` string literals in `.component.ts`.
  - Nunjucks (`.njk`) / Twig (`.twig`) — pure HTML; blank `{# … #}` comments.
    `{{ … }}`/`{% … %}` tags are inert.
  - Liquid (`.liquid`) — pure HTML; blank `{% comment %}…{% endcomment %}` and
    `{% raw %}…{% endraw %}` blocks.
  - ERB (`.erb`) — blank `<% … %>` islands (covers `<%=`/`<%#`/`<%-`, which share
    the `%>` closer).
  - Plain PHP (`.php`, non-Blade) — blank `<?php ?>` / `<?= ?>` / `<? ?>` islands.
    Routed as a fragment like the rest; `.blade.php` still routes to the Blade spec.

  Masking preserves `\n`/`\r` so lines map 1:1 to source. Whole-document rules
  (`document-title`, `html-has-lang`, `region`, `landmark-one-main`,
  `page-has-heading-one`, …) are dropped, since a component fragment doesn't own
  them. Requires puppeteer. Raw-island delimiters are matched literally, so
  whitespace-control variants (`{%- comment -%}`, `{#- -#}`) are not recognised in
  v1 and such a comment's body stays inert text.

So the tool *detects* far more than it fixes. The two tiers above now cover
accessible names, alt/title text, page and element language, contrast,
keyboard/focus, viewport, timing, motion, autoplaying media, invalid/deprecated/
disallowed/conflicting ARIA roles, ARIA-hidden/disallowed/invalid/conditional
attributes, near-miss boolean ARIA values, orphaned braille labels, redundant
alt, unique iframe titles, and list, definition-list, empty table headers (HTML
+ Markdown), duplicate table names and table-header `scope`/broken `headers`
structure, inline text-spacing `!important` overrides and duplicate access keys.
The genuinely-unfixable remainder (reported, left for a human) still includes:

- Captions/transcripts for media (`video-caption`, 1.2.2)
- Landmark / region structure — `landmark-one-main` now auto-adds a `<main>` in
  the one unambiguous case (zero mains + a single generic top-level wrapper to
  promote), but choosing among multiple mains is left for a human; `landmark-unique`
  (naming same-role landmarks) and `region` (choosing a landmark type for orphaned
  content) stay human-flagged, now with specific, actionable notes rather than a
  generic "no fixer" flag
- HTML/JSX table structure & captions: empty `<th>` text, invalid `scope`, a
  duplicate table `summary`/`caption`, and a *broken* `td`/`th` `headers`
  reference are fixed. A `<th>` with **no associated data cells**
  (`th-has-data-cells`) is human-flagged — rebuilding a *correct* header/data
  association is an authoring decision. **Fake captions** (a bold banner row or
  adjacent bolded text instead of a real `<caption>`) are surfaced by our own
  opt-in `fake-table-caption` scanner (axe's experimental `table-fake-caption`
  rule stays off, so the detector honesty guard is untouched): the unambiguous
  bold-banner-row case is converted to a real `<caption>`, the rest human-flagged
- Error suggestion (3.3.3): our own opt-in `error-suggestion` scanner
  (`--errors`) surfaces form error messages that *identify* an error but suggest
  no correction ("Invalid", "Required") in `.html`/`.jsx`/`.tsx`. These are never
  auto-fixed — they feed the governed **semantic producer** (`@a11y-fixer/ai`,
  BYOK): the AI proposes a corrective message, the deterministic
  `errorSuggestionVeto` floor re-checks it, and a human approves via the queue
  before any `semantic` claim is signed (`confidence < 1`, never self-certified).
  3.3.1 (whether a detected error is identified in text at all) is
  runtime-observable and lives on the sensor path (`a11y-fixer-error-identification`),
  not here.
- Character key shortcuts (2.1.4): our own opt-in `character-key-shortcut`
  scanner (`--shortcuts`) surfaces keyboard handlers bound to a single character
  key (letter/number/punctuation) with no Ctrl/Alt/Meta modifier in
  `.html`/`.js`/`.ts`/`.jsx`/`.tsx`. Never auto-fixed and never a pass: a static
  scan can't prove an app-wide turn-off/remap/focus-limit control is *absent*, so
  every match is **human-flagged** (no fixer registered) for a person to confirm.
  Modifier-gated and named-key (`Enter`, `Escape`, …) handlers are exempt and not
  flagged.
- Bypass blocks when no `<main>` landmark exists to target — `BypassBlocksFixer` adds a skip link only when `<main>` is present
- ARIA value correctness for *token-valued* / tristate / required attributes and
  children — an *invalid* or *deprecated* role, an *unknown* or *conditional*
  attribute, and a *near-miss boolean* value are now fixed, but inventing a
  *correct* missing value or token is left for a human
- …and the rest of the axe / `jsx-a11y` catalog with no safe deterministic or
  AI-assisted repair.

The exact detect-universe is **not enumerated by hand** — it comes from
`@a11y-fixer/core` (now vendored in [`packages/core`](./packages/core)) and
ultimately from axe-core / `jsx-a11y`, and it shifts with their versions. We
track the *fixable* set precisely and the *unfixable* set by category.

## The scan-path caveat (real-world coverage)

Fix mode is **static-only**, and the two **core** paths are single-path per run
— see [`packages/github-action/src/index.ts`](./packages/github-action/src/index.ts).
The HTML and JSX paths emit different rule IDs for the same WCAG criterion (axe
`link-name` vs. `jsx-a11y` `anchor-has-content`, both 2.4.4), which is why the
registry carries both id-keyed and broad wcagId-keyed fixers. The Markdown and
component paths are independent and **layer onto** whichever core path you pick
(`markdown: true`, `components: true`).

Practically:

- **HTML/axe path** auto-fixes the full HTML set above.
- **JSX path** auto-fixes **alt-text**, **positive `tabIndex`** (`tabIndex={3}`
  / `tabIndex="3"` → `0`, WCAG 2.4.3), and — since issue #156 — the deterministic
  **ARIA/role/label** repairs: an invalid ARIA role is stripped
  (`jsx-a11y/aria-role`), an invalid or role-unsupported `aria-*` attribute is
  stripped (`jsx-a11y/aria-props`, `jsx-a11y/role-supports-aria-props`), and an
  unlabeled input adjacent to a `<label>` is wired up via `htmlFor`/`id`
  (`a11y-custom/input-must-have-label`, core/no-AI path). These fixers rewrite the
  recorded source line directly and take the offending attribute name from the
  ESLint message, so no axe-style element markup is needed; a **dynamic JSX value**
  (`role={expr}`, `aria-foo={expr}`) is left untouched. Names/labels that need
  invented text (button/link accessible names) still human-flag in core and are
  handled by the AI path.
- **Markdown path** auto-fixes image alt, link text, heading order, and empty
  table headers in `.md`/`.markdown`/`.mdx` source, independent of the core path.
- **Component path** reuses axe + the HTML fixers against component/template
  markup (`.vue`/`.svelte`/`.astro`, Handlebars, Blade, Angular, Nunjucks, Twig,
  Liquid, ERB, plain PHP), so it auto-fixes the same element-level set as the HTML
  path (e.g. `image-alt` → `<img alt>`) directly in the source. Directive-/
  expression-bound attributes are skipped for v1: `:src`/`v-if` (Vue), Svelte/Astro
  expressions, Angular `[attr]`/`*ngIf`/`(event)` bindings, Blade `{{ }}`/`{!! !!}`
  echoes, and Nunjucks/Twig/Liquid/ERB/PHP `{{ }}`/`{% %}`/`<%= %>`/`<?= ?>` output.

So the fixable coverage on any given repo is **whichever core path you ran**
(optionally plus Markdown and/or components), not the union. The
[demo site](./examples/demo-site/) ships separate jobs for exactly this reason.

## Benchmarked quality

Both benchmarks drive the real scanner against the
[W3C ACT Rules test cases](https://act-rules.github.io/), scoped to the covered
accessible-name rules, and gate on committed baselines. See
[`benchmarks/README.md`](./benchmarks/README.md).

- **Detection** (`act-detection/baseline.json`): tracks the accessible-name ACT
  rule groups in `rules.mjs`.
- **Fix clearance** (`fix-clearance/baseline.json`): detected violations must
  clear without introducing new ones.

## Sync notes & known gaps

- `COVERED_RULES` in `rules.mjs` tracks the **ACT accessible-name rule groups**.
  Fixers with no ACT fixtures are tracked here instead, not in `rules.mjs`, so
  the detection benchmark stays green:
  - AI tier: `DocumentTitleFixer`, `AreaAltFixer`, `ObjectAltFixer`,
    `SvgImgAltFixer`, `AriaCommandNameFixer`, the widget-name fixers,
    `EmptyHeadingFixer`, `AutocompleteValidFixer`, and the new
    `EmptyTableHeaderFixer` and `FrameTitleUniqueFixer`.
  - Core tier: the deterministic structural/language/contrast/keyboard/timing/
    motion fixers, `AriaAllowedAttrFixer`, `LinkInTextBlockFixer`,
    `DefinitionListFixer`, `ValidLangFixer`, `AutoplayAudioFixer`,
    `ServerSideImageMapFixer`, `AriaRolesFixer`, `PresentationRoleConflictFixer`,
    `ScopeAttrValidFixer`, `AriaDeprecatedRoleFixer`, `ImageRedundantAltFixer`,
    plus the new `AriaAllowedRoleFixer`, `AriaRoledescriptionFixer`,
    `AriaBrailleLabelEquivalentFixer`,
    `AriaBrailleRoledescriptionEquivalentFixer`, `AriaValidAttrFixer`,
    `AriaConditionalAttrFixer`, `AriaValidAttrValueFixer`,
    `TableDuplicateNameFixer`, `TdHeadersAttrFixer`, `ThHasDataCellsFixer`,
    `MetaRefreshNoExceptionsFixer`, `BypassBlocksFixer` and the new
    `LabelInNameFixer`. (`FakeTableCaptionFixer` runs only on the opt-in
    `fake-table-caption` scanner path, which the ACT corpus does not exercise —
    like the sensory/vague-heading scanners.)
- The Markdown fixers run on the Markdown path, which the ACT corpus (HTML/JSX
  only) does not exercise; they have their own unit, registry, and end-to-end
  tests and are tracked here.
- When a fixer is added: update the right table above, add its ACT rule to
  `rules.mjs` **if** the corpus has fixtures for it, and refresh both benchmark
  baselines.
