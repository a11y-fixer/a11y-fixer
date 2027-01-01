-- Migration 0003: widen conformance_claim.level to allow 'AAA' (issue #154)
--
-- The 2.4.9 (Link Purpose, Link Only) semantic producer is WCAG Level AAA. Its
-- proposals mint BELOW-FLOOR `semantic` claims that reach the human approval queue
-- but are NEVER warranted (the warranty is A/AA only, enforced independently in
-- `reconciledToClaimDrafts`). The `conformance_claim.level` CHECK must therefore
-- accept 'AAA' so such a claim can be stored.
--
-- Copied to stay byte-identical with the canonical `packages/app/db/schema.sql`
-- (the widened CHECK on the `level` column). Idempotent: drops the old constraint
-- if present and (re)adds the widened one, so re-running is a no-op.
--
-- Prerequisite: `conformance_claim` must already exist (shipped with #97).

alter table conformance_claim
  drop constraint if exists conformance_claim_level_check;

alter table conformance_claim
  add constraint conformance_claim_level_check check (level in ('A', 'AA', 'AAA'));
