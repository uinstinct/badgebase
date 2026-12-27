import { HttpResponse, http, passthrough } from "msw";
import { setupServer } from "msw/node";

/** The variables of a service with a domain. */
export const domainVars = {
  FRAGMENTS_URL: "https://badges.example.com",
  ZONE_ID: "zone",
  PURGE_TOKEN: "token",
};

/** What an operator adds to the configuration for a domain, see docs/domain-mode.md. */
export const domainConfig = { r2_buckets: [{ binding: "FRAGMENTS", bucket_name: "badgebase-fragments" }] };

export const purgeApi = "https://api.cloudflare.com/client/v4/zones/zone/purge_cache";
export const purgeFailure = () => HttpResponse.json({ success: false }, { status: 500 });

/** Only Cloudflare's purge API is intercepted. */
export const interceptPurges = () => {
  const purged: Array<{ authorization: string | null; body: unknown }> = [];
  const network = setupServer(
    http.all(/^http:\/\/(127\.0\.0\.1|localhost)/, () => passthrough()),
    http.post(purgeApi, async ({ request }) => {
      purged.push({ authorization: request.headers.get("authorization"), body: await request.json() });
      return HttpResponse.json({ success: true });
    }),
  );
  return { network, purged };
};
