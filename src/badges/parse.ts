import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import { type NewBadge, Rejection } from "./badge.ts";

type Node = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;
type TextNode = DefaultTreeAdapterTypes.TextNode;

/** Elements, and text, in document order. `visit` returns false to skip an element's children. */
const walk = (
  roots: ReadonlyArray<Node>,
  visit: (element: Element) => boolean,
  onText?: (text: string) => void,
) => {
  // An explicit stack, filled one at a time: a large paste can nest or fan out past the engine's limits.
  const stack = roots.toReversed();
  for (let node = stack.pop(); node; node = stack.pop()) {
    if ("tagName" in node) {
      if (visit(node)) {
        for (let index = node.childNodes.length - 1; index >= 0; index -= 1) {
          stack.push(node.childNodes[index] as Node);
        }
      }
    } else if (node.nodeName === "#text") {
      onText?.((node as TextNode).value);
    }
  }
};

const firstImage = (link: Element) => {
  let image: Element | undefined;
  walk(link.childNodes, (element) => {
    image ??= element.tagName === "img" ? element : undefined;
    return !image;
  });
  return image;
};

// Their text is code, a drawing's label or a fallback, and not part of what the link says.
const textless = new Set(["script", "style", "iframe", "svg", "textarea", "title", "noembed", "noframes"]);
const lineBreaks = new Set(["br", "div", "p"]);

const textOf = (link: Element) => {
  const parts: Array<string> = [];
  walk(
    link.childNodes,
    ({ tagName }) => {
      if (lineBreaks.has(tagName)) {
        parts.push(" ");
      }
      return !textless.has(tagName);
    },
    (text) => parts.push(text),
  );
  return parts.join("");
};

/** One link as written, put together from every piece the parser made of it. */
interface Link {
  readonly element: Element;
  image: Element | undefined;
  text: string;
}

// Attribute names are written into the Fragment unescaped, so only plain ones pass. The refused prefixes are
// ones that libraries read as code or behaviour, or that lazy loaders swap in for an address, and our own.
const behaviour = [
  "on|bind|action|controller|method|remote|turbo|badgebase",
  // Frameworks and component libraries.
  "hx-|ng-|x-|v-|wp-|bs-|ic-|up-|mdb-|uk-|te-|hs-|ajax|toggle|target|dismiss|slide|ride|spy|parent",
  // Lazy loaders.
  "src|sizes|lazy|original|bg|echo|ll-",
].join("|");
const dataName = new RegExp(`^data-(?!${behaviour})[a-z0-9_.-]+$`);
const simpleToken = /^[A-Za-z0-9_.-]*$/;

// Kept only with these values: any other target could replace the page around a framed website.
const fixedValues: Record<string, RegExp> = { target: /^_blank$/i, loading: /^(?:lazy|eager)$/i };

const keep = (element: Element, names: ReadonlyArray<string>) =>
  Object.fromEntries(
    element.attrs
      .filter(({ name, value }) =>
        names.includes(name)
          ? (fixedValues[name]?.test(value) ?? true)
          : dataName.test(name) && simpleToken.test(value),
      )
      .map(({ name, value }) => [name, value]),
  );

// `new URL` alone would accept "https:page", which a browser reads as relative.
const isHttps = (address: string) => /^https:\/\//i.test(address) && URL.canParse(address);

// Splits as browsers do: a comma ends an address only at its end, so addresses may contain commas. Sticky,
// so that a long run of commas is scanned once.
const srcsetCandidate = /[\t\n\f\r ,]*([^\t\n\f\r ,](?:[^\t\n\f\r ]*[^\t\n\f\r ,])?)(?:,|[^,]*)/gy;

// A Markdown image or link, including a linked image.
const markdownLink = /!?\[(?:!\[[^[\]]*\]\([^()]*\)|[^[\]]*)\]\(\s*https?:[^()]*(?:\([^()]*\)[^()]*)*\)/g;
const markdownReason = "This is Markdown. Paste the Launch Platform's HTML snippet instead.";

