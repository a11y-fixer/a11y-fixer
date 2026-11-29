// The Remediation SLA view for an installation: covered (warranted) conformance
// pairs that regressed to `fail`, with the SLA clock on each — still open, past
// its deadline (breached), or already remediated (in time / late). Derived on read
// from the signed ledger (src/conformance/remediation-sla.ts); each chain is
// re-verified, so a tampered chain never masquerades as a clean SLA record.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSignedInUser } from '../../../lib/auth.js';
import { serviceRoleStore } from '../../../lib/supabase.js';
import { authorizeInstallationView } from '../../../../src/auth/installations.js';
import { isWarranted } from '../../../../src/entitlement/gate.js';
import { WarrantedUpsell } from '../WarrantedUpsell.js';
import { conformanceKeyringFromEnv } from '../../../../src/conformance/keyring.js';
import { repoIdOfSubjectKey, pathOfSubjectKey } from '../../../../src/conformance/claim.js';
import {
  slaIncidents,
  slaWindowMsFromEnv,
  type SlaIncident,
  type SlaStatus,
} from '../../../../src/conformance/remediation-sla.js';

export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<SlaStatus, string> = {
  breached: 'SLA breached',
  open: 'Open — within window',
  'remediated-late': 'Remediated (late)',
  'remediated-in-time': 'Remediated (in time)',
};

function day(iso: string): string {
  return iso.slice(0, 10);
}

function subjectLabel(subjectKey: string): string {
  if (subjectKey.includes('|flow:')) {
    const m = /\|flow:(.+)$/.exec(subjectKey);
    return m ? `flow ${m[1]}` : subjectKey;
  }
  return pathOfSubjectKey(subjectKey) ?? subjectKey;
}

export default async function SlaPage({ params }: { params: Promise<{ installationId: string }> }) {
  const { installationId } = await params;
  const id = Number(installationId);
  if (!Number.isInteger(id)) notFound();

  const user = await getSignedInUser();
  if (!user) {
    return (
      <main className="container">
        <p className="panel">
          <a href="/auth/login">Sign in with GitHub</a> to view the remediation SLA.
        </p>
      </main>
    );
  }

  const store = serviceRoleStore();
  const viewableIds = await store.listInstallationsForUser(user.id);
  if (!authorizeInstallationView(viewableIds, id)) notFound();

  if (!(await isWarranted(store, id))) {
    return <WarrantedUpsell installationId={id} feature="Remediation SLA" />;
  }

  const keyring = conformanceKeyringFromEnv();
  if (Object.keys(keyring).length === 0) {
    return (
      <main className="container">
        <p className="muted">
          <Link href={`/dashboard/${id}`}>← Repositories</Link>
        </p>
        <h1>Remediation SLA</h1>
        <p className="panel tone-warn">
          Ledger signing/verification isn&apos;t configured yet — the CONFORMANCE public key
          environment variable isn&apos;t set, so chains can&apos;t be verified.
        </p>
      </main>
    );
  }

  const repos = await store.listRepos(id);
  const repoName = new Map(repos.map(r => [r.repoId, r.fullName]));
  const owned = new Set(repos.map(r => r.repoId));

  const allKeys = await store.listSubjectKeys();
  const keys = allKeys.filter(k => {
    const rid = repoIdOfSubjectKey(k);
    return rid !== null && owned.has(rid);
  });

  const windowMs = slaWindowMsFromEnv();
  const windowDays = Math.round(windowMs / 86_400_000);
  const incidents = await slaIncidents(store, keyring, keys, new Date(), windowMs);

  const breached = incidents.filter(i => i.status === 'breached');
  const open = incidents.filter(i => i.status === 'open');
  const resolved = incidents.filter(i => i.status === 'remediated-in-time' || i.status === 'remediated-late');

  const repoOf = (i: SlaIncident) => repoName.get(repoIdOfSubjectKey(i.subjectKey) ?? -1) ?? 'repo …';

  return (
    <main className="container">
      <p className="muted">
        <Link href={`/dashboard/${id}`}>← Repositories</Link>
      </p>
      <h1>Remediation SLA</h1>
      <p className="muted">
        When a covered (warranted) conformance pair regresses to <code>fail</code>, the SLA promises a
        fix within the remediation window — and the signed ledger timestamps both the detection and the
        fix. This view is derived live from the ledger; each chain is re-verified on load.
      </p>

      <p className="panel tone-warn" role="note">
        <strong>Window: {windowDays} day{windowDays === 1 ? '' : 's'} (placeholder).</strong> The
        remediation window is not yet legally ratified — it is a sign-off item in the Phase 4 warranty
        plan (set via the <code>SLA_WINDOW_DAYS</code> env var until then). Do not present these SLA
        states as warranted commitments.
      </p>

      <p className="muted">
        {breached.length} breached · {open.length} open · {resolved.length} remediated.
      </p>

      {incidents.length === 0 ? (
        <p className="panel muted">
          No regressions on any covered pair. Every warranted conformance claim is holding.
        </p>
      ) : (
        <div className="panel" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Repository</th>
                <th>Subject</th>
                <th>Criterion</th>
                <th>Detected</th>
                <th>Due</th>
                <th>Remediated</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map(i => {
                const tone =
                  i.status === 'breached' || i.status === 'remediated-late'
                    ? 'tone-warn'
                    : i.status === 'remediated-in-time'
                      ? 'tone-good'
                      : undefined;
                return (
                  <tr key={`${i.subjectKey}:${i.criterion}:${i.detectedAt}`}>
                    <td>{repoOf(i)}</td>
                    <td className="muted">{subjectLabel(i.subjectKey)}</td>
                    <td>{i.criterion}</td>
                    <td className="muted">{day(i.detectedAt)}</td>
                    <td className="muted">{day(i.deadline)}</td>
                    <td className="muted">{i.remediatedAt ? day(i.remediatedAt) : '—'}</td>
                    <td className={tone}>{STATUS_LABEL[i.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
