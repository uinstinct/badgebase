import { Effect } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { WriteKey } from "../api/auth.ts";
import { Api } from "../api/index.ts";
import { create } from "../sites/create.ts";
import { read } from "../sites/read.ts";
import { hostingServices } from "./services.ts";

export const SitesLive = HttpApiBuilder.group(
  Api,
  "sites",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      create: () =>
        HttpServerRequest.HttpServerRequest.pipe(
          // Cloudflare sets this header itself, so a caller can't choose it.
          Effect.flatMap((request) => create(request.headers["cf-connecting-ip"])),
          Effect.provide(services),
        ),
      read: ({ params }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => read(params.id, writeKey)),
          Effect.provide(services),
        ),
    });
  }),
);
