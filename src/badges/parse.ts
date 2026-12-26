import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import type { NewBadge, Rejection } from "./badge.ts";

type Node = DefaultTreeAdapterTypes.ChildNode;
type Element = DefaultTreeAdapterTypes.Element;

// An explicit stack: a large paste can nest deeper than recursion allows.
const elements = (roots: ReadonlyArray<Node>, tagName: string) => {
  const found: Array<Element> = [];
  const stack = roots.toReversed();
  for (let node = stack.pop(); node; node = stack.pop()) {
    if ("tagName" in node) {
      if (node.tagName === tagName) {
        found.push(node);
      }
      stack.push(...node.childNodes.toReversed());
    }
  }
  return found;
};

const keep = (element: Element, names: ReadonlyArray<string>) =>
  Object.fromEntries(
    element.attrs.filter(({ name }) => names.includes(name)).map(({ name, value }) => [name, value]),
  );

/** Turns pasted text into Badges and a list of rejections. */
export const parseSnippets = (paste: string) => {
  const badges: Array<NewBadge> = [];
  const rejected: Array<Rejection> = [];
  for (const link of elements(parseFragment(paste).childNodes, "a")) {
    const [image] = elements(link.childNodes, "img");
    if (image) {
      badges.push({ link: keep(link, ["href", "rel"]), image: keep(image, ["src", "alt"]) });
    }
  }
  return { badges, rejected };
};
