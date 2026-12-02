import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString, PDFNumber } from 'pdf-lib';
import {
  walkStructTree,
  hasTextAlternative,
  stringValue,
  findStructElementByPath,
  setStructAlt,
  resolveLinkHref,
} from './struct-tree.js';

async function docWith(buildRoot: (doc: PDFDocument) => unknown): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  doc.addPage();
  const root = buildRoot(doc);
  doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.register(doc.context.obj(root as never)));
  return doc;
}

describe('walkStructTree', () => {
  it('returns null for an untagged document', async () => {
    const doc = await PDFDocument.create();
    expect(walkStructTree(doc)).toBeNull();
  });

  it('walks nested array kids and builds indexed paths', async () => {
    const doc = await docWith(d => {
      const grandchild = d.context.obj({ Type: PDFName.of('StructElem'), S: PDFName.of('Figure') });
      const child = d.context.obj({
        Type: PDFName.of('StructElem'),
        S: PDFName.of('Sect'),
        K: d.context.obj([grandchild]),
      });
      return { Type: PDFName.of('StructTreeRoot'), K: d.context.obj([child]) };
    });
    const els = walkStructTree(doc)!;
    expect(els.map(e => e.path)).toEqual(['/Sect[0]', '/Sect[0]/Figure[0]']);
  });

  it('handles a single dict kid (not wrapped in an array)', async () => {
    const doc = await docWith(d => ({
      Type: PDFName.of('StructTreeRoot'),
      K: d.context.obj({ Type: PDFName.of('StructElem'), S: PDFName.of('H1') }),
    }));
    const els = walkStructTree(doc)!;
    expect(els).toHaveLength(1);
    expect(els[0].type).toBe('H1');
  });

  it('ignores numeric (marked-content id) kids', async () => {
    const doc = await docWith(d => ({
      Type: PDFName.of('StructTreeRoot'),
      K: d.context.obj({ Type: PDFName.of('StructElem'), S: PDFName.of('P'), K: PDFNumber.of(3) }),
    }));
    const els = walkStructTree(doc)!;
    expect(els).toHaveLength(1);
  });

  it('is cycle-safe', async () => {
    const doc = await PDFDocument.create();
    const elem = doc.context.obj({ Type: PDFName.of('StructElem'), S: PDFName.of('Div') });
    const ref = doc.context.register(elem);
    elem.set(PDFName.of('K'), doc.context.obj([ref])); // self-reference
    const root = doc.context.obj({ Type: PDFName.of('StructTreeRoot'), K: doc.context.obj([ref]) });
    doc.catalog.set(PDFName.of('StructTreeRoot'), doc.context.register(root));
    const els = walkStructTree(doc)!;
    expect(els).toHaveLength(1); // visited guard stops the loop
  });
});

describe('findStructElementByPath / setStructAlt', () => {
  it('finds an element by path and writes a round-trippable /Alt', async () => {
    const doc = await docWith(d => ({
      Type: PDFName.of('StructTreeRoot'),
      K: d.context.obj([{ Type: PDFName.of('StructElem'), S: PDFName.of('Figure') }]),
    }));
    const el = findStructElementByPath(doc, '/Figure[0]');
    expect(el).not.toBeNull();
    setStructAlt(el!, 'a café scene ☕');
    expect(stringValue(el!.dict, 'Alt')).toBe('a café scene ☕');
    expect(findStructElementByPath(doc, '/Nope[0]')).toBeNull();
  });

  it('returns null for an untagged document', async () => {
    const doc = await PDFDocument.create();
    expect(findStructElementByPath(doc, '/Figure[0]')).toBeNull();
  });
});

describe('resolveLinkHref', () => {
  async function linkDoc(buildLink: (d: PDFDocument) => unknown): Promise<PDFDocument> {
    return docWith(d => ({
      Type: PDFName.of('StructTreeRoot'),
      K: d.context.obj([buildLink(d)]),
    }));
  }

  it('resolves /K → /OBJR → annotation /A /URI', async () => {
    const doc = await linkDoc(d => {
      const annot = d.context.obj({
        Subtype: PDFName.of('Link'),
        A: d.context.obj({ S: PDFName.of('URI'), URI: PDFString.of('https://example.com/x') }),
      });
      const objr = d.context.obj({ Type: PDFName.of('OBJR'), Obj: d.context.register(annot) });
      return { Type: PDFName.of('StructElem'), S: PDFName.of('Link'), K: d.context.obj([objr]) };
    });
    const el = findStructElementByPath(doc, '/Link[0]')!;
    expect(resolveLinkHref(doc, el)).toBe('https://example.com/x');
  });

  it('returns null for a link with no URI action', async () => {
    const doc = await linkDoc(() => ({ Type: PDFName.of('StructElem'), S: PDFName.of('Link') }));
    const el = findStructElementByPath(doc, '/Link[0]')!;
    expect(resolveLinkHref(doc, el)).toBeNull();
  });
});

describe('hasTextAlternative / stringValue', () => {
  it('detects /Alt and /ActualText, and treats whitespace as absent', async () => {
    const doc = await PDFDocument.create();
    const withAlt = doc.context.obj({ S: PDFName.of('Figure'), Alt: PDFString.of('x') });
    const withActual = doc.context.obj({ S: PDFName.of('Figure'), ActualText: PDFString.of('y') });
    const blank = doc.context.obj({ S: PDFName.of('Figure'), Alt: PDFString.of('   ') });
    expect(hasTextAlternative({ type: 'Figure', path: '', dict: withAlt })).toBe(true);
    expect(hasTextAlternative({ type: 'Figure', path: '', dict: withActual })).toBe(true);
    expect(hasTextAlternative({ type: 'Figure', path: '', dict: blank })).toBe(false);
    expect(stringValue(withAlt, 'Alt')).toBe('x');
    expect(stringValue(withAlt, 'Missing')).toBeUndefined();
  });
});
