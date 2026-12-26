import { Effect } from "effect";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { authorize, authorizeWrite } from "./authorize.ts";
import { noSuchSite } from "./errors.ts";
import { toState } from "./state.ts";

/** How many Sites one run of `publishPending` publishes, to stay within a free Worker's limits. */
const batch = 8;

/**
 * Publishes the latest saved Fragment and records the result, unless someone has written since: that writer
 * publishes theirs, and the publisher never lets this one replace it. False if it could not be published.
 */
export const publishLatest = Effect.fn("publishLatest")(function* (id: string) {
  const store = yield* SiteStore;
  const publisher = yield* FragmentPublisher;
  const saved = (yield* store.fragment(id)) ?? (yield* noSuchSite);
  const published = yield* publisher.publish(id, saved.fragment, saved.revision);
  yield* store.setPublished(id, published ? publisher.target : null, saved.revision);
  return published;
});

/** As `publishLatest`, then the Site as it now is. */
export const publishAndRead = Effect.fn("publishAndRead")(function* (id: string, writeKey: string) {
  const published = yield* publishLatest(id);
  const { target } = yield* FragmentPublisher;
  const state = toState(yield* authorize(id, writeKey), target);
  // A later write may still be on its way, but this one is live.
  return { ...state, published: published || state.published };
});

/** Publishes what is already saved. Changes nothing, so it is safe to repeat. */
export const publishAgain = Effect.fn("publishAgain")(function* (id: string, writeKey: string) {
  yield* authorizeWrite(id, writeKey);
  return yield* publishAndRead(id, writeKey);
});

/**
 * Publishes Sites that are not live where Fragments are now read: those made before a domain was added, and
 * those whose publishing failed. Run on a schedule, as it needs no Write Key.
 */
export const publishPending = Effect.fn("publishPending")(function* () {
  const store = yield* SiteStore;
  const publisher = yield* FragmentPublisher;
  const ids = yield* store.unpublished(publisher.target, batch);
  yield* Effect.forEach(ids, (id) => Effect.orDie(publishLatest(id)), { discard: true });
});
