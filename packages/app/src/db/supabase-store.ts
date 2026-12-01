// Production Store backed by Supabase Postgres.
//
// This file is type-checked but NOT executed in CI (no network, no project yet)
// and is excluded from coverage thresholds. The real `@supabase/supabase-js`
// client is wired in M2 when the Supabase project is provisioned in an
// interactive session; until then we depend on a minimal STRUCTURAL type so the
// package installs and type-checks with zero extra dependencies. The real
// client returned by `createClient()` satisfies this shape.
import type {
  ActionRunRecord,
  ApiTokenRecord,
  AuditRecord,
  AuditRevisionRecord,
  AuditStatus,
  CriterionVerdictRecord,
  EvidenceBlobRecord,
  InstallationRecord,
  LicenseRecord,
  RepoRecord,
  ScanRecord,
  SemanticProposalRecord,
  SemanticProposalStatus,
  SignedClaimRecord,
  Store,
  SubscriptionRecord,
  UserRecord,
  ViolationRecord,
} from './store.js';
import { RevisionVersionConflictError } from './store.js';

/** The slice of the supabase-js client this store uses. */
/**
 * A PostgREST-style mutation filter: awaitable for its `{ error }`, and
 * chainable via `eq`/`is` (each returns the same builder). Mirrors the supabase
 * client so `update(...).eq(...)` and `update(...).eq(...).eq(...).is(...)` both
 * typecheck.
 */
export type MutationFilter = Promise<{ error: unknown }> & {
  eq(column: string, value: unknown): MutationFilter;
  is(column: string, value: unknown): MutationFilter;
};

export interface SupabaseLike {
  from(table: string): {
    upsert(
      values: unknown,
      options?: { onConflict?: string; ignoreDuplicates?: boolean },
    ): Promise<{ error: unknown }>;
    delete(): {
      eq(column: string, value: unknown): Promise<{ error: unknown }>;
      in(column: string, values: unknown[]): Promise<{ error: unknown }>;
    };
    update(values: unknown): MutationFilter;
    insert(values: unknown): Promise<{ error: unknown }>;
    select(columns?: string): Promise<{ data: unknown[] | null; error: unknown }> & {
      eq(column: string, value: unknown): Promise<{ data: unknown[] | null; error: unknown }> & {
        order(column: string, options?: { ascending?: boolean }): Promise<{ data: unknown[] | null; error: unknown }>;
      };
      order(column: string, options?: { ascending?: boolean }): {
        limit(count: number): Promise<{ data: unknown[] | null; error: unknown }>;
      };
    };
  };
}

function throwOn(error: unknown, context: string): void {
  if (error) throw new Error(`supabase ${context} failed: ${JSON.stringify(error)}`);
}

function apiTokenFromRow(row: Record<string, unknown>): ApiTokenRecord {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    tokenPrefix: row.token_prefix as string,
    tokenHash: row.token_hash as string,
    createdAt: row.created_at as string,
    lastUsedAt: (row.last_used_at as string | null) ?? null,
    expiresAt: (row.expires_at as string | null) ?? null,
    revokedAt: (row.revoked_at as string | null) ?? null,
  };
}

export class SupabaseStore implements Store {
  constructor(private readonly db: SupabaseLike) {}

  async recordEventOnce(deliveryId: string): Promise<boolean> {
    // Relies on a UNIQUE constraint on webhook_events.delivery_id: a duplicate
    // insert errors, which we read as "already seen".
    const { error } = await this.db.from('webhook_events').insert({ delivery_id: deliveryId });
    return !error;
  }

  async recordActionRun(event: ActionRunRecord): Promise<void> {
    const { error } = await this.db.from('action_runs').insert({
      action_version: event.actionVersion,
      mode: event.mode,
      licensed: event.licensed,
      public_repo: event.publicRepo,
      violations_before: event.violationsBefore,
      violations_after: event.violationsAfter,
      fixes_applied: event.fixesApplied,
      fixes_reverted: event.fixesReverted,
      regressions: event.regressions,
      used_url: event.usedUrl,
      used_html: event.usedHtml,
      used_markdown: event.usedMarkdown,
      used_components: event.usedComponents,
      platform: event.platform,
      arch: event.arch,
      node_version: event.nodeVersion,
    });
    throwOn(error, 'recordActionRun');
  }

