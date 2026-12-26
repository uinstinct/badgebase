import { env } from "cloudflare:workers";
import { Effect, Layer } from "effect";
import { RateLimiter } from "../rate-limiter.ts";

export const CloudflareRateLimiter = Layer.succeed(RateLimiter, {
  allow: (action, key) =>
    Effect.promise(async () => {
      const limiter = action === "create" ? env.CREATE_LIMIT : env.WRITE_LIMIT;
      return (await limiter.limit({ key })).success;
    }),
});
