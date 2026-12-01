-- Migration 0001: semantic_proposals (issue #98)
--
-- The scoped, additive delta that stands up the `semantic_proposals` table in an
-- ALREADY-PROVISIONED prod DB. Copied verbatim from the canonical
-- `packages/app/db/schema.sql` (the table, its indexes, RLS enable, and the
-- member-select policy) so the two stay byte-identical.
--
-- Idempotent: every statement guards with `if not exists` / `drop ... if exists`,
-- so re-running is a no-op. Safe to apply more than once.
--
-- Prerequisite: `conformance_claim` must already exist (shipped with the #97
-- conformance go-live) — `claim_id` below has an FK onto it.
--
-- `schema.sql` remains the canonical full schema for fresh provisioning; this file
-- is the delta actually applied to the live `a11y-fixer-app` database for #98.

-- Semantic alt-text proposals: the human-facing, reviewer-approvable view of each
-- signed `semantic` claim that cleared the admission threshold T. A semantic
-- judgment is below the warranty floor, so it NEVER auto-applies: a reviewer must
-- approve (or edit-then-approve). The override rate off these rows calibrates T.
-- Design: docs/conformance/phase-3-agent-plan.md.
create table if not exists semantic_proposals (
  id                        uuid primary key default gen_random_uuid(),
  repo_id                   bigint not null references repos(repo_id) on delete cascade,
  installation_id           bigint not null references installations(installation_id) on delete cascade,
  -- The signed `semantic` claim this proposal is the human-facing view of. One
  -- queued proposal per claim keeps a redelivered report idempotent.
  claim_id                  text not null unique references conformance_claim(id),
  subject_key               text not null,
  criterion                 text not null,
  path                      text not null,
  locator                   text not null,
  alt_text                  text not null,
  rationale                 text not null default '',
  -- Backend-gated confidence (authoritative); strictly below the warranty floor.
  confidence                real not null check (confidence >= 0 and confidence < 1),
  -- The model's UNTRUSTED self-report, kept for audit + override calibration.
  self_reported_confidence  real not null,
  diff                      text,
  -- Producing agent + version, for per-model override rate.
  model                     text not null default '',
  status                    text not null default 'queued'
                              check (status in ('queued', 'approved', 'rejected')),
  decided_by                uuid references users(id) on delete set null,
  -- The reviewer's edited alt text, when they edited before approving.
  edited_value              text,
  created_at                timestamptz not null default now(),
  decided_at                timestamptz
);

create index if not exists semantic_proposals_installation_idx
  on semantic_proposals (installation_id, status);
create index if not exists semantic_proposals_model_idx
  on semantic_proposals (criterion, model);

-- RLS: service-role key (webhook sink) bypasses this; the dashboard's user-scoped
-- client is constrained by the member-select policy below.
alter table semantic_proposals enable row level security;

drop policy if exists semantic_proposals_member_select on semantic_proposals;
create policy semantic_proposals_member_select on semantic_proposals
  for select using (
    installation_id in (select installation_id from user_installations where user_id = auth.uid())
  );
