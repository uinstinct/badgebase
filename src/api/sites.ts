import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { NotFound, TooManyRequests } from "../sites/errors.ts";
import { SiteState } from "../sites/state.ts";
import { Auth } from "./auth.ts";

export const SitesGroup = HttpApiGroup.make("sites").add(
  HttpApiEndpoint.post("create", "/sites", {
    success: Schema.Struct({ id: Schema.String, writeKey: Schema.String }).pipe(HttpApiSchema.status(201)),
    error: TooManyRequests,
  }),
  HttpApiEndpoint.get("read", "/sites/:id", {
    params: { id: Schema.String },
    success: SiteState,
    error: NotFound,
  }).middleware(Auth),
);
