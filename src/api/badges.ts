import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Badge, Rejection } from "../badges/badge.ts";
import { Conflict, NotFound, PasteTooLarge } from "../sites/errors.ts";
import { siteStateFields } from "../sites/state.ts";
import { Auth } from "./auth.ts";

export const BadgesGroup = HttpApiGroup.make("badges").add(
  HttpApiEndpoint.post("add", "/sites/:id/badges", {
    params: { id: Schema.String },
    payload: Schema.Struct({ snippets: Schema.String }),
    success: Schema.Struct({
      ...siteStateFields,
      added: Schema.Array(Badge),
      unchanged: Schema.Array(Badge),
      rejected: Schema.Array(Rejection),
    }),
    error: [NotFound, Conflict, PasteTooLarge],
  }).middleware(Auth),
);
