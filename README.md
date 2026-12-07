# a11y-fixer

> Dependabot for accessibility. It finds WCAG violations in your React/JSX, HTML,
> and Markdown source, fixes them, and opens a pull request.

[![@a11y-fixer/cli on npm](https://img.shields.io/npm/v/@a11y-fixer/cli?label=%40a11y-fixer%2Fcli)](https://www.npmjs.com/package/@a11y-fixer/cli)
[![@a11y-fixer/core on npm](https://img.shields.io/npm/v/@a11y-fixer/core?label=%40a11y-fixer%2Fcore)](https://www.npmjs.com/package/@a11y-fixer/core)
[![CI](https://img.shields.io/github/actions/workflow/status/a11y-fixer/a11y-fixer/ci.yml?branch=main&label=CI)](https://github.com/a11y-fixer/a11y-fixer/actions/workflows/ci.yml)
[![core & CLI: MIT](https://img.shields.io/badge/core%20%26%20CLI-MIT-blue)](./packages/cli)
[![Stars](https://img.shields.io/github/stars/a11y-fixer/a11y-fixer?style=social)](https://github.com/a11y-fixer/a11y-fixer/stargazers)

<!-- TODO(launch): record the demo and drop it at .github/assets/demo.gif, then uncomment:
![a11y-fixer fixing WCAG violations and opening a PR](./.github/assets/demo.gif)
Generate it from examples/demo-site with: vhs .github/assets/demo.tape -->

## Quickstart

The engine and CLI are deterministic and MIT-licensed. No API key, no account, no
network calls:

```sh
# Find WCAG violations
npx @a11y-fixer/cli scan ./src

# Fix them in place
npx @a11y-fixer/cli fix ./src

# Fail CI only on *new* violations
npx @a11y-fixer/cli check ./src --baseline
```

To open fix PRs automatically on every push, add the
[GitHub Action](#using-the-action). There are also optional AI-assisted fixes for
things like image alt text, link wording, and `aria-label`s. They need your own
LLM key. See [Choosing an LLM provider](#choosing-an-llm-provider-bring-your-own-key).

## Why

Accessibility is now a legal requirement. The European Accessibility Act applies
to new digital products and services from June 2025, and U.S. ADA Title II sets
WCAG 2.1 AA deadlines for public entities through 2026–2027. Most teams hear about
a problem from a lawyer, not a linter. a11y-fixer scans your source, applies
deterministic WCAG fixes, and opens a PR you can review, so accessibility bugs get
caught in CI like any other bug.

## License & pricing

This is a single distribution governed by more than one license. The root
[`LICENSE`](./LICENSE) is the Business Source License 1.1 and carries a
directory→license map; each package also ships its own `LICENSE` file, and
bundled third-party components are attributed in [`NOTICE`](./NOTICE).

The deterministic engine, CLI, and MCP server
([`packages/core`](./packages/core), [`packages/cli`](./packages/cli), and
[`packages/mcp`](./packages/mcp)) are MIT-licensed and published to npm as
[`@a11y-fixer/core`](https://www.npmjs.com/package/@a11y-fixer/core),
[`@a11y-fixer/cli`](https://www.npmjs.com/package/@a11y-fixer/cli), and
[`@a11y-fixer/mcp`](https://www.npmjs.com/package/@a11y-fixer/mcp). Use them
anywhere, forever. The AI-assisted fixers and the GitHub Action build on top of
them (via `workspace:*`) and are source-available under the BSL. The hosted
control plane ([`packages/app`](./packages/app)) is proprietary and not open
source.

During early access, a11y-fixer is free for every repository. Public repos run
free with no key. Private repos use a free early-access license key from
<https://a11y-fixer.com>. Each version converts to Apache-2.0 on its Change Date,
and evaluation, testing, and development use are always free. We may add paid tiers
later, with notice.

## Using the Action

```yaml
- uses: a11y-fixer/a11y-fixer@v1
  with:
    mode: fix
    license-key: ${{ secrets.A11Y_FIXER_LICENSE_KEY }}
    anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

Store your license key as a repository (or org) secret. On a private repo without
a valid key, the Action fails fast with a clear message. Grab a free early-access
key at <https://a11y-fixer.com>. Public repos run free without one. See
[`action.yml`](./action.yml) for all inputs and outputs.

### Required permissions

The Action reports results as a Check Run with inline annotations and one sticky
PR comment, and in `fix` mode it opens a PR. Grant the workflow (or the job) these
permissions:

```yaml
permissions:
  contents: write        # fix mode: push the fix branch
  pull-requests: write   # open the PR and post the sticky comment
  checks: write          # publish the Check Run + inline annotations
  security-events: write # public repos: upload SARIF to the Security tab
```

Reporting is best-effort. A missing permission logs a warning but never fails an
otherwise-successful run, and it needs no GitHub Advanced Security. For
`check`/`scan` only (no PR), `contents: read` plus `checks: write` is enough.

On public repositories, the Action also uploads violations as SARIF to the
Security tab (code scanning), so they show up as alerts next to CodeQL and
Dependabot. Grant `security-events: write` for this. It's automatic, needs no
configuration, and clears the alerts once the violations are fixed. Private repos
skip SARIF entirely, because GitHub only ingests it there with paid Code Security.
The Check Run, annotations, and sticky comment still work everywhere.

### Choosing an LLM provider (bring your own key)

AI-assisted fixes default to Claude, but you can bring your own key for any
supported provider instead. This helps if your org is already on OpenAI or Gemini:

```yaml
- uses: a11y-fixer/a11y-fixer@v1
  with:
    mode: fix
    license-key: ${{ secrets.A11Y_FIXER_LICENSE_KEY }}
    ai-provider: openai            # anthropic (default) | openai | google
    ai-model: gpt-4o-mini          # optional; a sensible default per provider
    ai-api-key: ${{ secrets.OPENAI_API_KEY }}
    github-token: ${{ secrets.GITHUB_TOKEN }}
```

`anthropic-api-key` is a shortcut for `ai-provider: anthropic`. Your key is sent
only to the provider you choose. Model ids are provider-specific.

### Scan paths

The default is JSX. Add HTML with `html: true` and Markdown with `markdown: true`
(covers `.md`/`.markdown`/`.mdx`). Set `components: true` to also scan
component/template markup: `.vue`/`.svelte`/`.astro`, Handlebars, Blade, Angular
templates (external `.component.html` and inline `template:`), Nunjucks (`.njk`),
Twig (`.twig`), Liquid (`.liquid`), ERB (`.erb`), and plain PHP (`.php`). The
template markup is isolated and run through axe-core, so it gets the same rule
coverage and fixers as the static-HTML path. It combines with the JSX or HTML path
and works on static source only (not with `url`). Expression- or directive-bound
attributes (`{{ x }}`, `:src`, `<%= %>`) are left inert, so only statically-present
markup is scanned.

### Runtime sensor (opt-in, WCAG 4.1.3)

Static scans can't see client-side route changes. Set `runtime-sensor: true` with
`runtime-sensor-url` pointing at your already-running app (start it in CI first) to
check SPA route-change and status-message announcements:

```yaml
- uses: a11y-fixer/a11y-fixer@v1
  with:
    runtime-sensor: true
    runtime-sensor-url: http://localhost:3000
```

It discovers routes from a Next.js App Router (override with
`runtime-sensor-app-dir`), drives real transitions in headless Chrome, and posts a
separate `a11y-fixer-runtime` Check Run. It runs alongside any mode and is
best-effort, so it never fails the run.

### Telemetry (opt-in, off by default)

Set `telemetry: true` to send a single end-of-run ping with non-identifying signal
only: run mode, violation and fix counts, whether a license key was used (not which
one), and OS/arch/Node version. It never sends your repo, owner, commit, actor, or
license identity, and failures never affect the run.

## Security & pinning

What runs in your CI. This is a composite Action. It runs our committed
`packages/github-action/dist/index.js` in your runner with the secrets you pass it:
your `anthropic-api-key`, and in `fix` mode a `github-token` with `contents: write`
and `pull-requests: write` so it can push a branch and open a PR. Reporting (the
Check Run and inline annotations) also needs `checks: write`. Setup fetches
[`browser-actions/setup-chrome`](https://github.com/browser-actions/setup-chrome)
and installs runtime deps via `scripts/install-action-runtime-deps.sh`. This is the
standard GitHub Action trust model, the same trust you give any `uses:` step.

Pin to a commit SHA for stronger guarantees. `@v1` is a floating major tag we
force-move to each new release, so it's mutable. For reproducible, tamper-evident
runs, pin to a full commit SHA instead:

```yaml
- uses: a11y-fixer/a11y-fixer@<full-commit-sha>  # immutable; replaces @v1
```

[Dependabot](https://docs.github.com/code-security/dependabot)'s `github-actions`
ecosystem can keep a pinned SHA up to date for you.

Integrity guarantee. The committed `dist/` bundle is rebuilt and diffed against
source on every PR in CI, and re-verified at release time before the `v1` tag is
moved. So a pinned SHA always matches reviewed source, not a hand-edited bundle.
License verification is fully offline (Ed25519, see
[Issuing license keys](#issuing-license-keys-maintainers)): the Action makes no
license phone-home and sends your secrets nowhere but your chosen LLM provider
(Anthropic by default) and your own repo.

### Try it on the demo site

[`examples/demo-site/`](./examples/demo-site/) is a deliberately-broken site for
demoing the Action end-to-end. Its `seed.sh` publishes it to a standalone GitHub
repo where the workflow opens real fix PRs. The two core scan paths run one per
run, so the demo ships three jobs:

- A static-HTML site (`html: true`) that auto-fixes alt-text, link-name,
  button-name, form-label, select-name, input-button-name, input-image-alt,
  area-alt, object-alt, svg-img-alt, aria-command-name, aria-input-field-name, and
  aria-toggle-field-name.
- A JSX page that auto-fixes alt-text and human-flags link-text.
- A Markdown handbook (`markdown: true`) that auto-fixes image alt text (inline,
  reference, and raw `<img>`), non-descriptive link text, heading order, and empty
  table headers directly in the `.md` source.

The broken state lives on `main` and each run opens a throwaway PR, so the demo is
repeatable without re-cloning.

## Coverage

What the fixers auto-fix versus what the scanner only detects, plus the scan-path
caveat and the benchmark numbers, is tracked in [`COVERAGE.md`](./COVERAGE.md).

## AI cost controls

Identical AI requests cost at most one Anthropic call. That covers the same
repeated "click here" link, the same logo image across pages, and the same icon
button. Within a run this deduplication is automatic, with no configuration.

For savings across runs, point `cache-file` at a JSON file and persist it with
[`actions/cache`](https://github.com/actions/cache), keyed on your source so the
cache is reused until the code changes:

```yaml
- uses: actions/cache@v4
  with:
    path: .a11y-fixer-cache.json
    key: a11y-fixer-ai-${{ hashFiles('src/**') }}

- uses: a11y-fixer/a11y-fixer@v1
  with:
    mode: fix
    license-key: ${{ secrets.A11Y_FIXER_LICENSE_KEY }}
    anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    github-token: ${{ secrets.GITHUB_TOKEN }}
    cache-file: .a11y-fixer-cache.json
```

## Learning from your reviews

In `mode: fix`, the Action learns your codebase's voice. Every AI fix that survives
the re-scan gate is recorded to a committed store (`.a11y-fixer/learning.jsonl`).
On later runs it reconciles each record against your repo: a fix you merged as-is
is an accepted example, and a fix you edited before merging is captured as a
correction. Accepted values are fed back as few-shot examples, so future alt text,
link text, and `aria-label`s match the style, tone, and length your team ships.

This all happens inside your repo. The store is committed alongside your code and
nothing about your corrections is sent anywhere. Commit `.a11y-fixer/learning.jsonl`
to keep the benefit. Set `learning: off` to disable.

## Packages

- **`packages/core`** (`@a11y-fixer/core`, MIT, published) — the deterministic
  engine: axe (HTML) + ESLint/jsx-a11y (JSX) scanners, the WCAG map, deterministic
  fixers, and the `PullRequestBuilder`.
- **`packages/cli`** (`@a11y-fixer/cli`, MIT, published) — the CLI
  (`a11y-fixer scan|fix|check`) over `core`.
- **`packages/ai`** (`@a11y-fixer/ai`, BSL, private) — multi-provider LLM layer
  (Anthropic/OpenAI/Google via the Vercel AI SDK) and AI-assisted fixers (alt text,
  link text, button name, form label, link name, select name, input button name,
  input image alt, plus the Markdown alt-text and link-text fixers). Its
  `buildFullRegistry` layers them ahead of the deterministic core fixers.
- **`packages/github-action`** (`@a11y-fixer/github-action`, BSL, private) — the
  composite Action. `action.yml` (repo root) runs the bundled
  `packages/github-action/dist/index.js`; `src/license.ts` enforces the key.
- **`packages/licensing`** (`@a11y-fixer/licensing`, MIT, private) — the single
  Ed25519 license-minting source of truth (`signLicense`). Every issuer goes
  through it so no re-implementation drifts from what the Action verifies.
- **`packages/app`** (`@a11y-fixer/app`, private) — the hosted GitHub App control
  plane. It ingests the Action's Check Runs for a cross-repo dashboard, orchestrates
  multi-repo scans, and drafts conformance audits (VPAT/ACR) from a repo's latest
  scan for human review before publishing. From a reviewed audit it generates four
  document kinds (VPAT/ACR, accessibility statement, remediation roadmap, and
  conformance letter) in HTML, PDF, and DOCX; drafts are watermarked "not for
  distribution". Publishing freezes an immutable revision served over a public,
  unguessable statement permalink, with a per-repo revision history. It sells seats
  via GitHub Marketplace and augments, not replaces, the CI Action. See
  [`packages/app/README.md`](./packages/app/README.md).

## Development

```sh
pnpm install
pnpm -r build
pnpm -r coverage
```

The Action's `dist/` is a committed `@vercel/ncc` bundle. Rebuild it with
`pnpm --filter @a11y-fixer/github-action run build` and commit the result (CI
verifies it is up to date).

## Issuing license keys (maintainers)

Keys are Ed25519-signed tokens verified offline against the public key embedded in
`src/license.ts`. The private signing key is never committed. Mint a key:

```sh
node scripts/issue-license.mjs --sub "customer@example.com" --days 365 \
  --key /path/to/a11y-fixer-LICENSE-SIGNING-KEY.pem
```
