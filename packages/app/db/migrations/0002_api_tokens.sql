-- Migration 0002: api_tokens (issue #106)
--
-- The scoped, additive delta that stands up the `api_tokens` table in an
-- ALREADY-PROVISIONED prod DB. Copied verbatim from the canonical
-- `packages/app/db/schema.sql` (the table, its index, RLS enable, and the
-- owner-only policy) so the two stay byte-identical.
--
-- Idempotent: every statement guards with `if not exists` / `drop ... if exists`,
-- so re-running is a no-op. Safe to apply more than once.
--
-- Prerequisite: `users` must already exist (shipped with the sign-in/auth work) —
-- `user_id` below has an FK onto it.
--
-- `schema.sql` remains the canonical full schema for fresh provisioning; this file
-- is the delta actually applied to the live `a11y-fixer-app` database for #106.

create table if not exists api_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,
  name          text not null,
  token_prefix  text not null,
  token_hash    text not null unique,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  expires_at    timestamptz,
  revoked_at    timestamptz
);

create index if not exists api_tokens_user_id_idx on api_tokens (user_id);

alter table api_tokens enable row level security;

drop policy if exists api_tokens_self on api_tokens;
create policy api_tokens_self on api_tokens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
