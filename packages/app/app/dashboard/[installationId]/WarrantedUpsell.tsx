// Shown in place of a warranted-tier surface (ledger, approval queue, …) when
// an installation is on the free tier. Keep the copy here so every gated surface
// presents the same upsell.
import Link from 'next/link';

export function WarrantedUpsell({ installationId, feature }: { installationId: number; feature: string }) {
  return (
    <main className="container">
      <p className="muted">
        <Link href={`/dashboard/${installationId}`}>← Repositories</Link>
      </p>
      <h1>{feature}</h1>
      <p className="panel tone-warn">
        {feature} is part of the <strong>warranted SLA tier</strong>. Your installation is on the free
        tier, which keeps the scanner, fixers, CLI, and GitHub Action free forever. The warranted tier
        adds the signed conformance ledger, the alt-text approval queue, and continuous monitoring with
        a remediation SLA backing a queryable conformance statement.
      </p>
    </main>
  );
}
