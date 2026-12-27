import { env } from "cloudflare:workers";
import { Effect, Layer } from "effect";
import { RateLimiter } from "../rate-limiter.ts";

export const CloudflareRateLimiter = Layer.succeed(RateLimiter, {
  // Cloudflare sets this header itself, so a caller can't choose it.
  caller: (headers) => headers["cf-connecting-ip"] ?? "unknown",
  allow: (action, key) =>
    Effect.promise(async () => {
      const limiter = action === "create" ? env.CREATE_LIMIT : env.WRITE_LIMIT;
      return (await limiter.limit({ key })).success;
    }),
});
