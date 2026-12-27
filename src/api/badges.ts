import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Badge, Rejection } from "../badges/badge.ts";
import { Conflict, NotFound, PasteTooLarge, SiteTooLarge, TooManyRequests } from "../sites/errors.ts";
import { SiteState, siteStateFields } from "../sites/state.ts";
import { Auth } from "./auth.ts";
import { RequestBody } from "./errors.ts";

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
    error: [NotFound, Conflict, PasteTooLarge, SiteTooLarge, TooManyRequests],
  })
    .middleware(RequestBody)
    .middleware(Auth),
  HttpApiEndpoint.delete("remove", "/sites/:id/badges/:badgeId", {
    params: { id: Schema.String, badgeId: Schema.String },
    success: SiteState,
    error: [NotFound, Conflict, TooManyRequests],
  }).middleware(Auth),
  HttpApiEndpoint.put("reorder", "/sites/:id/badges/order", {
    params: { id: Schema.String },
    payload: Schema.Struct({ ids: Schema.Array(Schema.String) }),
    success: SiteState,
    error: [NotFound, Conflict, TooManyRequests],
  })
    .middleware(RequestBody)
    .middleware(Auth),
);
