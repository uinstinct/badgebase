import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";
import { addSnippets } from "../sites/add.ts";
import { removeBadge } from "../sites/remove.ts";
import { setOrder } from "../sites/reorder.ts";
import { asOwner } from "./services.ts";

export const BadgesLive = HttpApiBuilder.group(
  Api,
  "badges",
  Effect.fn(function* (handlers) {
    const owner = yield* asOwner;
    return handlers.handleAll({
      add: ({ params, payload }) => owner(params.id, (key) => addSnippets(key, payload.snippets)),
      remove: ({ params }) => owner(params.id, (key) => removeBadge(key, params.badgeId)),
      reorder: ({ params, payload }) => owner(params.id, (key) => setOrder(key, payload.ids)),
    });
  }),
);
