import { Effect } from "effect";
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
      create: () => create().pipe(Effect.provide(services)),
      read: ({ params }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => read(params.id, writeKey)),
          Effect.provide(services),
        ),
    });
  }),
);
