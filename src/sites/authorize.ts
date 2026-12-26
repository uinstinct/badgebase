import { Effect } from "effect";
import { SiteStore } from "../hosting/site-store.ts";
import { noSuchSite, Unauthorized } from "./errors.ts";
import { limit } from "./limit.ts";

export const hashKey = (writeKey: string) =>
  Effect.promise(async () =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(writeKey))).toHex(),
  );

/** The Site, if this is its Write Key. */
export const authorize = Effect.fn("authorize")(function* (id: string, writeKey: string) {
  const store = yield* SiteStore;
  const site = yield* store.find(id);
  if (!site) {
    return yield* noSuchSite;
  }
  if ((yield* hashKey(writeKey)) !== site.keyHash) {
    return yield* new Unauthorized({
      message: "Wrong Write Key. Send the key returned when this Site was created, as a bearer token.",
    });
  }
  return site;
});

/** As `authorize`, counted against the Site's write limit. Only the Owner's requests count. */
export const authorizeWrite = Effect.fn("authorizeWrite")(function* (id: string, writeKey: string) {
  yield* authorize(id, writeKey);
  yield* limit("write", id);
});
