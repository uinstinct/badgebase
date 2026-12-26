import { Effect } from "effect";
import { defaultPreset } from "../badges/badge.ts";
import { renderFragment } from "../badges/render.ts";
import { SiteStore } from "../hosting/site-store.ts";
import { hashKey } from "./authorize.ts";

export const create = Effect.fn("create")(function* () {
  const store = yield* SiteStore;
  const id = crypto.randomUUID();
  const writeKey = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const version = { badges: [], preset: defaultPreset };
  yield* store.create(id, yield* hashKey(writeKey), version, renderFragment({ id, ...version }));
  return { id, writeKey };
});
