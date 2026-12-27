/** Deletes everything the live check deploys, whatever state it was left in. Safe to run twice. */
import { ApiError, account, api, serviceName, siteName } from "./cloudflare.ts";
import { report } from "./report.ts";
import { phases, removeRules } from "./rules.ts";

const failures: Array<string> = [];

/** One deletion. Something already gone is fine, and a failure doesn't stop the rest. */
const attempt = async (what: string, remove: () => Promise<unknown>) => {
  try {
    await remove();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) {
      failures.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};

const bucket = `${account()}/r2/buckets/${serviceName}`;

for (const phase of Object.values(phases)) {
  await attempt(`rules in ${phase}`, () => removeRules(phase));
}
await attempt("test site Worker", () => api("DELETE", `${account()}/workers/scripts/${siteName}?force=true`));
await attempt("service Worker", () =>
  api("DELETE", `${account()}/workers/scripts/${serviceName}?force=true`),
);
await attempt("custom domain", () => api("DELETE", `${bucket}/domains/custom/${process.env["LIVE_DOMAIN"]}`));
await attempt("bucket contents", async () => {
  // Listed a page at a time, so list again until nothing is left.
  const list = () => api<ReadonlyArray<{ key: string }>>("GET", `${bucket}/objects?per_page=1000`);
  for (let objects = await list(); objects.length > 0; objects = await list()) {
    for (const { key } of objects) {
      await api("DELETE", `${bucket}/objects/${encodeURIComponent(key)}`);
    }
  }
});
await attempt("bucket", () => api("DELETE", bucket));
await attempt("database", async () => {
  const found = await api<ReadonlyArray<{ name: string; uuid: string }>>(
    "GET",
    `${account()}/d1/database?name=${serviceName}`,
  );
  for (const { uuid } of found.filter(({ name }) => name === serviceName)) {
    await api("DELETE", `${account()}/d1/database/${uuid}`);
  }
});

if (failures.length > 0) {
  report("Was everything cleaned up?", `NO. Delete these by hand:\n\n${failures.join("\n")}`);
  process.exitCode = 1;
}
