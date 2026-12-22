/**
 * Build-time: wrap each prose "grokking" in <span class="grok"> (the signature underline).
 * Text is skipped inside <head>, <script>, <style>, <cite>, KaTeX output, .fig-desc and aria-hidden subtrees.
 */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const SKIP_TAGS = new Set(["head", "title", "script", "style", "cite", "textarea"]);

export function decorateGrok(html: string): string {
  const stack: boolean[] = [];                     // per open element: does it start a skipped subtree?
  let skipDepth = 0, out = "";
  const re = /<!--[\s\S]*?-->|<![^>]*>|<\/?([a-zA-Z][\w-]*)([^>]*)>|[^<]+|</g;
  for (let m: RegExpExecArray | null; (m = re.exec(html)); ) {
    const tok = m[0], name = m[1]?.toLowerCase();
    if (!name) {
      out += tok.startsWith("<!") || skipDepth ? tok : tok.replace(/\bgrokking\b/gi, w => `<span class="grok">${w}</span>`);
      continue;
    }
    out += tok;
    if (tok[1] === "/") { if (stack.pop()) skipDepth--; continue; }
    if (VOID.has(name) || tok.endsWith("/>")) continue;
    const attrs = m[2];
    const skip = SKIP_TAGS.has(name) || /aria-hidden="true"/.test(attrs) || /class="[^"]*\b(fig-desc|katex|math-display)\b/.test(attrs);
    stack.push(skip); if (skip) skipDepth++;
  }
  return out;
}