  async listRecentActionRuns(limit: number): Promise<ActionRunRecord[]> {
    const { data, error } = await this.db
      .from('action_runs')
      .select()
      .order('created_at', { ascending: false })
      .limit(limit);
    throwOn(error, 'listRecentActionRuns');
    return (data ?? []).map(raw => {
      const row = raw as Record<string, unknown>;
      return {
        actionVersion: (row.action_version as string | null) ?? null,
        mode: row.mode as string,
        licensed: Boolean(row.licensed),
        publicRepo: Boolean(row.public_repo),
        violationsBefore: (row.violations_before as number) ?? 0,
        violationsAfter: (row.violations_after as number) ?? 0,
        fixesApplied: (row.fixes_applied as number) ?? 0,
        fixesReverted: (row.fixes_reverted as number) ?? 0,
        regressions: (row.regressions as number) ?? 0,
        usedUrl: Boolean(row.used_url),
        usedHtml: Boolean(row.used_html),
        usedMarkdown: Boolean(row.used_markdown),
        usedComponents: Boolean(row.used_components),
        platform: (row.platform as string) ?? 'unknown',
        arch: (row.arch as string) ?? 'unknown',
        nodeVersion: (row.node_version as string) ?? 'unknown',
        createdAt: (row.created_at as string | null) ?? null,
      };
    });
  }

  async upsertInstallation(record: InstallationRecord): Promise<void> {
    const { error } = await this.db.from('installations').upsert(
      {
        installation_id: record.installationId,
        account: record.account,
        account_id: record.accountId,
        suspended_at: record.suspendedAt,
      },
      { onConflict: 'installation_id' },
    );
    throwOn(error, 'upsertInstallation');
  }

  async removeInstallation(installationId: number): Promise<void> {
    const { error } = await this.db.from('installations').delete().eq('installation_id', installationId);
    throwOn(error, 'removeInstallation');
  }

  async setInstallationSuspended(installationId: number, suspendedAt: string | null): Promise<void> {
    const { error } = await this.db
      .from('installations')
      .update({ suspended_at: suspendedAt })
      .eq('installation_id', installationId);
    throwOn(error, 'setInstallationSuspended');
  }

