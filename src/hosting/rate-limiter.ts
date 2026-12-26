import { Context, type Effect } from "effect";

export class RateLimiter extends Context.Service<
  RateLimiter,
  {
    /** Who sent a request, from its headers: what Site creation is counted against. */
    caller(headers: Readonly<Record<string, string | undefined>>): string;
    /** Counts one request. False once the caller is over the limit. */
    allow(action: "create" | "write", key: string): Effect.Effect<boolean>;
  }
>()("badgebase/RateLimiter") {}
