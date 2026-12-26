import { Effect } from "effect";
import { defaultPreset } from "../badges/badge.ts";
import { renderFragment } from "../badges/render.ts";
import { RateLimiter } from "../hosting/rate-limiter.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { hashKey } from "./authorize.ts";
import { limit } from "./limit.ts";
import { publishLatest } from "./publish.ts";

/** `headers` are the request's: creation is limited by who sent it. */
export const create = Effect.fn("create")(function* (headers: Readonly<Record<string, string | undefined>>) {
  const limiter = yield* RateLimiter;
  yield* limit("create", limiter.caller(headers));
  const store = yield* SiteStore;
  const id = crypto.randomUUID();
  const writeKey = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const version = { badges: [], preset: defaultPreset };
  yield* store.create(id, yield* hashKey(writeKey), version, renderFragment({ id, ...version }));
  yield* publishLatest(id).pipe(Effect.orDie);
  return { id, writeKey };
});
