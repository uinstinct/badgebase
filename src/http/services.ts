import { Effect } from "effect";
import { WriteKey } from "../api/auth.ts";
import type { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import type { RateLimiter } from "../hosting/rate-limiter.ts";
import type { SiteStore } from "../hosting/site-store.ts";
import type { SiteKey } from "../sites/authorize.ts";

// Resolved once when the handlers are built. A service first asked for inside a handler would become a
// requirement of every request.
export const hostingServices = Effect.context<SiteStore | FragmentPublisher | RateLimiter>();

/** Runs a use case for the Site in the path, with the request's Write Key. */
export const asOwner = Effect.map(
  hostingServices,
  (services) =>
    <A, E, R>(id: string, use: (key: SiteKey) => Effect.Effect<A, E, R>) =>
      WriteKey.pipe(
        Effect.flatMap((writeKey) => use({ id, writeKey })),
        Effect.provide(services),
      ),
);
