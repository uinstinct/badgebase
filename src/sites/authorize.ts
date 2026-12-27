import { Effect } from "effect";
import { SiteStore } from "../hosting/site-store.ts";
import { noSuchSite, Unauthorized } from "./errors.ts";
import { limit } from "./limit.ts";

export const hashKey = (writeKey: string) =>
  Effect.promise(async () =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(writeKey))).toHex(),
  );

/** A site ID and what is claimed to be its Write Key. */
export interface SiteKey {
  readonly id: string;
  readonly writeKey: string;
}

/** The Site, if this is its Write Key. */
export const authorize = Effect.fn("authorize")(function* ({ id, writeKey }: SiteKey) {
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
export const authorizeWrite = Effect.fn("authorizeWrite")(function* (key: SiteKey) {
  yield* authorize(key);
  yield* limit("write", key.id);
});
