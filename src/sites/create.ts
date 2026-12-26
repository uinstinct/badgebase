import { Effect } from "effect";
import { defaultPreset } from "../badges/badge.ts";
import { renderFragment } from "../badges/render.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { hashKey } from "./authorize.ts";
import { limit } from "./limit.ts";
import { publishLatest } from "./publish.ts";

/** `ipAddress` is the caller's, which creation is limited by. */
export const create = Effect.fn("create")(function* (ipAddress: string | undefined) {
  yield* limit("create", ipAddress ?? "unknown");
  const store = yield* SiteStore;
  const id = crypto.randomUUID();
  const writeKey = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const version = { badges: [], preset: defaultPreset };
  yield* store.create(id, yield* hashKey(writeKey), version, renderFragment({ id, ...version }));
  yield* publishLatest(id).pipe(Effect.orDie);
  return { id, writeKey };
});
