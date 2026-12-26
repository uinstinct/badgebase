import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Preset } from "../badges/badge.ts";
import { Conflict, NotFound, SiteTooLarge, TooManyRequests } from "../sites/errors.ts";
import { SiteState } from "../sites/state.ts";
import { Auth } from "./auth.ts";
import { RequestBody } from "./errors.ts";

/** Choosing the Preset. */
export const PresetGroup = HttpApiGroup.make("preset").add(
  HttpApiEndpoint.put("set", "/sites/:id/preset", {
    params: { id: Schema.String },
    payload: Schema.Struct({ preset: Preset }),
    success: SiteState,
    error: [NotFound, Conflict, SiteTooLarge, TooManyRequests],
  })
    .middleware(RequestBody)
    .middleware(Auth),
);
