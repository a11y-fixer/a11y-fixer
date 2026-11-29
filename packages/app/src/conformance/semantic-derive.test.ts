import { describe, it, expect } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { SEMANTIC_PROPOSAL_SCHEMA, type AltTextProposal } from '@a11y-fixer/core/semantic';
import { parseSemanticReport, semanticDerive, deriveSemantic } from './semantic-derive.js';
import { SEMANTIC_QUEUE_THRESHOLD } from '@a11y-fixer/core/semantic';
import { componentSubjectKey } from './claim.js';
import { MemoryStore } from '../db/memory-store.js';
import { writeClaims } from './ledger.js';

const REPO = 42;
const AT = '2026-03-01T00:00:00Z';
const GOOD_CONTEXT = '<section class="product"><h2>Spring jacket</h2><img src="jacket.jpg"></section>';

const kp = generateKeyPairSync('ed25519');
const PEM = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const KEY_ID = 'conformance-2026';

function proposal(over: Partial<AltTextProposal> = {}): AltTextProposal {
  return {
    path: 'src/Product.tsx',
    locator: 'line:12',
    altText: 'A model wearing the spring jacket outdoors',
    confidence: 0.82,
    rationale: 'The surrounding product section names a spring jacket.',
    context: GOOD_CONTEXT,
    filename: 'jacket.jpg',
    diff: '- <img src="jacket.jpg">\n+ <img src="jacket.jpg" alt="A model wearing the spring jacket outdoors">',
    ...over,
  };
}

function report(proposals: AltTextProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'alt-text-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — the backend gate', () => {
  it('emits a semantic pass claim (confidence < 1) with agent-rationale evidence', () => {
    const drafts = semanticDerive(report([proposal()]), REPO, AT);
    expect(drafts).toHaveLength(1);
    const d = drafts[0];
    expect(d.body).toMatchObject({
      subjectKind: 'component',
      subjectKey: componentSubjectKey(REPO, 'src/Product.tsx', 'line:12'),
      criterion: '1.1.1',
      method: 'semantic',
      state: 'pass',
      level: 'A',
      assertedBy: 'alt-text-agent/1',
      assertedAt: AT,
    });
    expect(d.body.confidence).toBeLessThan(1);
    expect(d.body.confidence).toBeCloseTo(0.82);
    expect(d.evidence?.type).toBe('agent-rationale');
    expect((d.evidence?.blob as { selfReportedConfidence: number }).selfReportedConfidence).toBe(0.82);
  });

  it('caps an over-confident (>=1) self-report strictly below the warranty floor', () => {
    const drafts = semanticDerive(report([proposal({ confidence: 1 })]), REPO, AT);
    expect(drafts[0].body.confidence).toBe(0.99);
  });

  it('declines (no claim) when the deterministic veto floor fires', () => {
    // filename-only derivation → vetoed → no positive belief → no claim.
    const filenameOnly = proposal({ altText: 'jacket', filename: 'jacket.jpg' });
    // empty context → vetoed.
    const noContext = proposal({ locator: 'line:20', context: '   ' });
    // degenerate refusal output → vetoed.
    const refusal = proposal({ locator: 'line:30', altText: "I'm sorry, I cannot describe this image" });
    expect(semanticDerive(report([filenameOnly, noContext, refusal]), REPO, AT)).toEqual([]);
  });

  it('marks proposals at/above the threshold T as queued, below as not', async () => {
    const above = proposal({ locator: 'line:1', confidence: SEMANTIC_QUEUE_THRESHOLD + 0.2 });
    const below = proposal({ locator: 'line:2', confidence: SEMANTIC_QUEUE_THRESHOLD - 0.2 });
    const derivations = deriveSemantic(report([above, below]), REPO, AT);
    const byLocator = new Map(derivations.map(d => [d.proposal.locator, d.proposal]));
    expect(byLocator.get('line:1')!.queued).toBe(true);
    expect(byLocator.get('line:2')!.queued).toBe(false);
    // Both still mint a signed claim (below-T is claimed but flagged, not queued).
    expect(derivations).toHaveLength(2);
  });

  it('a signed semantic claim is re-derivable to the same id (idempotent)', async () => {
    const run = async () => {
      const store = new MemoryStore();
      const drafts = semanticDerive(report([proposal()]), REPO, AT);
      const [signed] = await writeClaims({ store, drafts, signingKeyPem: PEM, keyId: KEY_ID });
      return signed.id;
    };
    expect(await run()).toBe(await run());
  });
});

describe('parseSemanticReport — untrusted input', () => {
  it('returns null for absent / non-JSON / wrong-schema text', () => {
    expect(parseSemanticReport(null)).toBeNull();
    expect(parseSemanticReport('not json')).toBeNull();
    expect(parseSemanticReport(JSON.stringify({ schema: 'other', proposals: [] }))).toBeNull();
  });

  it('drops malformed proposals individually, keeping the valid ones', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'alt-text-agent',
      agentVersion: '1',
      proposals: [
        proposal(),
        { path: 'x', locator: 'y' /* missing required fields */ },
        { ...proposal({ locator: 'line:2' }), confidence: 'high' }, // wrong type
      ],
    });
    const parsed = parseSemanticReport(text);
    expect(parsed?.proposals).toHaveLength(1);
    expect(parsed?.proposals[0].locator).toBe('line:12');
  });
});