  async getInstallation(installationId: number): Promise<InstallationRecord | null> {
    const { data, error } = await this.db
      .from('installations')
      .select()
      .eq('installation_id', installationId);
    throwOn(error, 'getInstallation');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      installationId: row.installation_id as number,
      account: row.account as string,
      accountId: row.account_id as number,
      suspendedAt: (row.suspended_at as string | null) ?? null,
    };
  }

  async upsertRepos(_installationId: number, repos: RepoRecord[]): Promise<void> {
    const { error } = await this.db.from('repos').upsert(
      repos.map(repo => ({
        repo_id: repo.repoId,
        installation_id: repo.installationId,
        full_name: repo.fullName,
        private: repo.isPrivate,
        default_branch: repo.defaultBranch,
        selected: repo.selected,
      })),
      { onConflict: 'repo_id' },
    );
    throwOn(error, 'upsertRepos');
  }

  async removeRepos(_installationId: number, repoIds: number[]): Promise<void> {
    const { error } = await this.db.from('repos').delete().in('repo_id', repoIds);
    throwOn(error, 'removeRepos');
  }

  async upsertScan(record: ScanRecord): Promise<void> {
    const { error } = await this.db.from('scans').upsert(
      {
        check_run_id: record.checkRunId,
        repo_id: record.repoId,
        installation_id: record.installationId,
        head_sha: record.headSha,
        pr_number: record.prNumber,
        conclusion: record.conclusion,
        violation_count: record.violationCount,
        created_at: record.createdAt,
      },
      { onConflict: 'check_run_id' },
    );
    throwOn(error, 'upsertScan');
  }

  async replaceViolations(checkRunId: number, violations: ViolationRecord[]): Promise<void> {
    // Delete-then-insert so a redelivered completion replaces (not duplicates)
    // this scan's detail rows.
    const { error: delError } = await this.db.from('violations').delete().eq('check_run_id', checkRunId);
    throwOn(delError, 'replaceViolations(clear)');

    if (violations.length === 0) return;
    const { error: insError } = await this.db.from('violations').insert(
      violations.map(v => ({
        check_run_id: checkRunId,
        rule_id: v.ruleId,
        wcag_id: v.wcagId,
        impact: v.impact,
        description: v.description,
        help_url: v.helpUrl,
        path: v.path,
        line: v.line,
      })),
    );
    throwOn(insError, 'replaceViolations(insert)');
  }

  async listRepos(installationId: number): Promise<RepoRecord[]> {
    const { data, error } = await this.db.from('repos').select().eq('installation_id', installationId);
    throwOn(error, 'listRepos');
    return (data ?? []).map(row => {
      const r = row as Record<string, unknown>;
      return {
        repoId: r.repo_id as number,
        installationId: r.installation_id as number,
        fullName: r.full_name as string,
        isPrivate: r.private as boolean,
        defaultBranch: (r.default_branch as string | null) ?? null,
        selected: r.selected as boolean,
      };
    });
  }

  async listScansByInstallation(installationId: number): Promise<ScanRecord[]> {
    const { data, error } = await this.db.from('scans').select().eq('installation_id', installationId);
    throwOn(error, 'listScansByInstallation');
    return (data ?? []).map(row => {
      const r = row as Record<string, unknown>;
      return {
        checkRunId: r.check_run_id as number,
        repoId: r.repo_id as number,
        installationId: r.installation_id as number,
        headSha: r.head_sha as string,
        prNumber: (r.pr_number as number | null) ?? null,
        conclusion: (r.conclusion as string | null) ?? null,
        violationCount: r.violation_count as number,
        createdAt: r.created_at as string,
      };
    });
  }

  async listViolationsByScan(checkRunId: number): Promise<ViolationRecord[]> {
    const { data, error } = await this.db.from('violations').select().eq('check_run_id', checkRunId);
    throwOn(error, 'listViolationsByScan');
    return (data ?? []).map(row => {
      const r = row as Record<string, unknown>;
      return {
        ruleId: r.rule_id as string,
        wcagId: r.wcag_id as string,
        impact: r.impact as string,
        description: r.description as string,
        helpUrl: r.help_url as string,
        path: (r.path as string | null) ?? null,
        line: (r.line as number | null) ?? null,
      };
    });
  }

  async upsertAudit(record: AuditRecord): Promise<void> {
    const { error } = await this.db.from('audits').upsert(
      {
        id: record.id,
        repo_id: record.repoId,
        installation_id: record.installationId,
        head_sha: record.headSha,
        basis_check_run_id: record.basisCheckRunId,
        status: record.status,
        created_at: record.createdAt,
        published_at: record.publishedAt,
      },
      { onConflict: 'id' },
    );
    throwOn(error, 'upsertAudit');
  }

  async getAudit(auditId: string): Promise<AuditRecord | null> {
    const { data, error } = await this.db.from('audits').select().eq('id', auditId);
    throwOn(error, 'getAudit');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return this.toAuditRecord(row);
  }

  async listAuditsByInstallation(installationId: number): Promise<AuditRecord[]> {
    const { data, error } = await this.db.from('audits').select().eq('installation_id', installationId);
    throwOn(error, 'listAuditsByInstallation');
    return (data ?? []).map(row => this.toAuditRecord(row as Record<string, unknown>));
  }

  private toAuditRecord(r: Record<string, unknown>): AuditRecord {
    return {
      id: r.id as string,
      repoId: r.repo_id as number,
      installationId: r.installation_id as number,
      headSha: r.head_sha as string,
      basisCheckRunId: (r.basis_check_run_id as number | null) ?? null,
      status: r.status as AuditStatus,
      createdAt: r.created_at as string,
      publishedAt: (r.published_at as string | null) ?? null,
    };
  }

  async setAuditStatus(auditId: string, status: AuditStatus, publishedAt: string | null): Promise<void> {
    const { error } = await this.db
      .from('audits')
      .update({ status, published_at: publishedAt })
      .eq('id', auditId);
    throwOn(error, 'setAuditStatus');
  }

  async upsertVerdict(record: CriterionVerdictRecord): Promise<void> {
    const { error } = await this.db.from('criterion_verdicts').upsert(
      {
        id: record.id,
        audit_id: record.auditId,
        wcag_id: record.wcagId,
        source: record.source,
        verdict: record.verdict,
        remarks: record.remarks,
        evidence: record.evidence,
        author_id: record.authorId,
        updated_at: record.updatedAt,
      },
      { onConflict: 'audit_id,wcag_id,source' },
    );
    throwOn(error, 'upsertVerdict');
  }

  async listVerdicts(auditId: string): Promise<CriterionVerdictRecord[]> {
    const { data, error } = await this.db.from('criterion_verdicts').select().eq('audit_id', auditId);
    throwOn(error, 'listVerdicts');
    return (data ?? []).map(row => {
      const r = row as Record<string, unknown>;
      return {
        id: r.id as string,
        auditId: r.audit_id as string,
        wcagId: r.wcag_id as string,
        source: r.source as CriterionVerdictRecord['source'],
        verdict: r.verdict as CriterionVerdictRecord['verdict'],
        remarks: r.remarks as string,
        evidence: r.evidence ?? null,
        authorId: (r.author_id as string | null) ?? null,
        updatedAt: r.updated_at as string,
      };
    });
  }

  async insertRevision(record: AuditRevisionRecord): Promise<void> {
    // Idempotent on audit_id (a published revision is immutable): ignore a
    // conflicting insert rather than overwriting the frozen snapshot.
    const { error } = await this.db.from('audit_revisions').upsert(
      {
        id: record.id,
        audit_id: record.auditId,
        repo_id: record.repoId,
        installation_id: record.installationId,
        version: record.version,
        public_slug: record.publicSlug,
        snapshot: record.snapshot,
        head_sha: record.headSha,
        published_at: record.publishedAt,
      },
      { onConflict: 'audit_id', ignoreDuplicates: true },
    );
    // The audit_id conflict is ignored (idempotent). A remaining unique violation
    // (Postgres 23505) is the unique(repo_id, version) collision from a concurrent
    // same-repo publish: surface it as the typed error so the caller recomputes the
    // version and retries, instead of 500ing a publish that already committed.
    const code = (error as { code?: string } | null)?.code;
    if (code === '23505') throw new RevisionVersionConflictError(record.repoId, record.version);
    throwOn(error, 'insertRevision');
  }

  private toRevisionRecord(r: Record<string, unknown>): AuditRevisionRecord {
    return {
      id: r.id as string,
      auditId: r.audit_id as string,
      repoId: r.repo_id as number,
      installationId: r.installation_id as number,
      version: r.version as number,
      publicSlug: r.public_slug as string,
      snapshot: r.snapshot ?? null,
      headSha: r.head_sha as string,
      publishedAt: r.published_at as string,
    };
  }

  async getRevisionByAudit(auditId: string): Promise<AuditRevisionRecord | null> {
    const { data, error } = await this.db.from('audit_revisions').select().eq('audit_id', auditId);
    throwOn(error, 'getRevisionByAudit');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    return row ? this.toRevisionRecord(row) : null;
  }

  async getRevisionBySlug(publicSlug: string): Promise<AuditRevisionRecord | null> {
    const { data, error } = await this.db.from('audit_revisions').select().eq('public_slug', publicSlug);
    throwOn(error, 'getRevisionBySlug');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    return row ? this.toRevisionRecord(row) : null;
  }

  async listRevisionsByRepo(repoId: number): Promise<AuditRevisionRecord[]> {
    const { data, error } = await this.db
      .from('audit_revisions')
      .select()
      .eq('repo_id', repoId)
      .order('version', { ascending: false });
    throwOn(error, 'listRevisionsByRepo');
    return (data ?? []).map(row => this.toRevisionRecord(row as Record<string, unknown>));
  }

  async upsertSubscription(record: SubscriptionRecord): Promise<void> {
    const { error } = await this.db.from('subscriptions').upsert(
      {
        account_id: record.accountId,
        account: record.account,
        plan_id: record.planId,
        plan_name: record.planName,
        monthly_price_in_cents: record.monthlyPriceInCents,
        unit_count: record.unitCount,
        on_free_trial: record.onFreeTrial,
        free_trial_ends_on: record.freeTrialEndsOn,
        next_billing_date: record.nextBillingDate,
        cancelled_at: record.cancelledAt,
      },
      { onConflict: 'account_id' },
    );
    throwOn(error, 'upsertSubscription');
  }

  async cancelSubscription(accountId: number, cancelledAt: string): Promise<void> {
    const { error } = await this.db
      .from('subscriptions')
      .update({ cancelled_at: cancelledAt })
      .eq('account_id', accountId);
    throwOn(error, 'cancelSubscription');
  }

  async getSubscription(accountId: number): Promise<SubscriptionRecord | null> {
    const { data, error } = await this.db
      .from('subscriptions')
      .select()
      .eq('account_id', accountId);
    throwOn(error, 'getSubscription');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      accountId: row.account_id as number,
      account: row.account as string,
      planId: row.plan_id as number,
      planName: row.plan_name as string,
      monthlyPriceInCents: row.monthly_price_in_cents as number,
      unitCount: row.unit_count as number,
      onFreeTrial: row.on_free_trial as boolean,
      freeTrialEndsOn: (row.free_trial_ends_on as string | null) ?? null,
      nextBillingDate: (row.next_billing_date as string | null) ?? null,
      cancelledAt: (row.cancelled_at as string | null) ?? null,
    };
  }

  async getLicense(installationId: number): Promise<LicenseRecord | null> {
    const { data, error } = await this.db
      .from('licenses')
      .select()
      .eq('installation_id', installationId);
    throwOn(error, 'getLicense');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      installationId: row.installation_id as number,
      sub: row.sub as string,
      token: row.token as string,
      issuedAt: row.issued_at as string,
      expiresAt: row.expires_at as string,
    };
  }

  async upsertLicense(record: LicenseRecord): Promise<void> {
    const { error } = await this.db.from('licenses').upsert(
      {
        installation_id: record.installationId,
        sub: record.sub,
        token: record.token,
        issued_at: record.issuedAt,
        expires_at: record.expiresAt,
      },
      { onConflict: 'installation_id' },
    );
    throwOn(error, 'upsertLicense');
  }

  async upsertUser(record: UserRecord): Promise<void> {
    const { error } = await this.db.from('users').upsert(
      {
        id: record.userId,
        github_login: record.githubLogin,
        github_user_id: record.githubUserId,
      },
      { onConflict: 'id' },
    );
    throwOn(error, 'upsertUser');
  }

  async getUser(userId: string): Promise<UserRecord | null> {
    const { data, error } = await this.db.from('users').select().eq('id', userId);
    throwOn(error, 'getUser');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      userId: row.id as string,
      githubLogin: row.github_login as string,
      githubUserId: row.github_user_id as number,
    };
  }

  async linkUserInstallation(userId: string, installationId: number): Promise<void> {
    const { error } = await this.db.from('user_installations').upsert(
      { user_id: userId, installation_id: installationId },
      { onConflict: 'user_id,installation_id' },
    );
    throwOn(error, 'linkUserInstallation');
  }

  async listInstallationsForUser(userId: string): Promise<number[]> {
    const { data, error } = await this.db.from('user_installations').select('installation_id').eq('user_id', userId);
    throwOn(error, 'listInstallationsForUser');
    return (data ?? []).map(row => (row as Record<string, unknown>).installation_id as number);
  }

  // --- API tokens (#106) --------------------------------------------------

  async insertApiToken(record: ApiTokenRecord): Promise<void> {
    const { error } = await this.db.from('api_tokens').insert({
      id: record.id,
      user_id: record.userId,
      name: record.name,
      token_prefix: record.tokenPrefix,
      token_hash: record.tokenHash,
      created_at: record.createdAt,
      last_used_at: record.lastUsedAt,
      expires_at: record.expiresAt,
      revoked_at: record.revokedAt,
    });
    throwOn(error, 'insertApiToken');
  }

  async findApiTokenByHash(hash: string): Promise<ApiTokenRecord | null> {
    const { data, error } = await this.db.from('api_tokens').select().eq('token_hash', hash);
    throwOn(error, 'findApiTokenByHash');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    return row ? apiTokenFromRow(row) : null;
  }

  async listApiTokensForUser(userId: string): Promise<ApiTokenRecord[]> {
    const { data, error } = await this.db
      .from('api_tokens')
      .select()
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    throwOn(error, 'listApiTokensForUser');
    return (data ?? []).map(row => apiTokenFromRow(row as Record<string, unknown>));
  }

  async revokeApiToken(id: string, userId: string): Promise<void> {
    // Scope the update to the owner so a crafted id can't revoke another user's
    // token; also skip already-revoked rows so last-revoker time is stable.
    const { error } = await this.db
      .from('api_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .is('revoked_at', null);
    throwOn(error, 'revokeApiToken');
  }

  async touchApiTokenLastUsed(id: string, when: string): Promise<void> {
    const { error } = await this.db.from('api_tokens').update({ last_used_at: when }).eq('id', id);
    throwOn(error, 'touchApiTokenLastUsed');
  }

  // --- Conformance ledger (Phase 1) ---------------------------------------

  async putEvidence(record: EvidenceBlobRecord): Promise<void> {
    // Content-addressed: ignore a duplicate hash (never overwrite evidence).
    const { error } = await this.db.from('conformance_evidence').upsert(
      {
        hash: record.hash,
        type: record.type,
        producer_version: record.producerVersion,
        blob: record.blob,
        created_at: record.createdAt,
      },
      { onConflict: 'hash', ignoreDuplicates: true },
    );
    throwOn(error, 'putEvidence');
  }

  async getEvidence(hash: string): Promise<EvidenceBlobRecord | null> {
    const { data, error } = await this.db.from('conformance_evidence').select().eq('hash', hash);
    throwOn(error, 'getEvidence');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      hash: row.hash as string,
      type: row.type as string,
      producerVersion: row.producer_version as string,
      blob: row.blob,
      createdAt: row.created_at as string,
    };
  }

  async getSubjectHead(subjectKey: string): Promise<string | null> {
    const { data, error } = await this.db
      .from('conformance_subject_head')
      .select('head_claim_id')
      .eq('subject_key', subjectKey);
    throwOn(error, 'getSubjectHead');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    return row ? (row.head_claim_id as string) : null;
  }

  async appendClaims(claims: SignedClaimRecord[]): Promise<void> {
    if (claims.length === 0) return;
    // Append-only insert: ON CONFLICT (id) DO NOTHING via ignoreDuplicates, so a
    // redelivered claim (same content id) is a no-op and nothing is ever updated.
    const { error } = await this.db.from('conformance_claim').upsert(
      claims.map(c => ({
        id: c.id,
        subject_kind: c.subjectKind,
        subject_key: c.subjectKey,
        criterion: c.criterion,
        wcag_version: c.wcagVersion,
        level: c.level,
        state: c.state,
        method: c.method,
        confidence: c.confidence,
        asserted_by: c.assertedBy,
        asserted_at: c.assertedAt,
        prev_claim_id: c.prevClaimId,
        supersedes: c.supersedes,
        evidence_hash: c.evidenceHash,
        signature: c.signature,
        key_id: c.keyId,
      })),
      { onConflict: 'id', ignoreDuplicates: true },
    );
    throwOn(error, 'appendClaims(insert)');

    // Advance each affected subject's head to the last claim appended for it.
    const lastBySubject = new Map<string, string>();
    for (const c of claims) lastBySubject.set(c.subjectKey, c.id);
    const { error: headErr } = await this.db.from('conformance_subject_head').upsert(
      [...lastBySubject].map(([subjectKey, headId]) => ({
        subject_key: subjectKey,
        head_claim_id: headId,
        updated_at: claims[claims.length - 1].assertedAt,
      })),
      { onConflict: 'subject_key' },
    );
    throwOn(headErr, 'appendClaims(head)');
  }

  async listClaims(subjectKey: string): Promise<SignedClaimRecord[]> {
    const { data, error } = await this.db.from('conformance_claim').select().eq('subject_key', subjectKey);
    throwOn(error, 'listClaims');
    const rows = (data ?? []) as Record<string, unknown>[];
    // Return in chain (append) order: `seq` is a monotonic identity column.
    rows.sort((a, b) => (a.seq as number) - (b.seq as number));
    return rows.map(r => ({
      id: r.id as string,
      subjectKind: r.subject_kind as SignedClaimRecord['subjectKind'],
      subjectKey: r.subject_key as string,
      criterion: r.criterion as string,
      wcagVersion: r.wcag_version as string,
      level: r.level as SignedClaimRecord['level'],
      state: r.state as SignedClaimRecord['state'],
      method: r.method as SignedClaimRecord['method'],
      confidence: r.confidence as number,
      assertedBy: r.asserted_by as string,
      assertedAt: r.asserted_at as string,
      prevClaimId: (r.prev_claim_id as string | null) ?? null,
      supersedes: (r.supersedes as string | null) ?? null,
      evidenceHash: (r.evidence_hash as string | null) ?? null,
      signature: r.signature as string,
      keyId: r.key_id as string,
    }));
  }

  async listSubjectKeys(): Promise<string[]> {
    // Read from the head table: one row per subject that has any claim.
    const { data, error } = await this.db.from('conformance_subject_head').select('subject_key');
    throwOn(error, 'listSubjectKeys');
    return ((data ?? []) as Record<string, unknown>[]).map(r => r.subject_key as string);
  }

  async insertSemanticProposal(record: SemanticProposalRecord): Promise<void> {
    // Idempotent by claim_id (ON CONFLICT DO NOTHING): a redelivered semantic
    // report never double-queues the same signed claim.
    const { error } = await this.db.from('semantic_proposals').upsert(
      {
        id: record.id,
        repo_id: record.repoId,
        installation_id: record.installationId,
        claim_id: record.claimId,
        subject_key: record.subjectKey,
        criterion: record.criterion,
        path: record.path,
        locator: record.locator,
        alt_text: record.altText,
        rationale: record.rationale,
        confidence: record.confidence,
        self_reported_confidence: record.selfReportedConfidence,
        diff: record.diff,
        model: record.model,
        status: record.status,
        decided_by: record.decidedBy,
        edited_value: record.editedValue,
        created_at: record.createdAt,
        decided_at: record.decidedAt,
      },
      { onConflict: 'claim_id', ignoreDuplicates: true },
    );
    throwOn(error, 'insertSemanticProposal');
  }

  async getSemanticProposal(id: string): Promise<SemanticProposalRecord | null> {
    const { data, error } = await this.db.from('semantic_proposals').select().eq('id', id);
    throwOn(error, 'getSemanticProposal');
    const row = (data ?? [])[0] as Record<string, unknown> | undefined;
    return row ? this.toSemanticProposalRecord(row) : null;
  }

  async listSemanticProposalsByInstallation(
    installationId: number,
    status?: SemanticProposalStatus,
  ): Promise<SemanticProposalRecord[]> {
    const { data, error } = await this.db
      .from('semantic_proposals')
      .select()
      .eq('installation_id', installationId)
      .order('created_at', { ascending: false });
    throwOn(error, 'listSemanticProposalsByInstallation');
    const rows = ((data ?? []) as Record<string, unknown>[]).map(r => this.toSemanticProposalRecord(r));
    return status === undefined ? rows : rows.filter(p => p.status === status);
  }

  async recordSemanticProposalDecision(
    id: string,
    decision: {
      status: Exclude<SemanticProposalStatus, 'queued'>;
      decidedBy: string;
      editedValue: string | null;
      decidedAt: string;
    },
  ): Promise<void> {
    // A decision is final: only transition a still-queued proposal.
    const existing = await this.getSemanticProposal(id);
    if (!existing || existing.status !== 'queued') return;
    const { error } = await this.db
      .from('semantic_proposals')
      .update({
        status: decision.status,
        decided_by: decision.decidedBy,
        edited_value: decision.editedValue,
        decided_at: decision.decidedAt,
      })
      .eq('id', id);
    throwOn(error, 'recordSemanticProposalDecision');
  }

  private toSemanticProposalRecord(r: Record<string, unknown>): SemanticProposalRecord {
    return {
      id: r.id as string,
      repoId: r.repo_id as number,
      installationId: r.installation_id as number,
      claimId: r.claim_id as string,
      subjectKey: r.subject_key as string,
      criterion: r.criterion as string,
      path: r.path as string,
      locator: r.locator as string,
      altText: r.alt_text as string,
      rationale: (r.rationale as string | null) ?? '',
      confidence: r.confidence as number,
      selfReportedConfidence: r.self_reported_confidence as number,
      diff: (r.diff as string | null) ?? null,
      model: (r.model as string | null) ?? '',
      status: r.status as SemanticProposalStatus,
      decidedBy: (r.decided_by as string | null) ?? null,
      editedValue: (r.edited_value as string | null) ?? null,
      createdAt: r.created_at as string,
      decidedAt: (r.decided_at as string | null) ?? null,
    };
  }
}
