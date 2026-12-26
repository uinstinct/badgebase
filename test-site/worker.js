import edge, { fragment } from "../includes/badgebase.js";

export { LastKnownFragment } from "../includes/badgebase.js";

/**
 * A real website has its site ID written in its pages and uses the include as its Worker.
 * The test site gets the ID and Badgebase's address from variables, so tests can use a new Site.
 * `WORKER_URL` is Badgebase's own address, needed when Fragments are elsewhere (domain mode).
 * `RESTARTED` marks a new deployment, so a test can wait for it.
 *
 * @typedef {{ ASSETS: Fetcher, SERVICE_URL: string, WORKER_URL?: string, RESTARTED?: string, SITE_ID: string, LAST_KNOWN: DurableObjectNamespace }} TestSiteEnv
 */

/** @param {Response} page @param {TestSiteEnv} env */
const fillIn = (page, env) =>
  new HTMLRewriter()
    .on("[data-badgebase]", {
      element: (element) => {
        element.setAttribute("data-badgebase", env.SITE_ID);
      },
    })
    .on('script[src$="/script.js"]', {
      element: (element) => {
        const address = env.WORKER_URL || env.SERVICE_URL;
        element.setAttribute("src", new URL("/script.js", address).href);
        if (address !== env.SERVICE_URL) {
          element.setAttribute("data-service", env.SERVICE_URL);
        }
      },
    })
    .transform(page);

/** A server-rendered page: the server asks for the Fragment and writes it into the markup. */
const serverPage = async (/** @type {TestSiteEnv} */ env) => {
  const badges = (await fragment(env.SERVICE_URL, env.SITE_ID)) ?? "<p>Fallback Badges</p>";
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Badgebase test site: Server Include</title></head>
<body><h1>Server Include</h1><div data-badgebase="${env.SITE_ID}">${badges}</div></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
};

export default {
  /**
   * @param {Request} request
   * @param {TestSiteEnv} env
   */
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/server") {
      return serverPage(env);
    }
    if (pathname === "/script") {
      return fillIn(await env.ASSETS.fetch(request), env);
    }
    // The homepage, and the only page that uses the Edge Include.
    const assets = {
      fetch: async (/** @type {Request} */ assetRequest) => fillIn(await env.ASSETS.fetch(assetRequest), env),
      connect: env.ASSETS.connect,
    };
    const response = await edge.fetch(request, { ...env, ASSETS: assets });
    if (env.RESTARTED) {
      response.headers.set("x-test-site-restarted", env.RESTARTED);
    }
    return response;
  },
};
