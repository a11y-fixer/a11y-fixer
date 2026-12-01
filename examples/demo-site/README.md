# a11y-fixer demo site

A deliberately-broken "fake site" for demoing a11y-fixer. Point the Action at
it and it scans, fixes WCAG violations, and opens a PR.

This template lives in the a11y-fixer monorepo so it's versioned alongside
the tool. [`seed.sh`](./seed.sh) publishes it to a standalone GitHub repo where
the Action actually runs.

## Why there are three sites

The JSX and HTML paths run **one scan path per run** — they can't mix — and each
surfaces different rules. The Markdown path adds `.md` support and combines with
either. So the demo ships all three, wired as three jobs in
[`.github/workflows/a11y-demo.yml`](./.github/workflows/a11y-demo.yml):

| Job | Dir | Path | Fixers exercised |
|-----|-----|------|------------------|
| `html-demo` | `site-html/` | static HTML (axe-core, `html: true`) | **alt-text**, **link-name**, **button-name**, **form-label**, **select-name**, **input-button-name**, **input-image-alt**, **area-alt**, **object-alt**, **svg-img-alt**, **aria-command-name**, **aria-input-field-name**, **aria-toggle-field-name** — 13 auto-applied |
| `jsx-demo` | `site-jsx/` | JSX (ESLint + jsx-a11y) | **alt-text** (auto), **link-text** (human-flagged) |
| `markdown-demo` | `site-markdown/` | Markdown (`markdown: true`) | **markdown-alt-text** (auto; inline + raw `<img>`), **markdown-link-text** (auto), **markdown-heading-order** (deterministic), **markdown-table-header** (deterministic) — rewritten into `.md` source |

Between them the `html-demo` and `jsx-demo` jobs exercise the full HTML/JSX AI
fixer set; `markdown-demo` adds the Markdown path's four fixers (two AI, two
deterministic).

## The planted violations

`site-html/` (`index.html`, `pricing.html`, `contact.html`):

| Element | Rule / WCAG | Fixer → result |
|---------|-------------|----------------|
| `<img>` with no `alt` | image-alt / 1.1.1 | AltTextFixer → adds `alt="…"` |
| icon-only `<a>` (social links) | link-name / 2.4.4 | LinkNameFixer → adds `aria-label` |
| icon-only `<button>` (menu toggle) | button-name / 4.1.2 | ButtonNameFixer → adds `aria-label` |
| unlabeled `<input>`/`<textarea>` | label / 1.3.1 | FormLabelFixer → adds `aria-label` |
| unlabeled `<select>` | select-name / 4.1.2 | SelectNameFixer → adds `aria-label` |
| `<input type="submit">` with no value | input-button-name / 4.1.2 | InputButtonNameFixer → adds `aria-label` |
| `<input type="image">` with no `alt` | input-image-alt / 1.1.1 | InputImageAltFixer → adds `alt="…"` |
| `<area>` in an image map with no `alt` | area-alt / 1.1.1 | AreaAltFixer → adds `alt="…"` |
| `<object>` with no text alternative | object-alt / 1.1.1 | ObjectAltFixer → adds `aria-label` |
| `<svg role="img">` with no name | svg-img-alt / 1.1.1 | SvgImgAltFixer → adds `aria-label` |
| `<div role="button">` with no name | aria-command-name / 4.1.2 | AriaCommandNameFixer → adds `aria-label` |
| `<div role="textbox">` with no name | aria-input-field-name / 4.1.2 | AriaInputFieldNameFixer → adds `aria-label` |
| `<div role="switch">` with no name | aria-toggle-field-name / 4.1.2 | AriaToggleFieldNameFixer → adds `aria-label` |

`site-jsx/App.tsx`:

| Element | Rule / WCAG | Fixer → result |
|---------|-------------|----------------|
| `<img>` with no `alt` | alt-text / 1.1.1 | AltTextFixer → adds `alt="…"` |
| empty `<a>` | anchor-has-content / 2.4.4 | LinkTextFixer → **human-flagged** (it won't invent link text) |

`site-markdown/handbook.md`:

| Construct | Rule / WCAG | Fixer → result |
|-----------|-------------|----------------|
| `![](logo.png)` (empty alt) | md-image-alt / 1.1.1 | MarkdownAltTextFixer → `![…](logo.png)` |
| `![][office-map]` (empty reference-image alt) | md-image-alt / 1.1.1 | MarkdownAltTextFixer → descriptive alt |
| raw `<img src="seating.png">` (no `alt`) | md-html-img-alt / 1.1.1 | MarkdownAltTextFixer → adds `alt="…"` |
| `[click here](/x)`, `[here](/x)` | md-link-text / 2.4.4 | MarkdownLinkTextFixer → descriptive text |
| bare-URL link text `[https://…](https://…)` | md-link-text / 2.4.4 | MarkdownLinkTextFixer → descriptive text |
| `# …` → `#### Getting started` (skips h2/h3) | md-heading-order / 2.4.6 | MarkdownHeadingOrderFixer (deterministic) → demotes the skipped heading |
| empty table header `\| \| Location \| \|` | md-table-header / 1.3.1 | MarkdownTableHeaderFixer (deterministic) → fills blank header cells |

Descriptive links and images that already have alt text are left untouched.

## Setup

1. Publish the demo repo:
   ```sh
   ./seed.sh <owner>/a11y-fixer-demo
   ```
2. Follow the printed steps: add the `A11Y_FIXER_LICENSE_KEY` and
   `ANTHROPIC_API_KEY` secrets, and enable "Read and write permissions" +
   "Allow GitHub Actions to create and approve pull requests" under
   Settings → Actions → General.

   For more than one demo repo, prefer a single org-level `ANTHROPIC_API_KEY`
   secret (maintainer-held, scoped to the demo repos) over a per-repo secret —
   see [`docs/ops/demo-ai-key.md`](../../docs/ops/demo-ai-key.md) for the key
   flow, model override, and cost/scoping.
3. (Optional) To view the broken site in a browser, enable Pages:
   Settings → Pages → Build and deployment → Source = "GitHub Actions". The
   `pages.yml` workflow then publishes `site-html/` to
   `https://<owner>.github.io/a11y-fixer-demo/` on every push to `main`.

## View the site in a browser

No build is needed for the static HTML — open it locally:

```sh
open site-html/index.html
```

Or, once Pages is enabled (step 3 above), visit the published URL. It serves
whatever is on `main` — the broken site — so it's the "before". Fix mode only
opens PRs and never pushes to `main`, so the hosted page stays broken until you
merge a fix PR. `site-jsx/` is a scanner fixture, not a built app, so it has no
browser view.

## Running the demo (repeatably)

```sh
gh workflow run "a11y-fixer demo" --repo <owner>/a11y-fixer-demo
```

`html-demo` opens a PR adding the attributes above; `jsx-demo` opens a PR
with the alt-text fix and the link-text violation flagged for a human;
`markdown-demo` opens a PR rewriting the empty alt text and generic/bare-URL
links, demoting the skipped heading, and filling the empty table header in
`handbook.md`.

**You never need to re-clone or reset `main`.** Fix mode applies fixes to the CI
checkout and opens a *PR* — it never pushes to `main`, so the broken site stays
broken. To re-demo, discard the previous run's PRs:

```sh
# close the PR and delete its branch
gh pr close <number> --repo <owner>/a11y-fixer-demo --delete-branch
```

…then run the workflow again (or just re-run — the fix branch is force-updated).
