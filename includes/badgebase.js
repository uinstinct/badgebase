/**
 * Badgebase's Edge and Server Includes. Copy this one file; it has no dependencies.
 * See includes/README.md.
 */

const FRESH_MS = 30_000;
const TIMEOUT_MS = 800;

/** @type {Map<string, { until: number, html: string | undefined, saved: string | undefined }>} */
const known = new Map();

/** @param {string} url */
const load = async (url) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return response.ok ? await response.text() : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The Server Include: what to put inside the Placeholder.
 * `undefined` means Badgebase has never been reached, so leave your fallback there.
 *
 * @param {string} service Badgebase's address
 * @param {string} siteId
 * @param {{ get(url: string): Promise<string | undefined>, put(url: string, html: string): Promise<void> }} [store]
 *   where the last known Fragment outlives this process
 * @returns {Promise<string | undefined>}
 */
export const fragment = async (service, siteId, store) => {
  const url = new URL(`/f/${encodeURIComponent(siteId)}`, service).href;
  const entry = known.get(url);
  if (entry && Date.now() < entry.until) {
    return entry.html;
  }
  let html = await load(url);
  let saved = entry?.saved;
  if (html === undefined) {
    html = entry?.html ?? (await store?.get(url));
  } else if (store && html !== saved) {
    try {
      await store.put(url, html);
      saved = html;
    } catch {
      // The page matters more than the copy. The next refresh tries again.
    }
  }
  // Failures are remembered too, so an outage slows one request in 30 seconds, not every one.
  known.set(url, { until: Date.now() + FRESH_MS, html, saved });
  return html;
};

/**
 * The last known Fragment, kept in a Durable Object so it survives restarts and deploys.
 * It works on workers.dev and needs no setup beyond the Wrangler config.
 */
export class LastKnownFragment {
  /** @param {DurableObjectState} state */
  constructor(state) {
    this.storage = state.storage;
  }

  /** @param {Request} request */
  async fetch(request) {
    const stored = await this.storage.get("html");
    if (request.method !== "PUT") {
      return typeof stored === "string" ? new Response(stored) : new Response(null, { status: 404 });
    }
    const html = await request.text();
    if (html !== stored) {
      await this.storage.put("html", html);
    }
    return new Response(null, { status: 204 });
  }
}

/** @param {DurableObjectNamespace | undefined} namespace */
const durableStore = (namespace) => {
  if (!namespace) {
    return undefined;
  }
  /** @param {string} url @param {RequestInit} [init] */
  const call = async (url, init) => {
    try {
      const response = await namespace.get(namespace.idFromName(url)).fetch(url, init);
      return response.ok ? await response.text() : undefined;
    } catch {
      // The page matters more than the copy.
      return undefined;
    }
  };
  return {
    get: (/** @type {string} */ url) => call(url),
    put: async (/** @type {string} */ url, /** @type {string} */ html) => {
      if ((await call(url, { method: "PUT", body: html })) === undefined) {
        throw new Error("The last known Fragment was not saved.");
      }
    },
  };
};

/** The Edge Include: a Worker in front of a static website. */
export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: Fetcher, SERVICE_URL: string, LAST_KNOWN?: DurableObjectNamespace }} env
   */
  async fetch(request, env) {
    // A browser must never be told its copy, with old Badges, is still good.
    const headers = new Headers(request.headers);
    headers.delete("if-none-match");
    headers.delete("if-modified-since");
    const page = await env.ASSETS.fetch(new Request(request, { headers }));
    const rewritten = new HTMLRewriter()
      .on("[data-badgebase]", {
        async element(element) {
          const siteId = element.getAttribute("data-badgebase") ?? "";
          const html = await fragment(env.SERVICE_URL, siteId, durableStore(env.LAST_KNOWN));
          if (html !== undefined) {
            element.setInnerContent(html, { html: true });
          }
        },
      })
      .transform(page);
    const response = new Response(rewritten.body, rewritten);
    response.headers.delete("etag");
    response.headers.delete("last-modified");
    return response;
  },
};
