import { Effect } from "effect";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { authorize } from "./authorize.ts";
import { noSuchSite } from "./errors.ts";
import { toState } from "./state.ts";

export const read = Effect.fn("read")(function* (id: string, writeKey: string) {
  const { target } = yield* FragmentPublisher;
  return toState(yield* authorize(id, writeKey), target);
});

export const readFragment = Effect.fn("readFragment")(function* (id: string) {
  const store = yield* SiteStore;
  return (yield* store.fragment(id))?.fragment ?? (yield* noSuchSite);
});
