import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { WriteKey } from "../api/auth.ts";
import { Api } from "../api/index.ts";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { publishAgain } from "../sites/publish.ts";
import { readFragment } from "../sites/read.ts";
import { hostingServices } from "./services.ts";

export const PublishingLive = HttpApiBuilder.group(
  Api,
  "publishing",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      fragment: ({ params }) =>
        Effect.all([readFragment(params.id), FragmentPublisher]).pipe(
          Effect.map(([fragment, publisher]) =>
            HttpServerResponse.text(fragment, {
              contentType: "text/html; charset=utf-8",
              // With a domain, a zone rule adds the last two headers instead (docs/domain-mode.md).
              headers: {
                "cache-control": "public, max-age=30",
                ...publisher.servingHeaders(params.id),
                // The Script Include reads this from the Site's own origin.
                "access-control-allow-origin": "*",
                "x-robots-tag": "noindex",
              },
            }),
          ),
          Effect.provide(services),
        ),
      publish: ({ params }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => publishAgain(params.id, writeKey)),
          Effect.provide(services),
        ),
    });
  }),
);
