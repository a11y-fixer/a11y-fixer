# Open-core alignment (OCV)

How a11y-fixer maps onto the Open Core Ventures operating model
(<https://handbook.opencoreventures.com>). This is a living reference, not a
commitment to every OCV recommendation. Pricing specifics here are **descriptive
and provisional** — actual pricing/billing is blocked on the GitHub Marketplace
listing and is decided separately.

## Buyer-based open core (BBOC)

OCV segments features by **who buys them**, not by where the code sits. Our
split:

| Persona | Needs | Tier | Where it lives |
|---|---|---|---|
| Individual developer | Scan, deterministic fixes, run locally/in CI, editor/agent access | Free (MIT) | `core`, `cli`, `mcp` |
| Developer (AI-assisted) | Alt text, link/button names, `aria-label` wording | Free during early access (source-available, BSL) | `ai`, `github-action` |
| Manager / org buyer | Cross-repo dashboard, conformance audits (VPAT/ACR), accessibility statements, entitlements, SLAs, warranties | Paid (proprietary) | `app` |

Two guardrails (also in [`GOVERNANCE.md`](../../GOVERNANCE.md)):
1. **Feature placement is sticky** — never move a feature out of the open core.
2. **When in doubt, don't make it proprietary** — growth- and sharing-related
   functionality stays free.

Alignment note: this matches OCV's "IC = free, manager/exec = paid" guidance.
The AI fixers are a deliberate BSL middle tier — free for everyone during early
access, with a paid tier possible later (announced with notice).

## Pricing rubric (provisional — not yet live)

OCV's rules of thumb, and our current intent against each:

- **3 tiers, 4 at most** (Free / Premium / Enterprise). _Intent: Free public-repo
  tier → paid warranted-conformance tier(s)._
- **Avoid free-forever plans; prefer a 30-day trial (account, no credit card)
  that reverts to basic features.** _Open question — reconcile with our current
  "free for everyone during early access" framing, which is time-bounded by the
  BSL change dates and the end of early access._
- **Annual billing only.** _To confirm when billing goes live._
- **One standard SLA for all customers; no custom SLAs.** _Relevant to the
  remediation-SLA work in [`../conformance/phase-4-warranty-plan.md`](../conformance/phase-4-warranty-plan.md);
  keep the SLA window standardized._
- **Price-based costing** (benchmark against incumbent accessibility
  vendors/auditors); discount programs only at 100+ employees.
- **Support/warranties are subscription-bound** — sold inside the subscription,
  not as a separate service. This fits the warranted-conformance model.

See the conformance docs under [`../conformance/`](../conformance/) for the
warranty/claim model these tiers build on.

## Telemetry

OCV recommends telemetry **on by default with opt-out**, documented, with a
value exchange. We currently ship telemetry **opt-in, off by default**
(`telemetry: true`), sending only non-identifying signal (see the README
"Telemetry" section). This is a deliberate deviation appropriate for a
security/accessibility audience; revisit whether a documented opt-out default
plus a value exchange (e.g. regression alerts) is worth adopting.

## Community & transparency

- Public by default; decisions recorded (handbook + issues). See the handbook
  repo.
- DCO over CLA (adopted — see [`../../DCO`](../../DCO)).
- Standard community-health files present: README, CONTRIBUTING, SECURITY,
  CODE_OF_CONDUCT, GOVERNANCE, MAINTAINERS, CODEOWNERS, TRADEMARK, CHANGELOG,
  issue/PR templates, FUNDING.
- Keep improving the OSS core: the open source surface should expand faster than
  before the company existed.

## Known deviations (intentional, for now)

- **BSL, not OCVSAL**, for the proprietary/source-available parts — see
  [`licensing-ocvsal-evaluation.md`](./licensing-ocvsal-evaluation.md).
- **Telemetry opt-in**, not opt-out-by-default (above).
- **Per-package separation**, not a single `/proprietary` directory.

## Out of scope here

- **Legal Open Charter / PBC formation.** OCV's binding Open Charter applies only
  to Public Benefit Corporations and carries biennial stockholder reporting. That
  is a founder + counsel + entity-structure decision, not a docs change. The
  lightweight (non-binding) charter lives in the `charter` repo; the legal Open
  Charter is deliberately **not** adopted by this work.
- **Pricing/billing changes** — blocked on the Marketplace listing.
