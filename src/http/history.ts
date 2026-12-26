import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { WriteKey } from "../api/auth.ts";
import { Api } from "../api/index.ts";
import { redo, undo } from "../sites/history.ts";
import { hostingServices } from "./services.ts";

export const HistoryLive = HttpApiBuilder.group(
  Api,
  "history",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      undo: ({ params }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => undo(params.id, writeKey)),
          Effect.provide(services),
        ),
      redo: ({ params }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => redo(params.id, writeKey)),
          Effect.provide(services),
        ),
    });
  }),
);
