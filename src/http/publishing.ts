import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";
import { readFragment } from "../sites/read.ts";
import { hostingServices } from "./services.ts";

export const PublishingLive = HttpApiBuilder.group(
  Api,
  "publishing",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      fragment: ({ params }) =>
        readFragment(params.id).pipe(
          Effect.map((fragment) =>
            HttpServerResponse.text(fragment, {
              contentType: "text/html; charset=utf-8",
              // The Script Include reads this from the Site's own origin.
              headers: { "access-control-allow-origin": "*" },
            }),
          ),
          Effect.provide(services),
        ),
    });
  }),
);
