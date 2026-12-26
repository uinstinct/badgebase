import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import { type NewBadge, Rejection } from "./badge.ts";

type Node = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

/** Elements in document order. `visit` returns false to skip an element's children. */
const walk = (roots: ReadonlyArray<Node>, visit: (element: Element) => boolean) => {
  // An explicit stack, filled one at a time: a large paste can nest or fan out past the engine's limits.
  const stack = roots.toReversed();
  for (let node = stack.pop(); node; node = stack.pop()) {
    if ("tagName" in node && visit(node)) {
      for (let index = node.childNodes.length - 1; index >= 0; index -= 1) {
        stack.push(node.childNodes[index] as Node);
      }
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

// Attribute names are written into the Fragment unescaped, so only plain ones pass. The prefixes are ones
// that libraries read as code or behaviour, and our own.
const dataName =
  /^data-(?!on|hx-|ng-|x-|v-|wp-|bs-|bind|action|controller|method|remote|turbo|badgebase)[a-z0-9_.-]+$/;
const simpleToken = /^[A-Za-z0-9_.-]*$/;

const keep = (element: Element, names: ReadonlyArray<string>) =>
  Object.fromEntries(
    element.attrs
      .filter(({ name, value }) => names.includes(name) || (dataName.test(name) && simpleToken.test(value)))
      .map(({ name, value }) => [name, value]),
  );

// `new URL` alone would accept "https:page", which a browser reads as relative.
const isHttps = (address: string) => /^https:\/\//i.test(address) && URL.canParse(address);

// Splits as browsers do: a comma ends an address only at its end, so addresses may contain commas. Sticky,
// so that a long run of commas is scanned once.
const srcsetCandidate = /[\t\n\f\r ,]*([^\t\n\f\r ,](?:[^\t\n\f\r ]*[^\t\n\f\r ,])?)(?:,|[^,]*)/gy;

const toBadge = (link: Element): NewBadge | string => {
  const image = firstImage(link);
  if (!image) {
    return "This link has no image. A Badge is a link that contains an image.";
  }
  const kept = {
    link: keep(link, ["href", "rel", "title"]),
    image: keep(image, ["src", "srcset", "alt", "width", "height"]),
  };
  // Browsers ignore space around an address.
  const href = kept.link["href"]?.trim() ?? "";
  const src = kept.image["src"]?.trim() ?? "";
  const variants = Array.from((kept.image["srcset"] ?? "").matchAll(srcsetCandidate), ([, url]) => url ?? "");
  if (!isHttps(href)) {
    return "The link address must be a full https:// address.";
  }
  if (![src, ...variants].every(isHttps)) {
    return "Every image address, in src and srcset, must be a full https:// address.";
  }
  return { link: { ...kept.link, href }, image: { ...kept.image, src } };
};

const unusable: Record<string, string> = {
  img: "This image is not inside a link. A Badge is a link that contains an image.",
  script: "A script is never run. Paste the Launch Platform's link and image markup instead.",
  iframe: "An iframe can't be a Badge. Paste the Launch Platform's link and image markup instead.",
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
  walk(root.childNodes, (element) => {
    const isLink = element.tagName === "a";
    const result = isLink ? toBadge(element) : unusable[element.tagName];
    if (result === undefined) {
      return true;
    }
    if (typeof result === "string") {
      const { startOffset, endOffset } = element.sourceCodeLocation ?? { startOffset: 0, endOffset: 0 };
      reject(paste.slice(startOffset, endOffset), result);
    } else {
      badges.push(result);
    }
    return false;
  });
  if (badges.length === 0 && rejected.length === 0 && paste.trim() !== "") {
    reject(paste.trim(), "No link with an image was found.");
  }
  return { badges, rejected };
};
