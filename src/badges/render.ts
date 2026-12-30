import { escapeHtml } from "../escape.ts";
import type { Badge, Preset } from "./badge.ts";

const attributes = (values: Badge["link"]) =>
  Object.entries(values)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join("");

const item = ({ link, image, text = "" }: Badge) =>
  `<li class="badgebase-item"><a${attributes(link)}>${image ? `<img${attributes(image)}>` : escapeHtml(text)}</a></li>`;

/** How long one Badge takes to move on by one place in the Marquee, and the width of that place. */
const marqueeSeconds = 4;
const marqueeSlot = 12;

/** A Preset's CSS. Every selector starts with the Placeholder's, so it styles nothing else on the page. */
const styles = (preset: Exclude<Preset, "plain">, id: string, count: number) => {
  const list = `[data-badgebase="${id}"] .badgebase`;
  const item = `${list} .badgebase-item`;
  const link = `${item} a`;
  const image = `${item} img`;
  // Spelled out in full, because the page's own rules for lists and images would otherwise show through.
  const reset =
    `${list}{list-style:none;margin:0;padding:0}` +
    `${item}{box-sizing:border-box;list-style:none;margin:0;padding:0}` +
    `${link}{display:block;text-align:center;overflow-wrap:anywhere}` +
    `${image}{display:block;box-sizing:border-box;margin:0;padding:0;border:0;max-width:100%;object-fit:contain}`;
  const row = (height: string) =>
    `${list}{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:1rem}` +
    `${item}{max-width:100%}` +
    `${image}{width:auto;height:${height}}`;

  switch (preset) {
    case "muted":
      return (
        reset +
        row("2.5rem") +
        `${link}{filter:grayscale(1);opacity:.6;transition:filter .2s,opacity .2s}` +
        `${link}:hover,${link}:focus-visible{filter:none;opacity:1}`
      );
    case "full-colour":
      return reset + row("3.375rem");
    case "grid":
      return (
        reset +
        `${list}{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(13rem,100%),1fr));gap:.75rem}` +
        `${item}{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;min-width:0;padding:.75rem;border:1px solid rgba(128,128,128,.3);border-radius:.5rem}` +
        `${image}{width:100%;height:3.5rem}`
      );
    case "marquee": {
      // A still, wrapped row. It becomes a strip only if motion is welcome and the window is too narrow for
      // every Badge side by side: with fewer, a loop that shows each Badge once would be mostly gaps. It is
      // still again while the keyboard is in it. Moving, every Badge sits in the same grid cell and crosses
      // the strip one slot behind the next, so the loop needs no second copy of the Badges.
      const moving = `${list}:not(:has(:focus-visible))`;
      const lap = count * marqueeSeconds;
      const keyframes = `badgebase-${id}`;
      const delays = Array.from(
        { length: count },
        (_, index) =>
          `${moving} .badgebase-item:nth-child(${index + 1}){animation-delay:-${(count - 1 - index) * marqueeSeconds}s}`,
      ).join("");
      return (
        reset +
        row("3rem") +
        `@media(prefers-reduced-motion:no-preference) and (max-width:${count * marqueeSlot}rem){` +
        `${moving}{display:grid;grid-template-columns:minmax(0,100vw);gap:0;overflow:hidden;direction:ltr}` +
        `${moving} .badgebase-item{grid-area:1/1;justify-self:start;width:${marqueeSlot}rem;padding:0 .75rem;` +
        `animation:${keyframes} ${lap}s linear infinite}` +
        `${moving} .badgebase-item img{width:100%}` +
        delays +
        `${moving}:hover .badgebase-item{animation-play-state:paused}` +
        `@keyframes ${keyframes}{from{transform:translateX(${(count - 1) * marqueeSlot}rem)}` +
        "to{transform:translateX(-100%)}}}"
      );
    }
  }
};

/**
 * The Fragment: what goes inside the Placeholder, which is any element with `data-badgebase="<site ID>"`.
 * Plain is the list alone.
 */
export const renderFragment = (site: {
  readonly id: string;
  readonly badges: ReadonlyArray<Badge>;
  readonly preset: Preset;
}) => {
  const style =
    site.preset === "plain" ? "" : `<style>${styles(site.preset, site.id, site.badges.length)}</style>`;
  return `${style}<ul class="badgebase">${site.badges.map(item).join("")}</ul>`;
};
