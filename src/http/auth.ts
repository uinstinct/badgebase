import { Effect, Layer, Redacted } from "effect";
import { Auth, WriteKey } from "../api/auth.ts";
import { Unauthorized } from "../sites/errors.ts";

export const AuthLive = Layer.succeed(Auth, {
  bearer: (httpEffect, { credential }) => {
    const writeKey = Redacted.value(credential);
    return writeKey === ""
      ? Effect.fail(
          new Unauthorized({ message: "Missing Write Key. Send it as `Authorization: Bearer <key>`." }),
        )
      : Effect.provideService(httpEffect, WriteKey, writeKey);
  },
});
