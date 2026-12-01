// #106: machine-readable, token-authenticated approval queue for the MCP server's
// `list_approval_queue` tool. GET only, Bearer-token auth (NOT same-origin /
// session), viewer-authorized, warranted-tier gated like the dashboard approvals
// page. Read-only: decisions/signing stay on the sibling `[proposalId]/decide`
// POST route (session + same-origin), which this surface never touches.
import { NextResponse } from 'next/server';
import { serviceRoleStore } from '../../../../lib/supabase.js';
import { authenticateApiRequest } from '../../../../../src/auth/api-token.js';
import { authorizeInstallationView } from '../../../../../src/auth/installations.js';
import { isWarranted } from '../../../../../src/entitlement/gate.js';
import type { SemanticProposalStatus } from '../../../../../src/db/store.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const STATUSES: SemanticProposalStatus[] = ['queued', 'approved', 'rejected'];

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

  const viewableIds = await store.listInstallationsForUser(auth.userId);
  if (!authorizeInstallationView(viewableIds, id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  if (!(await isWarranted(store, id))) {
    return NextResponse.json({ error: 'not-warranted', proposals: [] }, { status: 403 });
  }

  const raw = new URL(req.url).searchParams.get('status') ?? 'queued';
  if (!STATUSES.includes(raw as SemanticProposalStatus)) {
    return NextResponse.json(
      { error: `invalid status "${raw}" (expected one of ${STATUSES.join(', ')})` },
      { status: 400 },
    );
  }

  const proposals = await store.listSemanticProposalsByInstallation(id, raw as SemanticProposalStatus);
  return NextResponse.json({ proposals });
}
