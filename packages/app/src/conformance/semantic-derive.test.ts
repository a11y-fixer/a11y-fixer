import { describe, it, expect } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import {
  SEMANTIC_PROPOSAL_SCHEMA,
  type AltTextProposal,
  type LinkNameProposal,
  type LinkOnlyProposal,
  type SensoryInstructionProposal,
  type DescriptiveTextProposal,
  type ImageTextProposal,
  type ErrorSuggestionProposal,
  type SemanticProposal,
} from '@a11y-fixer/core/semantic';
import {
  parseSemanticReport,
  semanticDerive,
  deriveSemantic,
  semanticTelemetry,
} from './semantic-derive.js';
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

describe('semanticTelemetry — veto + drift observability', () => {
  it('guards an empty report', () => {
    expect(semanticTelemetry(report([]))).toEqual({
      total: 0,
      vetoed: 0,
      admitted: 0,
      queued: 0,
      duplicateSubjects: 0,
      vetoReasons: {
        'empty-context': 0,
        'degenerate-output': 0,
        'low-signal': 0,
        'filename-only': 0,
        'href-only': 0,
        'sensory-only': 0,
        'not-text-image': 0,
      },
      drift: { count: 0, mean: 0, max: 0 },
    });
  });

  it('counts totals, per-reason vetoes, queued, and drift over all proposals', () => {
    const t = semanticTelemetry(
      report([
        // admitted + queued: gated 0.8, self 0.8 → drift 0
        proposal({ locator: 'a', confidence: 0.8 }),
        // admitted + not queued: gated 0.3 (< T), self 0.3 → drift 0
        proposal({ locator: 'b', confidence: 0.3, altText: 'A red bicycle on a wall' }),
        // vetoed empty-context: self 0.82 gated to 0 → drift 0.82 (confidently-wrong)
        proposal({ locator: 'c', context: '  ' }),
        // vetoed low-signal: self 0.82 → drift 0.82
        proposal({ locator: 'd', altText: 'image' }),
        // vetoed filename-only: self 0.82 → drift 0.82
        proposal({ locator: 'e', altText: 'jacket', filename: 'jacket.jpg' }),
      ]),
    );
    expect(t.total).toBe(5);
    expect(t.vetoed).toBe(3);
    expect(t.admitted).toBe(2);
    expect(t.queued).toBe(1);
    expect(t.vetoReasons).toEqual({
      'empty-context': 1,
      'degenerate-output': 0,
      'low-signal': 1,
      'filename-only': 1,
      'href-only': 0,
      'sensory-only': 0,
      'not-text-image': 0,
    });
    expect(t.drift.count).toBe(5);
    expect(t.drift.max).toBeCloseTo(0.82); // a vetoed 0.82 self-report gated to 0
    expect(t.drift.mean).toBeCloseTo((0.82 * 3) / 5); // three vetoed @0.82, two @0
  });

  it('does not count the 0.99 warranty-ceiling clamp as drift', () => {
    // An admitted proposal self-reporting 1.0 is gated to 0.99 (the ceiling), but
    // that clamp is not miscalibration — drift must stay 0. Only the veto floor
    // produces drift.
    const t = semanticTelemetry(report([proposal({ locator: 'a', confidence: 1 })]));
    expect(t.admitted).toBe(1);
    expect(t.vetoed).toBe(0);
    expect(t.drift).toEqual({ count: 1, mean: 0, max: 0 });
  });

  it('matches the backend gate: emitted claims equal admitted minus dropped duplicates', () => {
    const r = report([
      proposal({ locator: 'a', confidence: 0.8 }),
      proposal({ locator: 'b', altText: 'image' }), // low-signal → declined
      proposal({ locator: 'c', confidence: 0.3, altText: 'A red bicycle on a wall' }),
    ]);
    const t = semanticTelemetry(r);
    expect(t.duplicateSubjects).toBe(0);
    expect(t.admitted - t.duplicateSubjects).toBe(deriveSemantic(r, REPO, AT).length);
  });

  it('counts a duplicate (path,locator) admitted proposal as a dropped subject', () => {
    // Two claim-producing proposals for the SAME node — the invariant that keeps the
    // telemetry honest with what deriveSemantic actually claims (first-wins dedup).
    const r = report([
      proposal({ locator: 'line:12', confidence: 0.8 }),
      proposal({ locator: 'line:12', confidence: 0.9, altText: 'A different description' }),
    ]);
    const t = semanticTelemetry(r);
    expect(t.admitted).toBe(2);
    expect(t.duplicateSubjects).toBe(1);
    expect(t.queued).toBe(1); // only the surviving (first) claim is queued
    expect(t.admitted - t.duplicateSubjects).toBe(deriveSemantic(r, REPO, AT).length);
  });
});

