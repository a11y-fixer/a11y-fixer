// A read-only HTTP client for the a11y-fixer backend's token-authenticated GET
// endpoints. This is the ONLY way the MCP server touches backend state, and it
// is deliberately read-only: there is NO method that targets the signing /
// approval (`.../decide`) route. The MCP surface can feed proposals in and read
// state out; it can never sign or warrant. See issue #106.

type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The ledger conformance read model, as returned by the backend GET route. */
export interface ConformanceStatus {
  ok: boolean;
  subjects: unknown[];
}

/** A queued/decided semantic proposal, as returned by the backend GET route. */
export interface ApprovalQueue {
  proposals: unknown[];
}

export class BackendClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}

  private async get(path: string): Promise<unknown> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/json',
      },
    });
    if (res.status === 401) {
      throw new Error('Unauthorized (401): check A11Y_API_TOKEN (and that it is not revoked or expired).');
    }
    if (res.status === 404) {
      throw new Error(
        'Not found (404): the token has no access to this installation, or the installation id is wrong.',
      );
    }
    if (!res.ok) {
      throw new Error(`Backend request to ${path} failed with status ${res.status}.`);
    }
    return res.json();
  }

  /** Read-only: the approval queue for an installation (default status `queued`). */
  async listApprovals(installationId: number, status = 'queued'): Promise<ApprovalQueue> {
    const data = await this.get(
      `/api/installations/${installationId}/approvals?status=${encodeURIComponent(status)}`,
    );
    return data as ApprovalQueue;
  }

  /** Read-only: the signed-ledger conformance status for an installation. */
  async conformanceStatus(installationId: number): Promise<ConformanceStatus> {
    const data = await this.get(`/api/installations/${installationId}/conformance`);
    return data as ConformanceStatus;
  }
}
