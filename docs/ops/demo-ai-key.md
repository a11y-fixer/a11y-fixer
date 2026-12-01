# Provisioning the AI key for demo repos (go-live runbook)

Ops runbook for issue #99. It explains how to supply an LLM key so a **demo**
install generates real AI-assisted fixes (image alt text, link text, accessible
names) instead of honestly-empty proposals, and records the decision on where
that key lives.

> **TL;DR:** set one maintainer-held `ANTHROPIC_API_KEY` as a GitHub **org**
> secret on the demo org, scoped to the demo repos. There is no app-side
> fallback key by design (see [Why no app-side key](#why-no-app-side-fallback-key)).

---

## Why a key is needed

The AI-assisted fixers are **BYOK** (bring your own key) via the Vercel AI SDK.
With no key resolved, `AIProvider.available()` is false and the generators return
nothing — the alt-text proposal path
([`packages/ai/src/fixers/alt-text-proposal.ts`](../../packages/ai/src/fixers/alt-text-proposal.ts))
returns `[]`, and name fixers **human-flag** the violation instead of guessing.
Correct behaviour, but a demo then shows no AI output. Supplying a key is what
turns the demo "live."

`check` mode spends nothing (no AI, no PRs) — only `fix` mode calls the LLM.

## The key flow (inputs → env → config)

A consuming workflow passes a key via an **action input**; the Action bridges it
to an **env var**; `resolveAIConfig()` reads the env var.

| Action input (`action.yml`) | Env var set in `packages/github-action/src/index.ts` | Read by |
|---|---|---|
| `anthropic-api-key` | `ANTHROPIC_API_KEY` | native key, Anthropic |
| `ai-provider` | `A11Y_AI_PROVIDER` | provider select |
| `ai-model` | `A11Y_AI_MODEL` | model override |
| `ai-api-key` | `A11Y_AI_API_KEY` | generic key (overrides native) |

Precedence, from
[`packages/ai/src/provider/config.ts`](../../packages/ai/src/provider/config.ts)
(see also [`packages/ai/README.md`](../../packages/ai/README.md)):

- **Provider** — `A11Y_AI_PROVIDER` (default `anthropic`).
- **Model** — `A11Y_AI_MODEL`, else the provider default. Model ids are **not**
  portable across providers. Defaults: `anthropic` → `claude-haiku-4-5`,
  `openai` → `gpt-4o-mini`, `google` → `gemini-1.5-flash`.
- **Key** — `A11Y_AI_API_KEY` (generic), else the provider-native var:
  `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`.

For the demo, Claude via `anthropic-api-key` is the simplest route. To demo a
different provider, set `ai-provider` + `ai-api-key` instead (and optionally
`ai-model`). All of these inputs are masked as secrets in CI logs.

## Decision: where the demo key lives

**Chosen: an org-level secret (maintainer-held).** Set one `ANTHROPIC_API_KEY`
as a GitHub **organization** secret on the demo org, visible only to the demo
repos. This is the go-live recommendation: one key to manage, rotate, and cap,
inherited by every demo repo.

**Alternative: per-repo secret.** Setting `ANTHROPIC_API_KEY` on each demo repo
(what [`examples/demo-site/seed.sh`](../../examples/demo-site/seed.sh) prints)
also works and is fine when there is only ever one demo repo. The org secret is
preferred once there is more than one.

### Why no app-side fallback key

An "app-side fallback" — the hosted app ([`packages/app`](../../packages/app))
injecting a shared key when a repo has none — was **rejected**. The Action is
client-side-only: it runs entirely inside the customer's CI and stores no
customer data on infrastructure we control (see
[`docs/security/secrets-runbook.md`](../security/secrets-runbook.md)). A fallback
key would force the Action to fetch a secret from our infrastructure, breaking
that guarantee. The architecture is deliberately "Action generates, app gates":
the AI key lives only on the Action side; the app holds the approval queue,
confidence gate, and claim signing — never an AI key.

## Setup

1. **Provision a dedicated key.** Create an Anthropic API key used only for
   demos, and set a spend cap / budget alert on it in the Anthropic console. Keep
   it in 1Password; never commit or log it.

2. **Set it as an org secret** scoped to the demo repos:

   ```sh
   gh secret set ANTHROPIC_API_KEY \
     --org <demo-org> \
     --visibility selected \
     --repos a11y-fixer-demo        # comma-separate more repos as you add them
   ```

   Or, for a single repo, the per-repo form:

   ```sh
   gh secret set ANTHROPIC_API_KEY --repo <owner>/a11y-fixer-demo --body '<key>'
   ```

   (Optional) override the model org-wide with `A11Y_AI_MODEL` the same way, or
   per-run via the workflow's `ai-model` input.

3. **Allow the Action to open PRs** (once per demo repo): Settings → Actions →
   General → Workflow permissions → "Read and write permissions" + "Allow GitHub
   Actions to create and approve pull requests". (`seed.sh` prints this too.)

The demo workflow
([`examples/demo-site/.github/workflows/a11y-demo.yml`](../../examples/demo-site/.github/workflows/a11y-demo.yml))
already reads `secrets.ANTHROPIC_API_KEY`; an org secret satisfies that reference
with no workflow edit.

## Cost & scoping

- **Dedicated, capped key.** One demo-only Anthropic key with a spend cap bounds
  worst-case cost and isolates demo usage from production keys.
- **Cheap default model.** `claude-haiku-4-5` is the default; no need to override.
- **Cross-run cache.** The demo jobs pair `actions/cache` with the Action's
  `cache-file` input, so repeated demos on unchanged fixtures don't re-spend.
  In-run dedup is always on.
- **No key ⇒ no spend, no guess.** A missing or empty key yields empty proposals
  / human-flags, never an invented value. `check` mode never spends.

## Verification

1. Seed/point a demo repo and set the org secret (steps above).
2. Confirm the command syntax if unsure: `gh secret set --help`.
3. Run the demo: `gh workflow run "a11y-fixer demo" --repo <owner>/a11y-fixer-demo`.
4. Confirm the fix-mode PR carries real `alt="…"` text (not empty) and that the
   `a11y-fixer-semantic` Check Run appears. Re-running on unchanged fixtures
   should hit the cache (no new Anthropic spend).

## Related

- [`packages/ai/README.md`](../../packages/ai/README.md) — canonical provider /
  env-var reference.
- [`docs/security/secrets-runbook.md`](../security/secrets-runbook.md) §2 —
  customer-supplied runtime secrets.
- [`examples/demo-site/README.md`](../../examples/demo-site/README.md) — the demo
  template and `seed.sh`.
- [`docs/conformance/phase-3-agent-plan.md`](../conformance/phase-3-agent-plan.md)
  — the "Action generates, app gates" design.
