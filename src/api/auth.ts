import { Context } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";
import { Unauthorized } from "../sites/errors.ts";

export class WriteKey extends Context.Service<WriteKey, string>()("badgebase/WriteKey") {}

/** Requires a Write Key as a bearer token. Whether it is the right one is for the Sites module. */
export class Auth extends HttpApiMiddleware.Service<Auth, { provides: WriteKey }>()("badgebase/Auth", {
  security: { bearer: HttpApiSecurity.bearer },
  error: Unauthorized,
}) {}
