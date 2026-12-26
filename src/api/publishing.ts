import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { NotFound } from "../sites/errors.ts";

export const PublishingGroup = HttpApiGroup.make("publishing").add(
  HttpApiEndpoint.get("fragment", "/f/:id", {
    params: { id: Schema.String },
    success: Schema.String.pipe(HttpApiSchema.asText({ contentType: "text/html; charset=utf-8" })),
    error: NotFound,
  }),
);
