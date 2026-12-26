import { cache, env } from "cloudflare:workers";
import { Effect, Layer, Schedule } from "effect";
import { cacheTag, FragmentPublisher } from "../fragment-publisher.ts";

// Domain mode, switched on by configuration alone (docs/domain-mode.md). wrangler.jsonc has none of these,
// so the generated types don't either.
declare global {
  namespace Cloudflare {
    interface Env {
      FRAGMENTS_URL?: string;
      FRAGMENTS?: R2Bucket;
      ZONE_ID?: string;
      PURGE_TOKEN?: string;
    }
  }
}

// The limit is 5 purges a minute after a burst of 25. Past it `success` is false and the cached copy just
// expires on its own, so a failure here is only logged. Local workerd has no `purge` at all.
const purgeWorkersCache = (id: string) =>
  Effect.tryPromise(async () => {
    const { success, errors } = await cache.purge({ tags: [cacheTag(id)] });
    if (!success) {
      console.warn("Workers Cache purge refused", errors);
    }
  }).pipe(Effect.ignore({ log: true }));

/** Writes the file the CDN serves, then removes the CDN's copy of it. */
const publishToCdn = (url: string, id: string, fragment: string) =>
  Effect.tryPromise(async () => {
    const bucket = env.FRAGMENTS;
    if (!bucket) {
      throw new Error("FRAGMENTS_URL is set but there is no FRAGMENTS R2 bucket binding.");
    }
    await bucket.put(`f/${id}`, fragment, {
      httpMetadata: {
        contentType: "text/html; charset=utf-8",
        // Browsers keep it 30 seconds. The CDN keeps it an hour, in case a purge is lost.
        cacheControl: "public, max-age=30, s-maxage=3600",
      },
    });
    const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.ZONE_ID}/purge_cache`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.PURGE_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ files: [`${url}/f/${id}`] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`Purge failed: ${response.status} ${await response.text()}`);
    }
  }).pipe(
    Effect.retry({ times: 2, schedule: Schedule.exponential("200 millis") }),
    Effect.as(true),
    Effect.catch((error) => Effect.logError("Fragment not published", error).pipe(Effect.as(false))),
  );

// The Worker serves the stored Fragment itself, so without a domain saving it is nearly publishing it.
export const CloudflareFragmentPublisher = Layer.succeed(FragmentPublisher, {
  publish: (id, fragment) =>
    purgeWorkersCache(id).pipe(
      Effect.andThen(
        env.FRAGMENTS_URL ? publishToCdn(env.FRAGMENTS_URL, id, fragment) : Effect.succeed(true),
      ),
    ),
});
