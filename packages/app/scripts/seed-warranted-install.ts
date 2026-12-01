// `conformance:seed-warranted` — put a fresh/arbitrary installation onto the
// warranted SLA tier for a live demo, without hand-writing SQL.
//
// The approvals queue and the decide route are both warranted-tier gated
// (isWarranted → account subscription → resolveTier). A brand-new install has no
// `subscriptions` row, so it resolves to `free` and the operator sees the upsell
// / a 403 on every decision. This script upserts the one subscription row that
// gate reads, keyed on the installation's own account id.
//
// It deliberately does NOT touch entitlement code: resolveTier only treats a plan
// as warranted when its id is warranted (src/entitlement/tier.ts). For a demo,
// enable the plan id WITHOUT a deploy by exporting the WARRANTED_PLAN_IDS env var
// (comma-separated) in this process and the app's environment — e.g.
// `WARRANTED_PLAN_IDS=42`. (The committed go-live switch is still adding the id to
// WARRANTED_PLAN_IDS in tier.ts, for all environments at once.) If the plan id you
// pass is not warranted by either path, the script says so and exits 1.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   pnpm --filter @a11y-fixer/app conformance:seed-warranted -- \
//     --installation 12345678 --plan 42 --plan-name "Warranted SLA (demo)"
//
//   # remove the seed again (soft-cancel, keeps history):
//   pnpm --filter @a11y-fixer/app conformance:seed-warranted -- --installation 12345678 --unseed
import { createClient } from '@supabase/supabase-js';
import { SupabaseStore, type SupabaseLike } from '../src/db/supabase-store.js';
import { isWarranted } from '../src/entitlement/gate.js';
import { isWarrantedPlan } from '../src/entitlement/tier.js';

function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`❌  ${name} is not set.`);
    process.exit(2);
  }
  return v;
}

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function intFlag(argv: string[], name: string): number | undefined {
  const raw = flag(argv, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n)) {
    console.error(`❌  ${name} must be an integer, got "${raw}".`);
    process.exit(2);
  }
  return n;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const installationId = intFlag(argv, '--installation');
  if (installationId === undefined) {
    console.error('❌  --installation <id> is required.');
    process.exit(2);
  }
  const unseed = argv.includes('--unseed');
  const planId = intFlag(argv, '--plan') ?? 1;
  const planName = flag(argv, '--plan-name') ?? 'Warranted SLA (demo seed)';

  const url = requiredEnv('SUPABASE_URL');
  const serviceRole = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const client = createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const store = new SupabaseStore(client as unknown as SupabaseLike);

  const installation = await store.getInstallation(installationId);
  if (!installation) {
    console.error(
      `❌  No installation ${installationId} on record. Install the GitHub App on the target account (and let the webhook land, or sign in once) before seeding.`,
    );
    process.exit(1);
  }

  if (unseed) {
    await store.cancelSubscription(installation.accountId, new Date().toISOString());
    console.log(
      `✅  Soft-cancelled the subscription for account ${installation.account} (#${installation.accountId}). Installation ${installationId} is back on the free tier.`,
    );
    process.exit(0);
  }

  await store.upsertSubscription({
    accountId: installation.accountId,
    account: installation.account,
    planId,
    planName,
    monthlyPriceInCents: 0,
    unitCount: 1,
    onFreeTrial: false,
    freeTrialEndsOn: null,
    nextBillingDate: null,
    cancelledAt: null,
  });
  console.log(
    `• Seeded subscription: account ${installation.account} (#${installation.accountId}) → plan ${planId} "${planName}".`,
  );

  if (!isWarrantedPlan(planId)) {
    console.error(
      `❌  Plan id ${planId} is not warranted, so the tier still resolves to "free".\n` +
        `    For a demo: export WARRANTED_PLAN_IDS=${planId} for this process AND the app's environment, then re-run.\n` +
        `    For go-live everywhere: add ${planId} to WARRANTED_PLAN_IDS in src/entitlement/tier.ts and deploy.`,
    );
    process.exit(1);
  }

  const warranted = await isWarranted(store, installationId);
  if (!warranted) {
    console.error('❌  Subscription seeded but the installation still does not resolve to warranted. Check the subscription row and WARRANTED_PLAN_IDS.');
    process.exit(1);
  }
  console.log(`✅  Installation ${installationId} now resolves to the warranted tier. The approvals queue is reachable.`);
  process.exit(0);
}

main().catch(err => {
  console.error(`❌  seed-warranted-install crashed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
});
