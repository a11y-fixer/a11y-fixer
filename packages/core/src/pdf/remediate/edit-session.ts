import { PDFDocument, PDFName, PDFDict, PDFNumber } from 'pdf-lib';

/** Deterministic inputs a remediator may need but cannot derive from the PDF. */
export interface PdfEditMeta {
  /** Source filename (basename), used to derive a document title deterministically. */
  sourceName?: string;
  /** BCP-47 language tag to stamp as `/Lang` when the caller knows it. */
  lang?: string;
}

/**
 * A single open editing session over one loaded PDF. Every remediator mutates
 * this one shared in-memory `PDFDocument`; the caller serializes once at the
 * end. This is the PDF analogue of the text fixers' "read file / edit / write
 * file" cycle, except the substrate is a binary object model, not source lines —
 * which is exactly why PDF remediation does not reuse the {@link Fixer}
 * interface.
 */
export class PdfEditSession {
  private constructor(
    readonly document: PDFDocument,
    readonly meta: PdfEditMeta,
  ) {}

  static async load(bytes: Uint8Array, meta: PdfEditMeta = {}): Promise<PdfEditSession> {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    return new PdfEditSession(doc, meta);
  }

  /**
   * `true` when the PDF carries a digital signature. pdf-lib rewrites the whole
   * file on save (no incremental update), which invalidates existing
   * signatures — so callers must refuse to remediate a signed PDF.
   */
  hasSignature(): boolean {
    const acroForm = this.document.catalog.lookup(PDFName.of('AcroForm'));
    if (!(acroForm instanceof PDFDict)) return false;
    const sigFlags = acroForm.lookup(PDFName.of('SigFlags'));
    // Bit 1 (value 1) of SigFlags means the document contains signatures.
    return sigFlags instanceof PDFNumber && (sigFlags.asNumber() & 1) === 1;
  }

  /** Serialize the mutated document back to bytes. */
  async serialize(): Promise<Uint8Array> {
    return this.document.save();
  }
}
