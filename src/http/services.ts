import { Effect } from "effect";
import type { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import type { RateLimiter } from "../hosting/rate-limiter.ts";
import type { SiteStore } from "../hosting/site-store.ts";

// Resolved once when the handlers are built. A service first asked for inside a handler would become a
// requirement of every request.
export const hostingServices = Effect.context<SiteStore | FragmentPublisher | RateLimiter>();
