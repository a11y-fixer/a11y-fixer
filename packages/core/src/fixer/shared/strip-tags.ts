/**
 * Strips HTML tags from a fragment to recover its visible text, then collapses
 * whitespace. Used to borrow an element's text content (an `<h1>`'s text, a
 * `<label>`'s text) for a deterministic fix, and by the sensory-instruction
 * scanner over untrusted file input.
 *
 * Implemented as a single LEFT-TO-RIGHT `indexOf` scan (not a `/<[^>]*>/g` loop):
 * a quantified-tag regex run repeatedly over untrusted markup is polynomial under
 * backtracking (CodeQL `js/polynomial-redos`). The scan is linear: a `<` with a
 * later `>` and everything between is dropped as a tag; a `<` with no following
 * `>` is left as inert literal text (callers HTML-escape it). Nested/overlapping
 * brackets like `<<b>script>` leave no tag-opening `<` behind, because every `<`
 * that begins a complete tag is consumed. Whitespace is then collapsed with a
 * single-class `\s+` (linear, no backtracking).
 */
export function stripTags(html: string): string {
  let out = '';
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt); // text before the '<'
    const gt = html.indexOf('>', lt + 1);
    if (gt === -1) {
      out += html.slice(lt); // a '<' with no closing '>' → inert literal text
      break;
    }
    i = gt + 1; // drop the tag span '<…>'
  }
  return out.replace(/\s+/g, ' ').trim();
}
