// Test-only tagged-PDF builders for the AI PDF remediator tests. Uses pdf-lib
// (an ai devDependency) to synthesize a structure tree with figures/links so we
// never check binary blobs into the repo.
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import type { AIProvider } from '../provider/index.js';
import type { AltTextProposalDraft, LinkNameProposalDraft } from '@a11y-fixer/core/semantic';

export interface TaggedFixtureOptions {
  title?: string;
  /** Number of `Figure` structure elements with no `/Alt`. */
  figures?: number;
  /** Link elements: each with an optional destination URI. */
  links?: Array<{ uri?: string }>;
}

/** Build a tagged PDF whose structure tree holds unnamed figures and links. */
export async function buildTaggedPdf(opts: TaggedFixtureOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (opts.title) doc.setTitle(opts.title, { showInWindowTitleBar: true });
  doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));

  const kids = [];
  for (let i = 0; i < (opts.figures ?? 0); i++) {
    kids.push(doc.context.obj({ Type: PDFName.of('StructElem'), S: PDFName.of('Figure') }));
  }
  for (const link of opts.links ?? []) {
    const elem: Record<string, unknown> = { Type: PDFName.of('StructElem'), S: PDFName.of('Link') };
    if (link.uri) {
      const annot = doc.context.obj({
        Subtype: PDFName.of('Link'),
        A: doc.context.obj({ S: PDFName.of('URI'), URI: PDFString.of(link.uri) }),
      });
      const objr = doc.context.obj({ Type: PDFName.of('OBJR'), Obj: doc.context.register(annot) });
      elem.K = doc.context.obj([objr]);
    }
    kids.push(doc.context.obj(elem as never));
  }
  const root = doc.context.obj({ Type: PDFName.of('StructTreeRoot'), K: doc.context.obj(kids) });
  doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.register(root));
  return doc.save();
}

/** A scriptable AIProvider stub for proposal tests. */
export function stubProvider(over: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: async () => 'desc',
    suggestAltText: async () => 'alt',
    rewriteLinkText: async () => 'link',
    suggestAccessibleName: async () => 'name',
    proposeAltText: async (): Promise<AltTextProposalDraft> => ({
      altText: 'A bar chart of quarterly revenue growth',
      confidence: 0.9,
      rationale: 'from context',
    }),
    proposeLinkName: async (): Promise<LinkNameProposalDraft> => ({
      linkText: 'Download the quarterly revenue report',
      confidence: 0.9,
      rationale: 'from destination',
    }),
    ...over,
  };
}
