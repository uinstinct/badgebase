import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { NotFound, TooManyRequests } from "../sites/errors.ts";
import { SiteState } from "../sites/state.ts";
import { Auth } from "./auth.ts";

export const PublishingGroup = HttpApiGroup.make("publishing").add(
  HttpApiEndpoint.get("fragment", "/f/:id", {
    params: { id: Schema.String },
    success: Schema.String.pipe(HttpApiSchema.asText({ contentType: "text/html; charset=utf-8" })),
    error: NotFound,
  }),
  HttpApiEndpoint.post("publish", "/sites/:id/publish", {
    params: { id: Schema.String },
    success: SiteState,
    error: [NotFound, TooManyRequests],
  }).middleware(Auth),
);
