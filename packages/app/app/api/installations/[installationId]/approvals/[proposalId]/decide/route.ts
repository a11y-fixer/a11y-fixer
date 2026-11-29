// Record a reviewer's decision on a queued alt-text proposal (approve / edit /
// reject). POST only, same-origin guarded, viewer-authorized, proposal-ownership
// checked. An approve mints a `human` claim that supersedes the semantic one; a
// reject records the decision only. See docs/conformance/phase-3-agent-plan.md.
import { NextResponse } from 'next/server';
import { getSignedInUser } from '../../../../../../lib/auth.js';
import { serviceRoleStore } from '../../../../../../lib/supabase.js';
import { env } from '../../../../../../lib/env.js';
import { isSameOrigin } from '../../../../../../../src/http/same-origin.js';
import { authorizeInstallationView } from '../../../../../../../src/auth/installations.js';
import { isWarranted } from '../../../../../../../src/entitlement/gate.js';
import { conformanceSigningConfigFromEnv } from '../../../../../../../src/conformance/keyring.js';
import {
  decideProposal,
  ProposalNotFoundError,
  ProposalAlreadyDecidedError,
  type ApprovalDeps,
} from '../../../../../../../src/conformance/approval-service.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const deps: ApprovalDeps = { now: () => new Date().toISOString() };

export async function POST(
  req: Request,
  { params }: { params: Promise<{ installationId: string; proposalId: string }> },
): Promise<Response> {
  const { installationId, proposalId } = await params;
  const id = Number(installationId);
  if (!Number.isInteger(id)) return new NextResponse('Not found', { status: 404 });

  if (!isSameOrigin(req.headers.get('origin'), env.appBaseUrl())) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const user = await getSignedInUser();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });

  const store = serviceRoleStore();
  const viewableIds = await store.listInstallationsForUser(user.id);
  if (!authorizeInstallationView(viewableIds, id)) {
    return new NextResponse('Not found', { status: 404 });
  }

  // The approval queue is a warranted-tier surface — a free installation may not
  // record decisions even though its members can view the installation.
  if (!(await isWarranted(store, id))) {
    return new NextResponse('Warranted tier required', { status: 403 });
  }

  // The proposal must belong to this installation (defense in depth over RLS).
  const proposal = await store.getSemanticProposal(proposalId);
  if (!proposal || proposal.installationId !== id) {
    return new NextResponse('Not found', { status: 404 });
  }

  const form = await req.formData();
  const decision = String(form.get('decision') ?? '');
  const editedValue = form.get('editedValue') === null ? null : String(form.get('editedValue'));
  if (decision !== 'approved' && decision !== 'rejected') {
    return new NextResponse('Bad request', { status: 400 });
  }

  try {
    await decideProposal(
      store,
      { proposalId, decision, editedValue, authorId: user.id },
      deps,
      conformanceSigningConfigFromEnv() ?? null,
    );
  } catch (err) {
    if (err instanceof ProposalNotFoundError) return new NextResponse('Not found', { status: 404 });
    if (err instanceof ProposalAlreadyDecidedError) {
      return new NextResponse('Proposal already decided', { status: 409 });
    }
    throw err;
  }

  return NextResponse.redirect(`${env.appBaseUrl()}/dashboard/${id}/approvals`, { status: 303 });
}
