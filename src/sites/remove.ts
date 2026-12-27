import { Effect } from "effect";
import type { SiteKey } from "./authorize.ts";
import { rearrange } from "./change.ts";
import { NotFound } from "./errors.ts";

export const removeBadge = (key: SiteKey, badgeId: string) =>
  rearrange(key, (site) => {
    const badges = site.badges.filter((badge) => badge.id !== badgeId);
    return badges.length === site.badges.length
      ? Effect.fail(new NotFound({ message: "No such Badge. Read the Site for its Badge IDs." }))
      : Effect.succeed({ next: { badges, preset: site.preset } });
  });