describe('deriveSemantic — duplicate (path,locator) proposals (A9)', () => {
  it('drops a later duplicate node, keeping the first claim-producing proposal', () => {
    const derivations = deriveSemantic(
      report([
        proposal({ path: 'src/P.tsx', locator: 'line:12', altText: 'First description of the image' }),
        proposal({ path: 'src/P.tsx', locator: 'line:12', altText: 'Second description, same node' }),
      ]),
      REPO,
      AT,
    );
    expect(derivations).toHaveLength(1);
    expect(derivations[0].proposal.subjectKey).toBe(
      componentSubjectKey(REPO, 'src/P.tsx', 'line:12'),
    );
    expect(derivations[0].proposal.altText).toBe('First description of the image');
    // Unique subjectKeys in the batch → the ingest correlation Map is lossless.
    const subjects = derivations.map(d => d.proposal.subjectKey);
    expect(new Set(subjects).size).toBe(subjects.length);
  });

  it('does not let an earlier VETOED proposal consume the node\'s single claim slot', () => {
    // First proposal for the node is vetoed (empty context → no claim); the second,
    // valid proposal for the same node must still be emitted.
    const derivations = deriveSemantic(
      report([
        proposal({ path: 'src/P.tsx', locator: 'line:12', context: '   ' }),
        proposal({ path: 'src/P.tsx', locator: 'line:12', altText: 'A valid description', confidence: 0.8 }),
      ]),
      REPO,
      AT,
    );
    expect(derivations).toHaveLength(1);
    expect(derivations[0].proposal.altText).toBe('A valid description');
  });

  it('keeps distinct nodes (regression: dedup is scoped to true collisions)', () => {
    const derivations = deriveSemantic(
      report([
        proposal({ locator: 'line:1', confidence: 0.8 }),
        proposal({ locator: 'line:2', confidence: 0.8 }),
      ]),
      REPO,
      AT,
    );
    expect(derivations).toHaveLength(2);
  });
});

const LINK_CONTEXT = '<nav><a href="/pricing">read more</a> about our Enterprise plans</nav>';

function linkProposal(over: Partial<LinkNameProposal> = {}): LinkNameProposal {
  return {
    criterion: '2.4.4',
    path: 'src/Nav.tsx',
    locator: 'line:8',
    linkText: 'See Enterprise pricing plans',
    confidence: 0.78,
    rationale: 'The surrounding nav is about Enterprise plans and the href is /pricing.',
    context: LINK_CONTEXT,
    href: '/pricing',
    diff: '- <a href="/pricing">read more</a>\n+ <a href="/pricing">See Enterprise pricing plans</a>',
    ...over,
  };
}

