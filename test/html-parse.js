// A tiny HTML reader for the template tests: tags, attributes, text and comments.
// Enough for the well-formed template pages; not a general HTML parser.

import { FakeDocument, setup } from "./fake-dom.js";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };

function decode(text) {
  return text.replace(/&(amp|lt|gt|quot|#39|apos);/g, (_, e) => ENTITIES[e]);
}

/** Parse `html` into a fake document. Returns { doc, head }. */
export function parseHtml(html, opts = {}) {
  const { doc } = setup({ ...opts, webmcp: opts.webmcp ?? true });
  const root = doc.createElement("root");
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      const tag = m[1].toUpperCase();
      const i = stack.findLastIndex((e) => e.tagName === tag);
      if (i > 0) stack.length = i;
    } else if (m[2]) {
      const el = doc.createElement(m[2].toLowerCase());
      const attrRe = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let a;
      while ((a = attrRe.exec(m[3] ?? ""))) el.setAttribute(a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? ""));
      top.append(el);
      if (!VOID.has(m[2].toLowerCase()) && !m[4]) stack.push(el);
    } else if (m[5] && m[5].trim()) {
      top.append(decode(m[5]));
    }
  }
  const html_ = root.querySelector("html");
  if (html_) {
    doc.documentElement = html_;
    const body = html_.querySelector("body");
    if (body) doc.body = body;
  }
  return { doc, root };
}

export { FakeDocument };
