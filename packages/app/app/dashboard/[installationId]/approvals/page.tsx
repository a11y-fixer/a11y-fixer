// The Phase 3 alt-text approval queue for an installation: review each AI
// proposal (with its confidence, rationale, and diff) and approve / edit / reject.
// An approve mints a `human` claim that supersedes the semantic one — only then
// does the fix reach the warranted state. Thin Server Component over the Store;
// decision logic lives in src/conformance/approval-service.ts.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSignedInUser } from '../../../lib/auth.js';
import { serviceRoleStore } from '../../../lib/supabase.js';
import { authorizeInstallationView } from '../../../../src/auth/installations.js';
import { isWarranted } from '../../../../src/entitlement/gate.js';
import { conformanceSigningConfigFromEnv } from '../../../../src/conformance/keyring.js';
import { WarrantedUpsell } from '../WarrantedUpsell.js';
import { NotLinkedPanel } from '../../NotLinkedPanel.js';
import {
  overrideRates,
  calibrationReadiness,
  T_CALIBRATION_BAR,
  T_LOOSEN_STEP,
  type CalibrationReadiness,
} from '../../../../src/conformance/approval-service.js';

export const dynamic = 'force-dynamic';

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

const READINESS_LABEL: Record<CalibrationReadiness, string> = {
  'insufficient-sample': 'Gathering data',
  'insufficient-span': 'Too recent',
  'rate-too-high': 'Rate too high',
  eligible: 'Eligible to propose (needs counsel sign-off)',
};

export default async function ApprovalsPage({
  params,
}: {
  params: Promise<{ installationId: string }>;
}) {
  const { installationId } = await params;
  const id = Number(installationId);
  if (!Number.isInteger(id)) notFound();

  const user = await getSignedInUser();
  if (!user) {
    return (
      <main className="container">
        <p className="panel">
          <a href="/auth/login">Sign in with GitHub</a> to review alt-text proposals.
        </p>
      </main>
    );
  }

  const store = serviceRoleStore();
  const viewableIds = await store.listInstallationsForUser(user.id);
  if (!authorizeInstallationView(viewableIds, id)) {
    return <NotLinkedPanel returnPath={`/dashboard/${id}/approvals`} />;
  }

  if (!(await isWarranted(store, id))) {
    return <WarrantedUpsell installationId={id} feature="Alt-text approval queue" />;
  }

  const [queued, all, repos] = await Promise.all([
    store.listSemanticProposalsByInstallation(id, 'queued'),
    store.listSemanticProposalsByInstallation(id),
    store.listRepos(id),
  ]);
  const repoName = new Map(repos.map(r => [r.repoId, r.fullName]));
  const rates = overrideRates(all);
  const calibration = calibrationReadiness(all);
  // When no conformance signing key is configured, an approval still records the
  // decision and redirects, but mints NO signed `human` claim — so the fix never
  // reaches the warranted state. Surface that loudly rather than let an operator
  // demo an approval that quietly warrants nothing (see approval-service.ts).
  const signingConfigured = conformanceSigningConfigFromEnv() !== undefined;

  return (
    <main className="container">
      <p className="muted">
        <Link href={`/dashboard/${id}`}>← Repositories</Link>
      </p>
      <h1>Alt-text approval queue</h1>
      <p className="muted">
        AI-proposed alt text for <abbr title="WCAG 1.1.1 Non-text Content">1.1.1</abbr>. A proposal is
        never applied on its own — approving it records a human-attested claim that supersedes the
        machine proposal, which is what the warranty stands on.
      </p>

      {!signingConfigured && (
        <p className="panel tone-warn" role="alert">
          <strong>No conformance signing key is configured.</strong> Approvals will be recorded, but no
          signed <code>human</code> claim is minted — so an approved fix does <em>not</em> reach the
          warranted state. Set <code>CONFORMANCE_SIGNING_KEY</code> and <code>CONFORMANCE_KEY_ID</code>{' '}
          (verify with <code>pnpm --filter @a11y-fixer/app conformance:check-key</code>) before relying
          on an approval here.
        </p>
      )}

      {rates.length > 0 && (
        <section className="panel">
          <h2>Override rate</h2>
          <p className="muted">
            Rejections + edited approvals ÷ everything queued. The calibration signal for the queue
            threshold — a durably low rate is what justifies loosening it.
          </p>
          <table>
            <thead>
              <tr>
                <th>Criterion</th>
                <th>Model</th>
                <th>Queued</th>
                <th>Decided</th>
                <th>Overrides</th>
                <th>Rate</th>
              </tr>
            </thead>
            <tbody>
              {rates.map(r => (
                <tr key={`${r.criterion}-${r.model}`}>
                  <td>{r.criterion}</td>
                  <td className="muted">{r.model}</td>
                  <td>{r.queued}</td>
                  <td>{r.decided}</td>
                  <td>{r.overrides}</td>
                  <td>{pct(r.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {calibration.length > 0 && (
        <section className="panel">
          <h2>Threshold calibration</h2>
          <p className="muted">
            Whether the override rate has been durably low enough to <em>propose</em> loosening the
            queue threshold <code>T</code> from {T_LOOSEN_STEP.from} to {T_LOOSEN_STEP.to}. The bar:
            rate ≤ {pct(T_CALIBRATION_BAR.maxOverrideRate)} over ≥ {T_CALIBRATION_BAR.minDecided}{' '}
            decisions spanning ≥ {T_CALIBRATION_BAR.minSpanDays} days. Eligibility is a signal, not an
            action — loosening <code>T</code> is done by hand and requires counsel sign-off. The
            warranty floor <code>F</code> stays 1.0 and is never part of this.
          </p>
          <table>
            <thead>
              <tr>
                <th>Criterion</th>
                <th>Model</th>
                <th>Decided</th>
                <th>Rate</th>
                <th>Span (days)</th>
                <th>Readiness</th>
              </tr>
            </thead>
            <tbody>
              {calibration.map(c => (
                <tr key={`cal-${c.criterion}-${c.model}`}>
                  <td>{c.criterion}</td>
                  <td className="muted">{c.model}</td>
                  <td>{c.decided}</td>
                  <td>{pct(c.rate)}</td>
                  <td>{c.spanDays}</td>
                  <td>{READINESS_LABEL[c.readiness]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {queued.length === 0 ? (
        <p className="panel muted">No proposals awaiting review.</p>
      ) : (
        queued.map(p => (
          <section className="panel" key={p.id}>
            <h2 style={{ marginBottom: '0.25rem' }}>
              {repoName.get(p.repoId) ?? `repo ${p.repoId}`} — <code>{p.path}:{p.locator}</code>
            </h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Confidence {pct(p.confidence)} · {p.model}
            </p>
            {p.diff && (
              <pre aria-label="Proposed source change" style={{ overflowX: 'auto' }}>
                {p.diff}
              </pre>
            )}
            {p.rationale && <p className="muted">Rationale: {p.rationale}</p>}

            <form
              method="post"
              action={`/api/installations/${id}/approvals/${p.id}/decide`}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
            >
              <label>
                Alt text (edit before approving if needed)
                <input type="text" name="editedValue" defaultValue={p.altText} style={{ width: '100%' }} />
              </label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="submit" name="decision" value="approved">
                  Approve
                </button>
                <button type="submit" name="decision" value="rejected" className="secondary">
                  Reject
                </button>
              </div>
            </form>
          </section>
        ))
      )}
    </main>
  );
}
