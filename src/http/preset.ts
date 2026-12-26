import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";
import { choosePreset } from "../sites/preset.ts";
import { asOwner } from "./services.ts";

export const PresetLive = HttpApiBuilder.group(
  Api,
  "preset",
  Effect.fn(function* (handlers) {
    const owner = yield* asOwner;
    return handlers.handleAll({
      set: ({ params, payload }) => owner(params.id, (key) => choosePreset(key, payload.preset)),
    });
  }),
);
