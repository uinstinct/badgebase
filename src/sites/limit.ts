import { Effect } from "effect";
import { RateLimiter } from "../hosting/rate-limiter.ts";
import { TooManyRequests } from "./errors.ts";

/** Counts one request against its limit. */
export const limit = Effect.fn("limit")(function* (action: "create" | "write", key: string) {
  const limiter = yield* RateLimiter;
  if (!(yield* limiter.allow(action, key))) {
    const what = action === "create" ? "new Sites from this IP address" : "writes to this Site";
    return yield* new TooManyRequests({ message: `Too many ${what}. Wait a minute, then try again.` });
  }
});
