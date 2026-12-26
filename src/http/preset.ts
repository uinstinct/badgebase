import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { WriteKey } from "../api/auth.ts";
import { Api } from "../api/index.ts";
import { choosePreset } from "../sites/preset.ts";
import { hostingServices } from "./services.ts";

export const PresetLive = HttpApiBuilder.group(
  Api,
  "preset",
  Effect.fn(function* (handlers) {
    const services = yield* hostingServices;
    return handlers.handleAll({
      set: ({ params, payload }) =>
        WriteKey.pipe(
          Effect.flatMap((writeKey) => choosePreset(params.id, writeKey, payload.preset)),
          Effect.provide(services),
        ),
    });
  }),
);
