# @a11y-fixer/cli

Command-line tool that finds **and deterministically fixes** accessibility
(WCAG) violations in your React/JSX, HTML, and Markdown source — then can open
an annotated pull request with the fixes.

Deterministic by default: the built-in fixers are rule-based and need no API
key, no network calls, and no AI. AI-assisted fixes (image alt text, link text,
`aria-label` wording) are **optional** — install the companion `@a11y-fixer/ai`
package and pass a provider key, and the `fix` command layers them on top of the
deterministic core. Without that package and key the CLI stays fully
deterministic. AI fixers are a future paid tier, free for everyone during early
access.

## Install

```sh
npm install -g @a11y-fixer/cli
# or run without installing:
npx @a11y-fixer/cli --help
```

## Usage

```sh
a11y-fixer <command> <dir> [options]
```

### `scan` — report violations

```sh
a11y-fixer scan ./src
```

Options: `--static`, `--html` (scan `.html`/`.htm` with axe-core), `--markdown`
(also scan `.md`/`.markdown`/`.mdx` — static, no browser), `--components` (also
scan component/template markup — `.vue`/`.svelte`/`.astro`, Handlebars,
Blade, and Angular templates — through axe-core; requires puppeteer),
`--url <url>`, `--concurrency <n>`.

### `check` — CI gate

Exits with code `1` if any accessibility violations are found, so you can fail a
build on regressions.

```sh
a11y-fixer check ./src
```

To adopt the gate on a codebase that already has violations, record a **baseline**
of the current state and then fail only on *new* violations:

```sh
# record current violations as accepted (writes .a11y-baseline.json)
a11y-fixer check ./src --baseline --update-baseline

# in CI: fail only when a new violation is introduced
a11y-fixer check ./src --baseline
```

The baseline keys each violation by rule + source file (not line number), so it
survives ordinary edits. Commit `.a11y-baseline.json` and refresh it with
`--update-baseline` as you pay down existing debt.

Options: `--html`, `--markdown`, `--components`, `--url <url>`,
`--baseline [file]` (default `.a11y-baseline.json`), `--update-baseline`.

### `fix` — apply fixes (and optionally open a PR)

```sh
# preview without writing changes
a11y-fixer fix ./src --dry-run

# apply fixes and open a PR
a11y-fixer fix ./src --owner my-org --repo my-repo --base main
```

Options: `--dry-run`, `--owner <owner>`, `--repo <repo>`, `--base <branch>`,
`--repo-root <path>`, `--html`, `--markdown`, `--components`, `--url <url>`,
`--lang <tag>` (BCP-47 tag to stamp on `<html>` when `lang` is missing;
otherwise auto-detected).

Violations with no deterministic fix are reported for human review rather than
guessed at — unless you enable the optional AI-assisted fixers (below).

#### AI-assisted fixes (optional)

By default `fix` applies only deterministic fixers. To also fix violations that
need generated text (image alt text, non-descriptive link text, missing
accessible names), install the companion package and supply a provider key:

```sh
npm install @a11y-fixer/ai
a11y-fixer fix ./src --ai-api-key $OPENAI_API_KEY --ai-provider openai
```

AI options: `--anthropic-api-key <key>` (shortcut for Claude), `--ai-provider
<name>` (`anthropic` | `openai` | `google`), `--ai-model <model>` (defaults to a
cheap model per provider), `--ai-api-key <key>` (generic key for the chosen
provider). A key can also come from the provider-native env var
(`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`). If
`@a11y-fixer/ai` isn't installed or no key resolves, the CLI stays deterministic.
Your key is sent only to the provider you choose.

## What it fixes

Deterministic fixers cover rules such as missing `lang`, invalid/ mismatched
`lang`, color contrast, `tabindex`, meta refresh, heading order, list structure,
and the auto-fixable `jsx-a11y` ESLint rules. With `--markdown`, it also scans
`.md`/`.markdown`/`.mdx` source and deterministically fixes heading-order skips
and empty table headers directly in the source. Markdown image alt text and
non-descriptive link text are *detected* deterministically but their fixes need
generated text, so by default the CLI reports them for human review; install the
optional `@a11y-fixer/ai` package and pass a key (see **AI-assisted fixes**
above) to auto-fix them too. See
[`@a11y-fixer/core`](https://www.npmjs.com/package/@a11y-fixer/core) for the
underlying engine.

## License

MIT
