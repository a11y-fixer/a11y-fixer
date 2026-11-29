# Data flow & subprocessors

Audit-support document (SOC2 evidence for data handling and vendor management).
It describes what data moves where when the Action runs, and the third parties
involved.

## Trust-boundary summary

a11y-fixer runs **entirely inside the customer's own CI runner**. The Action
operates no hosted backend or database that customer source flows into; license
verification is fully offline. Two kinds of data can leave the customer's trust
boundary, both under customer control:

1. **To the customer-selected LLM provider** (**Anthropic** by default;
   optionally **OpenAI** or **Google**), under the **customer's own API key**,
   and only when AI fixing is enabled.
2. **Opt-in anonymous telemetry** (`telemetry: true`, **off by default**): a
   single end-of-run ping carrying **non-identifying** signal only — never source,
   repo, owner, commit, actor, or license identity (see the telemetry row below).

The optional **runtime sensor** drives the customer's own running app in headless
Chrome inside the runner; it adds no new external egress.

> A separate hosted **GitHub App control plane** (`@a11y-fixer/app`) exists for
> customers who opt into the dashboard/conformance product; it is documented
> separately and is **not** part of the CI Action's data flow described here.

## Data-flow diagram

```
┌────────────────────────── Customer trust boundary ──────────────────────────┐
│                                                                              │
│   Customer repo / CI runner (GitHub Actions)                                 │
│                                                                              │
│   source code / HTML / page screenshots                                      │
│        │                                                                     │
│        ├─ axe-core + puppeteer scan (local, in-runner)                       │
│        │                                                                     │
│        ├─ AI fix generation ───────────────────────────┐  (only if an        │
│        │                                                │   LLM key is        │
│        │                                                ▼   supplied)          │
│        │                                      ┌──────────────────┐           │
│        │                                      │  LLM provider    │  ← vendor  │
│        │   code context + base64 PNG  ───────▶│ (Anthropic /     │  (egress)  │
│        │                                      │  OpenAI / Google)│           │
│        │                                      └──────────────────┘           │
│        │                                                │                     │
│        │                           generated alt/link/aria text              │
│        │                                                │                     │
│        ▼                                                ▼                     │
│   Persistence — all stays in the customer's boundary:                        │
│     • AI cache file (optional)   packages/ai/src/provider/caching.ts         │
│     • learning store .a11y-fixer/learning.jsonl   learning-store.ts          │
│     • fix output → PR in the customer's own repo   index.ts (maybeOpenPR)    │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

## What data moves, and where

| Data                                   | Destination                     | Notes |
| -------------------------------------- | ------------------------------- | ----- |
| Source/HTML context + page screenshots | **Customer-selected LLM provider** (Anthropic / OpenAI / Google) | Only when an LLM key is set (`anthropic-api-key` or `ai-api-key`). Routed via the Vercel AI SDK — see `packages/ai/src/provider/ai-sdk.ts`. Customer's own key; sent only to the chosen provider. |
| Accessibility findings                 | Stays in-runner                 | axe-core + puppeteer scan, local. |
| AI results (cache)                     | Customer workspace / CI cache   | `sha256(request) → result` JSON. `packages/ai/src/provider/caching.ts`. Optional (`cache-file`). |
| Accepted fix values (learning)         | Customer's own repo             | `.a11y-fixer/learning.jsonl`, few-shot house-style examples. `packages/github-action/src/learning-store.ts`. On by default; `learning: off` disables. |
| Generated fixes                        | PR in customer's own repo       | `maybeOpenPR` in `packages/github-action/src/index.ts`. |
| Session cookies (auth scans)           | Injected into the page in-runner | `packages/github-action/src/cookies-scanner.ts`; masked in logs; not persisted. |
| Anonymous telemetry ping               | **Telemetry endpoint** (opt-in)  | Only when `telemetry: true` (off by default). Non-identifying: run mode, violation/fix counts, whether a license key was used (not which), OS/arch/Node. Never source, repo, owner, commit, actor, or license identity. `packages/github-action/src/telemetry.ts`. |
| Runtime-sensor route drive             | Customer's own running app (in-runner) | `runtime-sensor` opt-in; drives the customer's app URL in headless Chrome locally. No external egress. |

**No customer source is persisted to any infrastructure the maintainer operates.**
The only maintainer-operated endpoint the Action may contact is the opt-in
telemetry sink, and only with the non-identifying signal above.

## Subprocessors / third-party services

| Vendor   | Role                                              | Customer data involved | Vendor SOC2 to track |
| -------- | ------------------------------------------------- | ---------------------- | -------------------- |
| LLM provider (Anthropic default; OpenAI or Google if selected) | AI generation (alt/link/aria text) | Source context + screenshots, under customer's key | Yes — obtain the selected provider's report |
| GitHub   | Code hosting, Actions runner, PRs, secrets        | All (customer's own platform) | Yes |
| Vercel   | Hosts the separate `a11y-fixer.com` site          | N/A to this repo; relevant to the site | Yes (for the site's audit) |
| npm      | Distribution of `@a11y-fixer/core` / `/cli`       | None (public packages) | N/A |

> **Vendor management:** collect and retain each listed vendor's current SOC2
> (or equivalent) report, and review annually. The `a11y-fixer.com` site and its
> Vercel/payment/datastore subprocessors are **out of scope for this repo** and
> require their own data-flow documentation.
