import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString, PDFRef } from 'pdf-lib';

/**
 * A single element of a PDF structure tree (a tagged-PDF `StructElem`), with a
 * stable path from the StructTreeRoot and the live pdf-lib dict so remediators
 * can write into it. Produced by {@link walkStructTree}.
 */
export interface StructElement {
  /** The structure type, e.g. `Figure`, `Link`, `H1` (the `/S` entry). */
  type: string;
  /** Path from the root, e.g. `/Figure[2]` — stable for a given tree shape. */
  path: string;
  /** The live element dictionary (mutable). */
  dict: PDFDict;
}

const MAX_DEPTH = 64;

function nameValue(dict: PDFDict, key: string): string | undefined {
  const v = dict.lookup(PDFName.of(key));
  if (v instanceof PDFName) {
    // PDFName.toString() renders as "/Figure"; strip the leading slash.
    return v.toString().replace(/^\//, '');
  }
  return undefined;
}

/** Decoded text of a string entry (`PDFString`/`PDFHexString`), or undefined. */
export function stringValue(dict: PDFDict, key: string): string | undefined {
  const v = dict.lookup(PDFName.of(key));
  if (v instanceof PDFString || v instanceof PDFHexString) return v.decodeText();
  return undefined;
}

/**
 * Depth-first walk of a tagged PDF's structure tree, yielding every
 * `StructElem` with its `/S` type and a stable path. Returns `null` when the
 * document is untagged (no `StructTreeRoot`). Cycles and non-element kids
 * (marked-content ids, object references to content) are skipped safely.
 */
export function walkStructTree(doc: PDFDocument): StructElement[] | null {
  const root = doc.catalog.lookup(PDFName.of('StructTreeRoot'));
  if (!(root instanceof PDFDict)) return null;

  const out: StructElement[] = [];
  const seen = new Set<PDFDict>();
  const typeCounts = new Map<string, number>();

  const visit = (node: unknown, parentPath: string, depth: number): void => {
    if (depth > MAX_DEPTH || !(node instanceof PDFDict) || seen.has(node)) return;
    seen.add(node);

    const type = nameValue(node, 'S');
    let path = parentPath;
    if (type) {
      const key = `${parentPath}/${type}`;
      const n = typeCounts.get(key) ?? 0;
      typeCounts.set(key, n + 1);
      path = `${key}[${n}]`;
      out.push({ type, path, dict: node });
    }

    const kids = node.lookup(PDFName.of('K'));
    if (kids instanceof PDFArray) {
      for (let i = 0; i < kids.size(); i++) {
        visit(kids.lookup(i), path, depth + 1);
      }
    } else if (kids instanceof PDFDict) {
      visit(kids, path, depth + 1);
    }
    // A numeric kid is a marked-content id (a leaf), nothing to recurse into.
  };

  const topKids = root.lookup(PDFName.of('K'));
  if (topKids instanceof PDFArray) {
    for (let i = 0; i < topKids.size(); i++) visit(topKids.lookup(i), '', 0);
  } else if (topKids instanceof PDFDict) {
    visit(topKids, '', 0);
  }

  return out;
}

/**
 * `true` when a structure element already has an accessible text alternative —
 * an `/Alt` or an `/ActualText` with non-whitespace content.
 */
export function hasTextAlternative(el: StructElement): boolean {
  return (
    (stringValue(el.dict, 'Alt')?.trim().length ?? 0) > 0 ||
    (stringValue(el.dict, 'ActualText')?.trim().length ?? 0) > 0
  );
}

/** Find the structure element at a given {@link StructElement.path}, or null. */
export function findStructElementByPath(
  doc: PDFDocument,
  path: string,
): StructElement | null {
  const all = walkStructTree(doc);
  return all?.find(e => e.path === path) ?? null;
}

/**
 * Write an accessible text alternative (`/Alt`) onto a structure element,
 * encoded so non-ASCII text (accents, symbols) round-trips. Used to apply a
 * vetted figure/link name into a tagged PDF.
 */
export function setStructAlt(el: StructElement, text: string): void {
  el.dict.set(PDFName.of('Alt'), PDFHexString.fromText(text));
}

/**
 * Best-effort resolution of a `Link` structure element's destination URI, by
 * following its `/K` to an `/OBJR` link annotation and reading `/A /URI`.
 * Returns null when the element has no URI action (an internal/GoTo link, or an
 * unresolvable reference). Used to give the 2.4.4 veto floor an href to test and
 * the model a destination for context. Defensive against malformed trees.
 */
export function resolveLinkHref(doc: PDFDocument, el: StructElement): string | null {
  const kids = el.dict.lookup(PDFName.of('K'));
  const candidates: unknown[] =
    kids instanceof PDFArray
      ? Array.from({ length: kids.size() }, (_, i) => kids.lookup(i))
      : [kids];

  for (const kid of candidates) {
    if (!(kid instanceof PDFDict)) continue;
    const objEntry = kid.get(PDFName.of('Obj'));
    const annot = objEntry instanceof PDFRef ? doc.context.lookup(objEntry) : kid.lookup(PDFName.of('Obj'));
    if (!(annot instanceof PDFDict)) continue;
    const action = annot.lookup(PDFName.of('A'));
    if (!(action instanceof PDFDict)) continue;
    const uri = action.lookup(PDFName.of('URI'));
    if (uri instanceof PDFString || uri instanceof PDFHexString) {
      const text = uri.decodeText().trim();
      if (text.length > 0) return text;
    }
  }
  return null;
}