function linkReport(proposals: LinkNameProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'link-name-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — 2.4.4 link purpose (criterion routing)', () => {
  it('emits a semantic 2.4.4 pass claim with linkText/href evidence', () => {
    const derivations = deriveSemantic(linkReport([linkProposal()]), REPO, AT);
    expect(derivations).toHaveLength(1);
    const { draft, proposal } = derivations[0];
    expect(draft.body).toMatchObject({
      subjectKind: 'component',
      subjectKey: componentSubjectKey(REPO, 'src/Nav.tsx', 'line:8'),
      criterion: '2.4.4',
      method: 'semantic',
      state: 'pass',
      level: 'A',
      assertedBy: 'link-name-agent/1',
    });
    expect(draft.body.confidence).toBeCloseTo(0.78);
    const blob = draft.evidence?.blob as { linkText: string; href: string | null };
    expect(blob.linkText).toBe('See Enterprise pricing plans');
    expect(blob.href).toBe('/pricing');
    // The human-facing value rides the generic `altText` field.
    expect(proposal.altText).toBe('See Enterprise pricing plans');
    expect(proposal.criterion).toBe('2.4.4');
  });

  it('declines (no claim) when the link veto floor fires', () => {
    const empty = linkProposal({ locator: 'line:1', context: '   ' }); // empty-context
    const stillGeneric = linkProposal({ locator: 'line:2', linkText: 'read more' }); // low-signal
    const slugEcho = linkProposal({ locator: 'line:3', linkText: 'pricing', href: '/pricing' }); // href-only
    expect(semanticDerive(linkReport([empty, stillGeneric, slugEcho]), REPO, AT)).toEqual([]);
  });

  it('counts href-only vetoes in telemetry and keeps alt-text + link claims on the same node distinct', () => {
    const t = semanticTelemetry(linkReport([linkProposal({ linkText: 'pricing', href: '/pricing' })]));
    expect(t.vetoed).toBe(1);
    expect(t.vetoReasons['href-only']).toBe(1);

    // An alt-text and a link proposal sharing (path, locator) are different subjects
    // (criterion-scoped dedup) — both produce a claim.
    const mixed = {
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'mixed',
      agentVersion: '1',
      proposals: [
        proposal({ path: 'src/X.tsx', locator: 'line:3' }),
        linkProposal({ path: 'src/X.tsx', locator: 'line:3' }),
      ],
    };
    const derivations = deriveSemantic(mixed as never, REPO, AT);
    expect(derivations.map(d => d.proposal.criterion).sort()).toEqual(['1.1.1', '2.4.4']);
  });
});

function linkOnlyProposal(over: Partial<LinkOnlyProposal> = {}): LinkOnlyProposal {
  return {
    criterion: '2.4.9',
    path: 'src/Footer.tsx',
    locator: 'line:12',
    linkText: 'Download the 2024 annual report (PDF)',
    confidence: 0.82,
    rationale: 'The href points at the annual report PDF; the text now stands alone.',
    context: LINK_CONTEXT,
    href: '/files/annual-2024.pdf',
    diff: '- <a href="/files/annual-2024.pdf">read more</a>\n+ <a href="/files/annual-2024.pdf">Download the 2024 annual report (PDF)</a>',
    ...over,
  };
}

function linkOnlyReport(proposals: LinkOnlyProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'link-only-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — 2.4.9 link purpose link only (AAA, below-floor)', () => {
  it('emits an AAA semantic pass claim that always escalates to a human (queued)', () => {
    const derivations = deriveSemantic(linkOnlyReport([linkOnlyProposal()]), REPO, AT);
    expect(derivations).toHaveLength(1);
    const { draft, proposal } = derivations[0];
    expect(draft.body).toMatchObject({
      criterion: '2.4.9',
      method: 'semantic',
      state: 'pass',
      level: 'AAA',
      assertedBy: 'link-only-agent/1',
    });
    // Below the warranty floor — confidence clamped under 1, never warranted.
    expect(draft.body.confidence).toBeLessThan(1);
    expect(draft.body.confidence).toBeCloseTo(0.82);
    // T = 0 override: every admitted 2.4.9 proposal is routed to a human.
    expect(proposal.queued).toBe(true);
    expect(proposal.criterion).toBe('2.4.9');
  });

  it('judges the link text ALONE — an empty surrounding context is not a veto', () => {
    const noContext = linkOnlyProposal({ context: '   ' });
    const derivations = deriveSemantic(linkOnlyReport([noContext]), REPO, AT);
    expect(derivations).toHaveLength(1); // 2.4.4 would decline here; 2.4.9 does not
    expect(derivations[0].draft.body.level).toBe('AAA');
  });

  it('declines (no claim) when the link text still says nothing on its own', () => {
    const stillGeneric = linkOnlyProposal({ locator: 'line:2', linkText: 'read more' }); // low-signal
    const slugEcho = linkOnlyProposal({ locator: 'line:3', linkText: 'annual', href: '/annual' }); // href-only
    expect(semanticDerive(linkOnlyReport([stillGeneric, slugEcho]), REPO, AT)).toEqual([]);
  });
});

