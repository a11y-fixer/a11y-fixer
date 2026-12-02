import { describe, it, expect } from 'vitest';
import { detectPdf, PdfEditSession } from '@a11y-fixer/core/pdf';
import { generatePdfAltTextProposals, generatePdfLinkNameProposals } from './proposals.js';
import { buildTaggedPdf, stubProvider } from './test-fixtures.js';

async function setup(bytes: Uint8Array) {
  return {
    violations: await detectPdf(bytes),
    session: await PdfEditSession.load(bytes, { sourceName: 'report.pdf' }),
  };
}

describe('generatePdfAltTextProposals', () => {
  it('produces one proposal per figure, carrying context and locator', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ title: 'Annual Report', figures: 2 }));
    const proposals = await generatePdfAltTextProposals(violations, stubProvider(), session, {
      subjectPath: 'docs/report.pdf',
    });
    expect(proposals).toHaveLength(2);
    expect(proposals[0].path).toBe('docs/report.pdf');
    expect(proposals[0].locator).toBe('/Figure[0]');
    expect(proposals[0].context).toMatch(/Document title: Annual Report/);
    expect(proposals[0].context).toMatch(/Source file: report\.pdf/);
    expect(proposals[0].filename).toBe('report.pdf');
  });

  it('returns [] when the provider cannot propose', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ figures: 1 }));
    expect(await generatePdfAltTextProposals(violations, stubProvider({ proposeAltText: undefined }), session)).toEqual([]);
    expect(await generatePdfAltTextProposals(violations, stubProvider({ available: () => false }), session)).toEqual([]);
  });

  it('skips a node when the provider throws', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ figures: 1 }));
    const provider = stubProvider({ proposeAltText: async () => { throw new Error('boom'); } });
    expect(await generatePdfAltTextProposals(violations, provider, session)).toEqual([]);
  });

  it('defaults the subject path to the source filename', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ figures: 1 }));
    const [p] = await generatePdfAltTextProposals(violations, stubProvider(), session);
    expect(p.path).toBe('report.pdf');
  });
});

describe('generatePdfLinkNameProposals', () => {
  it('resolves the destination URI into context and href', async () => {
    const { violations, session } = await setup(
      await buildTaggedPdf({ links: [{ uri: 'https://example.com/download' }] }),
    );
    const [p] = await generatePdfLinkNameProposals(violations, stubProvider(), session);
    expect(p.criterion).toBe('2.4.4');
    expect(p.href).toBe('https://example.com/download');
    expect(p.context).toMatch(/Link destination: https:\/\/example\.com\/download/);
  });

  it('handles a link with no resolvable destination (href null)', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ links: [{}] }));
    const [p] = await generatePdfLinkNameProposals(violations, stubProvider(), session);
    expect(p.href).toBeNull();
  });

  it('returns [] when the provider lacks proposeLinkName', async () => {
    const { violations, session } = await setup(await buildTaggedPdf({ links: [{ uri: 'https://x.test/a' }] }));
    expect(await generatePdfLinkNameProposals(violations, stubProvider({ proposeLinkName: undefined }), session)).toEqual([]);
  });
});
