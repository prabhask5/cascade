// Turns any site's HTML into plain, safe article HTML whose pictures come through this server.
import { createHash } from "node:crypto";
import { squash } from "@cascade/shared";
import { parseHTML } from "linkedom";
import sanitize from "sanitize-html";

const MOST_PICTURES = 30;

export interface Picture {
  hash: string;
  url: string;
}
export interface Cleaned {
  html: string;
  pictures: Picture[];
  text: string;
  words: number;
}

export const parse = (html: string): Document =>
  parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
/** A whole page, with its own head. */
export const parsePage = (html: string): Document => parseHTML(html).document;
export const plain = (html: string): string => squash(parse(html).body.textContent);

/** The name a picture goes by here. */
const pictureHash = (url: string): string =>
  createHash("sha256").update(url).digest("hex").slice(0, 24);

function absolute(url: string | null | undefined, base: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

const RULES: sanitize.IOptions = {
  allowedTags: [
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "div",
    "span",
    "br",
    "hr",
    "blockquote",
    "pre",
    "code",
    "ul",
    "ol",
    "li",
    "dl",
    "dt",
    "dd",
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "del",
    "ins",
    "sub",
    "sup",
    "small",
    "mark",
    "q",
    "cite",
    "abbr",
    "time",
    "a",
    "img",
    "figure",
    "figcaption",
    "table",
    "caption",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "details",
    "summary",
    "ruby",
    "rt",
    "rp",
  ],
  allowedAttributes: {
    "*": ["id", "style", "lang", "dir"],
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height", "loading", "decoding", "class"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
    ol: ["start"],
    details: ["open"],
    div: ["class"],
    span: ["class"],
    p: ["class"],
  },
  allowedClasses: {
    img: ["math"],
    div: ["table", "containment", "facts"],
    span: ["redacted"],
    p: ["lead"],
  },
  allowedStyles: {
    "*": { "text-align": [/^(center|right)$/], "text-decoration": [/^line-through$/] },
  },
  allowedSchemes: ["http", "https", "mailto"],
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "title", "math", "svg"],
};

export function clean(root: Element, base: string): Cleaned {
  const doc = root.ownerDocument;
  for (const e of root.querySelectorAll(
    "script, style, link, noscript, form, button, input, svg, template",
  ))
    e.remove();

  // What plays elsewhere becomes a link: it cannot be kept for reading with no signal.
  for (const e of root.querySelectorAll("iframe, video, audio, embed, object")) {
    const src = absolute(
      e.getAttribute("src") ?? e.querySelector("source")?.getAttribute("src"),
      base,
    );
    if (!src) {
      e.remove();
      continue;
    }
    const p = doc.createElement("p");
    const a = doc.createElement("a");
    a.setAttribute("href", src);
    a.textContent = "Open what plays here on its own page";
    p.append(a);
    e.replaceWith(p);
  }

  const pictures: Picture[] = [];
  for (const img of root.querySelectorAll("img")) {
    const src = absolute(
      img.getAttribute("data-src") ??
        img.getAttribute("src") ??
        img.getAttribute("srcset")?.trim().split(/\s/)[0],
      base,
    );
    const [w, h] = [Number(img.getAttribute("width")), Number(img.getAttribute("height"))];
    const math = img.classList.contains("math");
    // Trackers and little marks.
    if (
      !src ||
      (w > 0 && w <= 24) ||
      (h > 0 && h <= 12 && !math) ||
      pictures.length >= MOST_PICTURES
    ) {
      img.remove();
      continue;
    }
    const hash = pictureHash(src);
    if (!pictures.some((p) => p.hash === hash)) pictures.push({ hash, url: src });
    img.setAttribute("src", `/api/v1/pictures/${hash}`);
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    img.removeAttribute("srcset");
  }

  // Ids are kept, out of the way of the app's own.
  for (const e of root.querySelectorAll("[id]")) e.setAttribute("id", `a-${e.getAttribute("id")}`);
  for (const a of root.querySelectorAll("a")) {
    const href = a.getAttribute("href") ?? "";
    if (href.startsWith("#") && href.length > 1) {
      a.setAttribute("href", `#a-${href.slice(1)}`);
      continue;
    }
    const url = absolute(href, base);
    if (!url) {
      a.removeAttribute("href");
      continue;
    }
    a.setAttribute("href", url);
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  }
  for (const h of root.querySelectorAll("h1")) {
    const h2 = doc.createElement("h2");
    h2.innerHTML = h.innerHTML;
    h.replaceWith(h2);
  }
  // A wide table scrolls inside its own box, never the page.
  for (const t of root.querySelectorAll("table")) {
    if (t.parentElement?.closest("table") || t.parentElement?.classList.contains("facts")) continue;
    const box = doc.createElement("div");
    box.setAttribute("class", "table");
    t.replaceWith(box);
    box.append(t);
  }

  const text = squash(root.textContent);
  // Links within the text survive: allowedSchemes only judges links that have a scheme.
  const html = sanitize(root.innerHTML, RULES)
    .replace(/(<(p|div|span|figure)>\s*<\/\2>\s*)+/g, "")
    .replace(/(<br \/>\s*){3,}/g, "<br /><br />")
    .replace(/^(\s*<br \/>)+/, "")
    .trim();
  return { html, pictures, text, words: text ? text.split(" ").length : 0 };
}
