import type { Badge, Preset } from "./badge.ts";

const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const attributes = (values: Badge["link"]) =>
  Object.entries(values)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join("");

const item = ({ link, image }: Badge) =>
  `<li class="badgebase-item"><a${attributes(link)}><img${attributes(image)}></a></li>`;

/**
 * The Fragment: what goes inside the Placeholder, which is any element with `data-badgebase="<site ID>"`.
 */
export const renderFragment = (site: {
  readonly id: string;
  readonly badges: ReadonlyArray<Badge>;
  readonly preset: Preset;
}) => `<ul class="badgebase">${site.badges.map(item).join("")}</ul>`;
