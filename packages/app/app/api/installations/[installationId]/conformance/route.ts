// #106: machine-readable, token-authenticated conformance status for the MCP
// server's `check_conformance_status` tool. GET only, Bearer-token auth (NOT
// same-origin / session — there is no browser), viewer-authorized, warranted-tier
// gated like the dashboard ledger page. Read-only: it never writes or signs.
import { NextResponse } from 'next/server';
import { serviceRoleStore } from '../../../../lib/supabase.js';
import { authenticateApiRequest } from '../../../../../src/auth/api-token.js';
import { authorizeInstallationView } from '../../../../../src/auth/installations.js';
import { isWarranted } from '../../../../../src/entitlement/gate.js';
import { conformanceKeyringFromEnv } from '../../../../../src/conformance/keyring.js';
import { buildLedgerReadModel } from '../../../../../src/conformance/ledger-verify.js';
import { installationSubjectKeys } from '../../../../../src/conformance/installation-ledger.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ installationId: string }> },
): Promise<Response> {
  const { installationId } = await params;
  const id = Number(installationId);
  if (!Number.isInteger(id)) return new NextResponse('Not found', { status: 404 });

  const store = serviceRoleStore();
  const auth = await authenticateApiRequest(store, req.headers.get('authorization'));
  if (!auth) return new NextResponse('Unauthorized', { status: 401 });

  // 404 (not 403) so a crafted id can't confirm an installation exists.
  const viewableIds = await store.listInstallationsForUser(auth.userId);
  if (!authorizeInstallationView(viewableIds, id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  // The ledger is a warranted-tier surface (same gate as the dashboard page).
  if (!(await isWarranted(store, id))) {
    return NextResponse.json({ error: 'not-warranted', ok: false, subjects: [] }, { status: 403 });
  }

  const keyring = conformanceKeyringFromEnv();
  if (Object.keys(keyring).length === 0) {
    return NextResponse.json(
      { error: 'ledger-not-configured', ok: false, subjects: [] },
      { status: 503 },
    );
  }

  const keys = await installationSubjectKeys(store, id);
  const model = await buildLedgerReadModel(store, keyring, keys);
  return NextResponse.json(model);
}
