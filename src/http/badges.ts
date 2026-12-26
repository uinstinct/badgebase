import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { WriteKey } from "../api/auth.ts";
import { Api } from "../api/index.ts";
import { addSnippets } from "../sites/add.ts";
import { hostingServices } from "./services.ts";

export const BadgesLive = HttpApiBuilder.group(
  Api,
  "badges",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      add: ({ params, payload }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => addSnippets(params.id, writeKey, payload.snippets)),
          Effect.provide(services),
        ),
    });
  }),
);