/** A link's Badge, or why it can't be one. An image is shown without the text beside it. */
const toBadge = ({ element, image, text }: Link): NewBadge | string => {
  const label = text.replace(/\s+/g, " ").trim();
  if (!image && label === "") {
    return "This link is empty. A Badge is a link that contains an image or text.";
  }
  if (!image && label.search(markdownLink) !== -1) {
    return markdownReason;
  }
  const attributes = keep(element, ["href", "rel", "title", "target"]);
  // Browsers ignore space around an address.
  const href = attributes["href"]?.trim() ?? "";
  const link = { ...attributes, href };
  if (!isHttps(href)) {
    return "The link address must be a full https:// address.";
  }
  if (!image) {
    return { link, text: label };
  }
  const kept = keep(image, ["src", "srcset", "alt", "width", "height", "loading"]);
  const src = kept["src"]?.trim() ?? "";
  const variants = Array.from((kept["srcset"] ?? "").matchAll(srcsetCandidate), ([, url]) => url ?? "");
  if (![src, ...variants].every(isHttps)) {
    return "Every image address, in src and srcset, must be a full https:// address.";
  }
  return { link, image: { ...kept, src } };
};

const unusable: Record<string, string> = {
  img: "This image is not inside a link. A Badge is a link that contains an image or text.",
  script: "A script is never run. Paste the Launch Platform's link markup instead.",
  iframe: "An iframe can't be a Badge. Paste the Launch Platform's link markup instead.",
};

const quoteLimit = 200;

/** Turns pasted text into Badges and a list of rejections. */
export const parseSnippets = (paste: string) => {
  const badges: Array<NewBadge> = [];
  const rejected: Array<Rejection> = [];
  const reject = (text: string, reason: string) => {
    const snippet = text.length > quoteLimit ? `${text.slice(0, quoteLimit)}…` : text;
    rejected.push(new Rejection({ snippet, reason }));
  };
  // Scripting off, so that the fallback link inside <noscript> is read as markup.
  const root = parseFragment(paste, { scriptingEnabled: false, sourceCodeLocationInfo: true });
  const source = ({ sourceCodeLocation: at }: Element | TextNode) =>
    at ? paste.slice(at.startOffset, at.endOffset) : "";
  const rejectMarkdown = (nodes: ReadonlyArray<Node>) => {
    for (const node of nodes) {
      if (node.nodeName === "#text") {
        for (const [markdown] of (node as TextNode).value.matchAll(markdownLink)) {
          reject(markdown, markdownReason);
        }
      }
    }
  };
  // When a paste closes tags in the wrong order, the parser splits a link: the one written, and copies of it
  // that hold what came later, with the same place in the source or none. They are one Snippet.
  const links = new Map<Element, Link>();
  const latest = new Map<string, Link>();
  walk(root.childNodes, (element) => {
    if (element.tagName === "a") {
      const attributes = JSON.stringify(element.attrs);
      const place = element.sourceCodeLocation?.startOffset;
      const known = latest.get(attributes);
      const isCopy = place === undefined || place === known?.element.sourceCodeLocation?.startOffset;
      const link = (isCopy && known) || { element, image: undefined, text: "" };
      link.image ??= firstImage(element);
      link.text += textOf(element);
      latest.set(attributes, link);
      links.set(element, link);
    }
    return true;
  });

  rejectMarkdown(root.childNodes);
  walk(root.childNodes, (element) => {
    const link = links.get(element);
    // A copy was dealt with where its link was written.
    const result = link ? link.element === element && toBadge(link) : unusable[element.tagName];
    if (typeof result === "string") {
      reject(source(element), result);
    } else if (result) {
      badges.push(result);
    }
    // An empty link may still hold a script or an iframe to report.
    const goInside = link ? !link.image && link.text.trim() === "" : result === undefined;
    if (goInside) {
      rejectMarkdown(element.childNodes);
    }
    return goInside;
  });
  if (badges.length === 0 && rejected.length === 0 && paste.trim() !== "") {
    reject(paste.trim(), "No link with an image or text was found.");
  }
  return { badges, rejected };
};
