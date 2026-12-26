import { Effect } from "effect";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { authorize, authorizeWrite } from "./authorize.ts";
import { noSuchSite } from "./errors.ts";
import { toState } from "./state.ts";

/**
 * Publishes the latest saved Fragment, and again if a write lands meanwhile, so that simultaneous writes
 * can't leave an old one live. False if it could not be published.
 */
export const publishLatest = Effect.fn("publishLatest")(function* (id: string) {
  const store = yield* SiteStore;
  const publisher = yield* FragmentPublisher;
  let saved = yield* store.fragment(id);
  while (saved) {
    if (!(yield* publisher.publish(id, saved.fragment))) {
      // Not guarded by revision: this attempt may have overwritten a newer one.
      yield* store.setPublished(id, false);
      return false;
    }
    const latest = yield* store.fragment(id);
    if (latest?.revision === saved.revision) {
      yield* store.setPublished(id, true, saved.revision);
      return true;
    }
    saved = latest;
  }
  return yield* noSuchSite;
});

/** Publishes what is already saved. Changes nothing, so it is safe to repeat. */
export const publishAgain = Effect.fn("publishAgain")(function* (id: string, writeKey: string) {
  yield* authorizeWrite(id, writeKey);
  const published = yield* publishLatest(id);
  return { ...toState(yield* authorize(id, writeKey)), published };
});
