import { cache, env } from "cloudflare:workers";
import { Effect, Layer, Schedule } from "effect";
import { FragmentPublisher } from "../fragment-publisher.ts";

// Domain mode, switched on by configuration alone (docs/domain-mode.md). cloudflare.config.ts has none of these,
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

/** Labels the cached copies of one Site's Fragment, so that publishing can purge them. */
const cacheTag = (id: string) => `site-${id}`;

// The limit is 5 purges a minute after a burst of 25. Past it `success` is false and the cached copy just
// expires on its own, so a failure here is only logged. Local workerd has no `purge` at all.
const purgeWorkersCache = (id: string) =>
  Effect.tryPromise(async () => {
    const { success, errors } = await cache.purge({ tags: [cacheTag(id)] });
    if (!success) {
      console.warn("Workers Cache purge refused", errors);
    }
  }).pipe(Effect.ignore({ log: true }));

/** Where Includes read Fragments from in domain mode, with no trailing slash. */
export const fragmentsUrl = () => env.FRAGMENTS_URL?.replace(/\/+$/, "") || undefined;

/**
 * Stores the file the CDN serves, unless it already holds this revision or a later one. Each write is
 * conditional on the file it read, so a slow writer can't put an old Fragment over a newer one.
 */
const storeNewest = async (bucket: R2Bucket, key: string, fragment: string, revision: number) => {
  for (let tries = 0; tries < 10; tries += 1) {
    const current = await bucket.head(key);
    if (current && Number(current.customMetadata?.revision ?? -1) >= revision) {
      return;
    }
    const written = await bucket.put(key, fragment, {
      onlyIf: current ? { etagMatches: current.etag } : new Headers({ "if-none-match": "*" }),
      customMetadata: { revision: String(revision) },
      httpMetadata: {
        contentType: "text/html; charset=utf-8",
        // Browsers keep it 30 seconds. The CDN keeps it an hour, in case a purge is lost.
        cacheControl: "public, max-age=30, s-maxage=3600",
      },
    });
    if (written) {
      return;
    }
  }
  throw new Error(`${key} kept changing while being stored.`);
};

/** Writes the file the CDN serves, then removes the CDN's copy of it. */
const publishToCdn = (url: string, id: string, fragment: string, revision: number) =>
  Effect.tryPromise(async () => {
    const bucket = env.FRAGMENTS;
    if (!bucket) {
      throw new Error("FRAGMENTS_URL is set but there is no FRAGMENTS R2 bucket binding.");
    }
    await storeNewest(bucket, `f/${id}`, fragment, revision);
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
    // R2 takes one write a second to a key, so the pauses add up to more than that.
    Effect.retry({ times: 3, schedule: Schedule.exponential("300 millis") }),
    Effect.as(true),
    Effect.catch((error) => Effect.logError("Fragment not published", error).pipe(Effect.as(false))),
  );

// The Worker serves the stored Fragment itself, so without a domain saving it is nearly publishing it.
export const CloudflareFragmentPublisher = Layer.sync(FragmentPublisher, () => {
  const url = fragmentsUrl();
  return {
    target: url ?? "",
    servingHeaders: (id) => ({ "cache-tag": cacheTag(id) }),
    publish: (id, fragment, revision) =>
      // A new Site has no cached copy yet, and purges are scarce.
      (revision === 0 ? Effect.void : purgeWorkersCache(id)).pipe(
        Effect.andThen(url ? publishToCdn(url, id, fragment, revision) : Effect.succeed(true)),
      ),
  };
});