const SENSORY_CONTEXT = '<main>A toolbar with a Save button on the right.</main>';

function sensoryProposal(over: Partial<SensoryInstructionProposal> = {}): SensoryInstructionProposal {
  return {
    criterion: '1.3.3',
    path: 'docs/help.html',
    locator: 'line:5',
    instructionText: 'Click the "Save" button to continue',
    original: 'Click the green button on the right to continue',
    confidence: 0.74,
    rationale: 'The toolbar names a Save button.',
    context: SENSORY_CONTEXT,
    diff: '- Click the green button on the right\n+ Click the "Save" button',
    ...over,
  };
}

function sensoryReport(proposals: SensoryInstructionProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'sensory-characteristics-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — 1.3.3 sensory characteristics (criterion routing)', () => {
  it('emits a semantic 1.3.3 pass claim with instructionText evidence', () => {
    const derivations = deriveSemantic(sensoryReport([sensoryProposal()]), REPO, AT);
    expect(derivations).toHaveLength(1);
    const { draft, proposal } = derivations[0];
    expect(draft.body).toMatchObject({
      subjectKind: 'component',
      subjectKey: componentSubjectKey(REPO, 'docs/help.html', 'line:5'),
      criterion: '1.3.3',
      method: 'semantic',
      state: 'pass',
      level: 'A',
      assertedBy: 'sensory-characteristics-agent/1',
    });
    expect(draft.body.confidence).toBeCloseTo(0.74);
    const blob = draft.evidence?.blob as { instructionText: string; original: string };
    expect(blob.instructionText).toBe('Click the "Save" button to continue');
    expect(blob.original).toBe('Click the green button on the right to continue');
    // The human-facing value rides the generic `altText` field.
    expect(proposal.altText).toBe('Click the "Save" button to continue');
    expect(proposal.criterion).toBe('1.3.3');
  });

  it('declines (no claim) when the sensory veto floor fires', () => {
    const empty = sensoryProposal({ locator: 'line:1', context: '   ' }); // empty-context
    const stillSensory = sensoryProposal({
      locator: 'line:2',
      instructionText: 'Click the green button on the right',
    }); // sensory-only
    expect(semanticDerive(sensoryReport([empty, stillSensory]), REPO, AT)).toEqual([]);
  });

  it('counts sensory-only vetoes in telemetry', () => {
    const t = semanticTelemetry(
      sensoryReport([sensoryProposal({ instructionText: 'Click the green button on the right' })]),
    );
    expect(t.vetoed).toBe(1);
    expect(t.vetoReasons['sensory-only']).toBe(1);
  });
});

describe('parseSemanticReport — 1.3.3 sensory characteristics', () => {
  it('validates and routes a 1.3.3 proposal by its criterion field', () => {
    const parsed = parseSemanticReport(JSON.stringify(sensoryReport([sensoryProposal()])));
    expect(parsed?.proposals).toHaveLength(1);
    const p = parsed!.proposals[0] as SensoryInstructionProposal;
    expect(p.criterion).toBe('1.3.3');
    expect(p.instructionText).toBe('Click the "Save" button to continue');
    expect(p.original).toBe('Click the green button on the right to continue');
  });

  it('drops a 1.3.3 proposal missing its instructionText/original fields', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'sensory-characteristics-agent',
      agentVersion: '1',
      proposals: [{ criterion: '1.3.3', path: 'x', locator: 'y', confidence: 0.8, rationale: 'r', context: 'c' }],
    });
    expect(parseSemanticReport(text)?.proposals).toHaveLength(0);
  });
});

