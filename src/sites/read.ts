import { Effect } from "effect";
import { SiteStore } from "../hosting/site-store.ts";
import { authorize } from "./authorize.ts";
import { noSuchSite } from "./errors.ts";
import { toState } from "./state.ts";

export const read = (id: string, writeKey: string) => authorize(id, writeKey).pipe(Effect.map(toState));

export const readFragment = Effect.fn("readFragment")(function* (id: string) {
  const store = yield* SiteStore;
  return (yield* store.fragment(id))?.fragment ?? (yield* noSuchSite);
});
