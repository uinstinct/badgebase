import { Effect } from "effect";
import { change } from "./change.ts";

/**
 * Puts the named Badges first, in the order given. Badges not named, perhaps because someone else has just
 * added them, follow in their current order, and IDs of no Badge are ignored. So none is ever lost.
 */
export const setOrder = (id: string, writeKey: string, ids: ReadonlyArray<string>) =>
  change(id, writeKey, (site) => {
    const rank = new Map([...new Set(ids)].map((badgeId, index) => [badgeId, index]));
    const badges = site.badges.toSorted(
      (a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size),
    );
    const moved = badges.some((badge, index) => badge !== site.badges[index]);
    return { ...(moved ? { next: { badges, preset: site.preset } } : {}), result: undefined };
  }).pipe(
    Effect.map(({ state }) => state),
    // A Site never grows this way.
    Effect.catchTag("SiteTooLarge", Effect.die),
  );