const DESCRIPTIVE_CONTEXT = '<section>…Enterprise pricing tiers…</section>';

function descriptiveProposal(over: Partial<DescriptiveTextProposal> = {}): DescriptiveTextProposal {
  return {
    criterion: '2.4.6',
    path: 'app/page.tsx',
    locator: 'line:12',
    descriptiveText: 'Enterprise pricing plans',
    original: 'Section',
    confidence: 0.72,
    rationale: 'The section lists Enterprise pricing tiers.',
    context: DESCRIPTIVE_CONTEXT,
    diff: '- <h2>Section</h2>\n+ <h2>Enterprise pricing plans</h2>',
    ...over,
  };
}

function descriptiveReport(proposals: DescriptiveTextProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'descriptive-text-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — 2.4.6 headings and labels (criterion routing)', () => {
  it('emits a semantic 2.4.6 pass claim with descriptiveText evidence', () => {
    const derivations = deriveSemantic(descriptiveReport([descriptiveProposal()]), REPO, AT);
    expect(derivations).toHaveLength(1);
    const { draft, proposal } = derivations[0];
    expect(draft.body).toMatchObject({
      subjectKind: 'component',
      subjectKey: componentSubjectKey(REPO, 'app/page.tsx', 'line:12'),
      criterion: '2.4.6',
      method: 'semantic',
      state: 'pass',
      level: 'AA',
      assertedBy: 'descriptive-text-agent/1',
    });
    expect(draft.body.confidence).toBeCloseTo(0.72);
    const blob = draft.evidence?.blob as { descriptiveText: string; original: string };
    expect(blob.descriptiveText).toBe('Enterprise pricing plans');
    expect(blob.original).toBe('Section');
    expect(proposal.altText).toBe('Enterprise pricing plans'); // generic value field
    expect(proposal.criterion).toBe('2.4.6');
  });

  it('declines (no claim) when the headings/labels veto floor fires', () => {
    const empty = descriptiveProposal({ locator: 'line:1', context: '   ' }); // empty-context
    const stillVague = descriptiveProposal({ locator: 'line:2', descriptiveText: 'Section' }); // low-signal
    expect(semanticDerive(descriptiveReport([empty, stillVague]), REPO, AT)).toEqual([]);
  });
});

describe('parseSemanticReport — 2.4.6 headings and labels', () => {
  it('validates and routes a 2.4.6 proposal by its criterion field', () => {
    const parsed = parseSemanticReport(JSON.stringify(descriptiveReport([descriptiveProposal()])));
    expect(parsed?.proposals).toHaveLength(1);
    const p = parsed!.proposals[0] as DescriptiveTextProposal;
    expect(p.criterion).toBe('2.4.6');
    expect(p.descriptiveText).toBe('Enterprise pricing plans');
    expect(p.original).toBe('Section');
  });

  it('drops a 2.4.6 proposal missing its descriptiveText/original fields', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'descriptive-text-agent',
      agentVersion: '1',
      proposals: [{ criterion: '2.4.6', path: 'x', locator: 'y', confidence: 0.8, rationale: 'r', context: 'c' }],
    });
    expect(parseSemanticReport(text)?.proposals).toHaveLength(0);
  });
});

describe('parseSemanticReport — untrusted input', () => {
  it('validates and routes a 2.4.4 proposal by its criterion field', () => {
    const text = JSON.stringify(linkReport([linkProposal()]));
    const parsed = parseSemanticReport(text);
    expect(parsed?.proposals).toHaveLength(1);
    const p = parsed!.proposals[0] as LinkNameProposal;
    expect(p.criterion).toBe('2.4.4');
    expect(p.linkText).toBe('See Enterprise pricing plans');
  });

  it('drops a 2.4.4 proposal missing its linkText/href fields', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'link-name-agent',
      agentVersion: '1',
      proposals: [{ criterion: '2.4.4', path: 'x', locator: 'y', confidence: 0.8, rationale: 'r', context: 'c' }],
    });
    expect(parseSemanticReport(text)?.proposals).toHaveLength(0);
  });

  it('drops a proposal with an unknown criterion', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'x',
      agentVersion: '1',
      proposals: [{ criterion: '9.9.9', path: 'x', locator: 'y', confidence: 0.8, rationale: 'r', context: 'c' }],
    });
    expect(parseSemanticReport(text)?.proposals).toHaveLength(0);
  });
});

