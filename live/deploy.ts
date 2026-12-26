/**
 * Deploys what the live check needs.
 *
 *   node live/deploy.ts service   the database and the service, without a domain
 *   node live/deploy.ts site      a new Site, and the test site showing it
 *   node live/deploy.ts stop      deletes the service and redeploys the test site
 *   node live/deploy.ts domain    the bucket, the domain and its rules, and the service using them
 */
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import {
  account,
  answers,
  api,
  configFile,
  createSite,
  domain,
  exportEnv,
  need,
  serviceName,
  siteName,
  until,
  wrangler,
} from "./cloudflare.ts";
import { addCacheRule, addResponseHeaderRule } from "./rules.ts";

/** wrangler.jsonc under the live check's names. */
const writeConfig = (extra: Record<string, unknown> = {}) => {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8")) as {
    d1_databases: ReadonlyArray<Record<string, string>>;
    ratelimits: ReadonlyArray<{ namespace_id: string }>;
  };
  writeFileSync(
    configFile,
    JSON.stringify({
      ...config,
      name: serviceName,
      d1_databases: config.d1_databases.map((database) => ({
        ...database,
        database_name: serviceName,
        database_id: need("LIVE_DATABASE_ID"),
      })),
      // Counters are shared by namespace across an account.
      ratelimits: config.ratelimits.map((limit) => ({ ...limit, namespace_id: `9${limit.namespace_id}` })),
      ...extra,
    }),
  );
};

const deployService = () => wrangler(["deploy", "--config", configFile]);

const deploySite = (vars: Record<string, string>) =>
  wrangler([
    "deploy",
    "--config",
    "test-site/wrangler.jsonc",
    "--name",
    siteName,
    ...Object.entries(vars).flatMap(([name, value]) => ["--var", `${name}:${value}`]),
  ]);

const siteVars = () => ({
  SITE_ID: need("E2E_SITE_ID"),
  SERVICE_URL: need("LIVE_FRAGMENTS"),
  WORKER_URL: need("E2E_SERVICE_URL"),
});

const steps: Record<string, () => Promise<void>> = {
  async service() {
    const { subdomain } = await api<{ subdomain: string }>("GET", `${account()}/workers/subdomain`);
    const { uuid } = await api<{ uuid: string }>("POST", `${account()}/d1/database`, { name: serviceName });
    const service = `https://${serviceName}.${subdomain}.workers.dev`;
    exportEnv({
      LIVE_DATABASE_ID: uuid,
      E2E_SERVICE_URL: service,
      E2E_SITE_URL: `https://${siteName}.${subdomain}.workers.dev`,
      LIVE_FRAGMENTS: service,
    });
    writeConfig();
    wrangler(["d1", "migrations", "apply", "DB", "--remote", "--config", configFile]);
    deployService();
    await answers(`${service}/llms.txt`);
  },

  async site() {
    const { id, writeKey } = await createSite(need("E2E_SERVICE_URL"));
    const mode = need("LIVE_FRAGMENTS") === need("E2E_SERVICE_URL") ? "wd" : "cdn";
    exportEnv({
      E2E_SITE_ID: id,
      E2E_WRITE_KEY: writeKey,
      E2E_RUN: `${need("GITHUB_RUN_ID")}-${need("GITHUB_RUN_ATTEMPT")}-${mode}`,
    });
    // An earlier deployment may still be answering, with another Site, so wait for this one by its mark.
    const mark = `site-${need("E2E_RUN")}`;
    deploySite({ ...siteVars(), RESTARTED: mark });
    await until("the test site's new deployment", async () => {
      const response = await fetch(need("E2E_SITE_URL"));
      return response.headers.get("x-test-site-restarted") === mark ? true : undefined;
    });
  },

  async stop() {
    await api("DELETE", `${account()}/workers/scripts/${serviceName}?force=true`);
    const fragment = `${need("E2E_SERVICE_URL")}/f/${need("E2E_SITE_ID")}`;
    // Deletion takes a moment to reach everywhere, so ask until it has been gone a few times in a row.
    let gone = 0;
    await until("the deleted service to stop answering", async () => {
      gone = (await fetch(fragment)).ok ? 0 : gone + 1;
      return gone >= 5 ? true : undefined;
    });
    deploySite({ ...siteVars(), RESTARTED: need("E2E_RUN") });
  },

  async domain() {
    const bucket = serviceName;
    await api("POST", `${account()}/r2/buckets`, { name: bucket });
    await addCacheRule();
    await addResponseHeaderRule();
    await api("POST", `${account()}/r2/buckets/${bucket}/domains/custom`, {
      domain: need("LIVE_DOMAIN"),
      zoneId: need("CLOUDFLARE_ZONE_ID"),
      enabled: true,
    });
    exportEnv({ LIVE_FRAGMENTS: domain() });
    writeConfig({
      r2_buckets: [{ binding: "FRAGMENTS", bucket_name: bucket }],
      vars: { FRAGMENTS_URL: domain(), ZONE_ID: need("CLOUDFLARE_ZONE_ID") },
    });
    deployService();
    wrangler(["secret", "put", "PURGE_TOKEN", "--config", configFile], need("CLOUDFLARE_PURGE_TOKEN"));
    // The guide names the domain once the new configuration is what answers. The secret follows shortly.
    await until("the service to use the domain", async () => {
      const guide = await (await fetch(`${need("E2E_SERVICE_URL")}/llms.txt`)).text();
      return guide.includes(domain()) ? true : undefined;
    });
    await sleep(30_000);
    // A missing file is a 404 once the domain and its certificate are ready.
    await until(
      `${domain()} to serve the bucket`,
      async () => ((await fetch(`${domain()}/f/none`)).status === 404 ? true : undefined),
      { seconds: 600, every: 10 },
    );
  },
};

const step = steps[process.argv[2] ?? ""];
if (!step) {
  throw new Error(`Unknown step. One of: ${Object.keys(steps).join(", ")}`);
}
await step();
