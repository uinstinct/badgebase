import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";
import { redo, undo } from "../sites/history.ts";
import { asOwner } from "./services.ts";

export const HistoryLive = HttpApiBuilder.group(
  Api,
  "history",
  Effect.fn(function* (handlers) {
    const owner = yield* asOwner;
    return handlers.handleAll({
      undo: ({ params }) => owner(params.id, undo),
      redo: ({ params }) => owner(params.id, redo),
    });
  }),
);