describe('parseSemanticReport — untrusted input (alt text)', () => {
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

describe('semanticDerive — 1.4.5 images of text (vision producer)', () => {
  function imageProposal(over: Partial<ImageTextProposal> = {}): ImageTextProposal {
    return {
      criterion: '1.4.5',
      path: 'src/Hero.tsx',
      locator: 'line:7',
      isTextImage: true,
      text: 'Summer Sale — 50% Off',
      confidence: 0.82,
      rationale: 'The image is a stylized headline.',
      context: 'Image element: <img src="summer-banner.png">',
      filename: 'summer-banner.png',
      diff: null,
      ...over,
    };
  }
  function imgReport(proposals: ImageTextProposal[]) {
    return {
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'images-of-text-agent',
      agentVersion: '1',
      proposals: proposals as SemanticProposal[],
    };
  }

  it('parseProposal round-trips a 1.4.5 proposal and rejects a malformed one', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'images-of-text-agent',
      agentVersion: '1',
      proposals: [
        imageProposal(),
        imageProposal({ locator: 'line:8', isTextImage: 'yes' as unknown as boolean }), // bad type
      ],
    });
    const parsed = parseSemanticReport(text);
    expect(parsed?.proposals).toHaveLength(1);
    expect(parsed?.proposals[0]).toMatchObject({ criterion: '1.4.5', isTextImage: true, text: 'Summer Sale — 50% Off' });
  });

  it('emits a semantic pass claim with the extracted text as the value', () => {
    const [d] = deriveSemantic(imgReport([imageProposal()]), REPO, AT);
    expect(d.draft.body).toMatchObject({ criterion: '1.4.5', method: 'semantic', state: 'pass', level: 'AA' });
    expect(d.proposal.altText).toBe('Summer Sale — 50% Off');
    expect((d.draft.evidence?.blob as { isTextImage: boolean }).isTextImage).toBe(true);
  });

  it('declines (no claim) when the model judged it is not an image of text', () => {
    expect(deriveSemantic(imgReport([imageProposal({ isTextImage: false, text: '' })]), REPO, AT)).toHaveLength(0);
  });

  it('FORCE-QUEUES every admitted 1.4.5 proposal, even below the default threshold T', () => {
    // A low gated confidence that would NOT queue for a text criterion (0.2 < 0.5)…
    const [d] = deriveSemantic(imgReport([imageProposal({ confidence: 0.2 })]), REPO, AT);
    expect(d.proposal.confidence).toBeCloseTo(0.2);
    // …is still routed to a human, because the backend can't re-verify the pixels.
    expect(d.proposal.queued).toBe(true);
  });

  it('telemetry counts the not-text-image veto and force-queues admitted proposals', () => {
    const t = semanticTelemetry(
      imgReport([
        imageProposal({ confidence: 0.2 }), // admitted + force-queued
        imageProposal({ locator: 'line:9', isTextImage: false, text: '' }), // vetoed
      ]),
    );
    expect(t.admitted).toBe(1);
    expect(t.queued).toBe(1);
    expect(t.vetoed).toBe(1);
    expect(t.vetoReasons['not-text-image']).toBe(1);
  });
});

const ERROR_CONTEXT = '<input type="email" name="email" /><span role="alert">Invalid</span>';

function errorSuggestionProposal(over: Partial<ErrorSuggestionProposal> = {}): ErrorSuggestionProposal {
  return {
    criterion: '3.3.3',
    path: 'app/SignupForm.tsx',
    locator: 'line:34',
    suggestionText: 'Enter an email like name@example.com',
    original: 'Invalid',
    confidence: 0.7,
    rationale: 'The field is an email input.',
    context: ERROR_CONTEXT,
    diff: '- <span role="alert">Invalid</span>\n+ <span role="alert">Enter an email like name@example.com</span>',
    ...over,
  };
}

