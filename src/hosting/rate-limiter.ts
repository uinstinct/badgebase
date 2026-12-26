import { Context, type Effect } from "effect";

export class RateLimiter extends Context.Service<
  RateLimiter,
  {
    /** Counts one request. False once the caller is over the limit. */
    allow(action: "create" | "write", key: string): Effect.Effect<boolean>;
  }
>()("badgebase/RateLimiter") {}
