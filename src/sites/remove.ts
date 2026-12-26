import { Effect } from "effect";
import { change } from "./change.ts";
import { NotFound } from "./errors.ts";

export const removeBadge = (id: string, writeKey: string, badgeId: string) =>
  change(id, writeKey, (site) => {
    const badges = site.badges.filter((badge) => badge.id !== badgeId);
    return badges.length === site.badges.length
      ? Effect.fail(new NotFound({ message: "No such Badge. Read the Site for its Badge IDs." }))
      : Effect.succeed({ next: { badges, preset: site.preset }, result: undefined });
  }).pipe(
    Effect.map(({ state }) => state),
    // A Site never grows this way.
    Effect.catchTag("SiteTooLarge", Effect.die),
  );
