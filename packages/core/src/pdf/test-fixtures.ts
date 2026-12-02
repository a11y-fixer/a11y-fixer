// Test-only builders for fixture PDFs, constructed in-memory with pdf-lib so we
// never check binary blobs into the repo. Excluded from the build and coverage
// (see tsconfig.json / vitest.config.ts). Not part of the published package.

import { PDFDocument, PDFName, PDFString, PDFNumber } from 'pdf-lib';

export interface FixtureOptions {
  title?: string;
  /** Whether /ViewerPreferences /DisplayDocTitle is set true (default true when a title is given). */
  displayTitle?: boolean;
  lang?: string;
  /** Mark the document as tagged (adds /MarkInfo /Marked true). Default false. */
  marked?: boolean;
  /** Figure structure elements; `alt` undefined means a missing-alt figure. */
  figures?: Array<{ alt?: string }>;
  /** Link structure elements; `alt` undefined means a missing-name link. */
  links?: Array<{ alt?: string }>;
  /** Add an AcroForm with SigFlags marking the doc as signed. Default false. */
  signed?: boolean;
}

export async function buildPdf(opts: FixtureOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();

  if (opts.title !== undefined) {
    doc.setTitle(opts.title, { showInWindowTitleBar: opts.displayTitle ?? true });
  }
  if (opts.lang !== undefined) {
    doc.catalog.set(PDFName.of('Lang'), PDFString.of(opts.lang));
  }
  if (opts.marked) {
    doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));
  }

  const kids = [
    ...(opts.figures ?? []).map(f =>
      doc.context.obj(
        f.alt !== undefined
          ? { Type: PDFName.of('StructElem'), S: PDFName.of('Figure'), Alt: PDFString.of(f.alt) }
          : { Type: PDFName.of('StructElem'), S: PDFName.of('Figure') },
      ),
    ),
    ...(opts.links ?? []).map(l =>
      doc.context.obj(
        l.alt !== undefined
          ? { Type: PDFName.of('StructElem'), S: PDFName.of('Link'), Alt: PDFString.of(l.alt) }
          : { Type: PDFName.of('StructElem'), S: PDFName.of('Link') },
      ),
    ),
  ];
  if (kids.length > 0) {
    const root = doc.context.obj({ Type: PDFName.of('StructTreeRoot'), K: doc.context.obj(kids) });
    doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.register(root));
  }

  if (opts.signed) {
    const acroForm = doc.context.obj({ SigFlags: PDFNumber.of(3), Fields: doc.context.obj([]) });
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acroForm));
  }

  return doc.save();
}

/** A fully conformant fixture for the criteria this engine covers. */
export function buildGoodPdf(): Promise<Uint8Array> {
  return buildPdf({
    title: 'Quarterly Report',
    displayTitle: true,
    lang: 'en-US',
    marked: true,
    figures: [{ alt: 'A bar chart of revenue' }],
    links: [{ alt: 'Open the full report' }],
  });
}