function errorSuggestionReport(proposals: ErrorSuggestionProposal[]) {
  return { schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'error-suggestion-agent', agentVersion: '1', proposals };
}

describe('semanticDerive — 3.3.3 error suggestion (criterion routing)', () => {
  it('emits a semantic 3.3.3 pass claim with suggestionText evidence', () => {
    const derivations = deriveSemantic(errorSuggestionReport([errorSuggestionProposal()]), REPO, AT);
    expect(derivations).toHaveLength(1);
    const { draft, proposal } = derivations[0];
    expect(draft.body).toMatchObject({
      subjectKind: 'component',
      subjectKey: componentSubjectKey(REPO, 'app/SignupForm.tsx', 'line:34'),
      criterion: '3.3.3',
      method: 'semantic',
      state: 'pass',
      level: 'AA',
      assertedBy: 'error-suggestion-agent/1',
    });
    expect(draft.body.confidence).toBeLessThan(1);
    expect(draft.body.confidence).toBeCloseTo(0.7);
    const blob = draft.evidence?.blob as { suggestionText: string; original: string };
    expect(blob.suggestionText).toBe('Enter an email like name@example.com');
    expect(blob.original).toBe('Invalid');
    expect(proposal.criterion).toBe('3.3.3');
  });

  it('caps an over-confident (>=1) self-report strictly below the warranty floor', () => {
    const derivations = deriveSemantic(errorSuggestionReport([errorSuggestionProposal({ confidence: 1 })]), REPO, AT);
    expect(derivations[0].draft.body.confidence).toBe(0.99);
  });

  it('declines (no claim) when the error-suggestion veto floor fires', () => {
    const empty = errorSuggestionProposal({ locator: 'line:1', context: '   ' }); // empty-context
    const stillBare = errorSuggestionProposal({ locator: 'line:2', suggestionText: 'Invalid input' }); // low-signal
    expect(semanticDerive(errorSuggestionReport([empty, stillBare]), REPO, AT)).toEqual([]);
  });

  it('marks a 3.3.3 proposal at/above T as queued, below as not (both still mint a claim)', () => {
    const above = errorSuggestionProposal({ locator: 'line:1', confidence: SEMANTIC_QUEUE_THRESHOLD + 0.2 });
    const below = errorSuggestionProposal({ locator: 'line:2', confidence: SEMANTIC_QUEUE_THRESHOLD - 0.2 });
    const derivations = deriveSemantic(errorSuggestionReport([above, below]), REPO, AT);
    const byLocator = new Map(derivations.map(d => [d.proposal.locator, d.proposal]));
    expect(byLocator.get('line:1')!.queued).toBe(true);
    expect(byLocator.get('line:2')!.queued).toBe(false);
    expect(derivations).toHaveLength(2);
  });
});

describe('parseSemanticReport — 3.3.3 error suggestion', () => {
  it('validates and routes a 3.3.3 proposal by its criterion field', () => {
    const parsed = parseSemanticReport(JSON.stringify(errorSuggestionReport([errorSuggestionProposal()])));
    expect(parsed?.proposals).toHaveLength(1);
    const p = parsed!.proposals[0] as ErrorSuggestionProposal;
    expect(p.criterion).toBe('3.3.3');
    expect(p.suggestionText).toBe('Enter an email like name@example.com');
    expect(p.original).toBe('Invalid');
  });

  it('drops a 3.3.3 proposal missing its suggestionText/original fields', () => {
    const text = JSON.stringify({
      schema: SEMANTIC_PROPOSAL_SCHEMA,
      agent: 'error-suggestion-agent',
      agentVersion: '1',
      proposals: [{ criterion: '3.3.3', path: 'x', locator: 'y', confidence: 0.8, rationale: 'r', context: 'c' }],
    });
    expect(parseSemanticReport(text)?.proposals).toHaveLength(0);
  });
});
