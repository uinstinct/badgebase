/**
 * What only Cloudflare itself can confirm. Each check reports its question and answer, and fails the step
 * if the answer is bad or could not be found.
 *
 *   node live/check.ts cache          repeat reads are cache hits and changes appear, without a domain
 *   node live/check.ts same-account   the test site reads Fragments over workers.dev
 *   node live/check.ts billing        cache hits on the domain are not billed as R2 reads
 *   node live/check.ts domain         cache hits, changes and purging by Origin on the domain
 */
import { setTimeout as sleep } from "node:timers/promises";
import {
  ApiError,
  addBadge,
  api,
  createSite,
  domain,
  need,
  type Site,
  serviceName,
  until,
} from "./cloudflare.ts";
import { report } from "./report.ts";
import { addBypassRule, addRemoveOriginRule, phases, removeRules } from "./rules.ts";

const origin = { origin: "https://x.test" };
/** "About 30 seconds", with room for the request itself. */
const promised = 45;
/** Time for a new zone rule to reach everywhere. */
const settle = () => sleep(60_000);

const read = async (url: string, headers: Record<string, string> = {}) => {
  const response = await fetch(url, { headers });
  return {
    ok: response.ok,
    cache: response.headers.get("cf-cache-status") ?? "none",
    headers: response.headers,
    html: await response.text(),
  };
};

const hit = (url: string, headers: Record<string, string> = {}) =>
  until(
    `a cache hit from ${url}`,
    async () => {
      const seen = await read(url, headers);
      return seen.ok && seen.cache === "HIT" ? seen : undefined;
    },
    // A new zone's cache rule takes a moment.
    { seconds: 120 },
  );

/** Seconds until the change shows, or undefined if it doesn't in time. */
const appears = async (url: string, name: string, headers: Record<string, string> = {}) => {
  const started = Date.now();
  try {
    await until(
      `${name} at ${url}`,
      async () => ((await read(url, headers)).html.includes(`${name}.example`) ? true : undefined),
      { seconds: promised },
    );
  } catch {
    return undefined;
  }
  return Math.ceil((Date.now() - started) / 1000);
};

const assert = (condition: boolean, message: string) => {
  if (!condition) {
    throw new Error(message);
  }
};

/** A published Site with one Badge, and the address its Fragment is read from. */
const newSite = async (fragments: string): Promise<Site & { readonly url: string }> => {
  const service = need("E2E_SERVICE_URL");
  const site = await createSite(service);
  await addBadge(service, site, "one");
  return { ...site, url: `${fragments}/f/${site.id}` };
};

const changeAppears = async (site: Site & { url: string }, mode: string) => {
  await addBadge(need("E2E_SERVICE_URL"), site, "two");
  const seconds = await appears(site.url, "two");
  assert(seconds !== undefined, `The change did not appear within ${promised} seconds (${mode}).`);
  report(`Does a change appear within about 30 seconds (${mode})?`, `YES, after ${seconds} s.`);
};

/** R2 reads of the bucket since `since`, as R2 counts them for billing (Class B). */
const bucketReads = async (since: string) => {
  const answer = await api<{
    data?: {
      viewer: {
        accounts: ReadonlyArray<{
          r2OperationsAdaptiveGroups: ReadonlyArray<{
            sum: { requests: number };
            dimensions: { actionType: string };
          }>;
        }>;
      };
    };
    errors?: unknown;
  }>("POST", "/graphql", {
    query: `query ($account: string!, $bucket: string!, $since: Time!, $now: Time!) {
      viewer { accounts(filter: { accountTag: $account }) {
        r2OperationsAdaptiveGroups(limit: 1000,
          filter: { bucketName: $bucket, datetime_geq: $since, datetime_leq: $now }) {
          sum { requests }
          dimensions { actionType }
        }
      } }
    }`,
    variables: {
      account: need("CLOUDFLARE_ACCOUNT_ID"),
      bucket: serviceName,
      since,
      now: new Date().toISOString(),
    },
  });
  if (!answer.data) {
    throw new Error(`R2 analytics query failed: ${JSON.stringify(answer.errors)}`);
  }
  return (answer.data.viewer.accounts[0]?.r2OperationsAdaptiveGroups ?? [])
    .filter(({ dimensions }) => ["GetObject", "HeadObject"].includes(dimensions.actionType))
    .reduce((total, { sum }) => total + sum.requests, 0);
};

/** Analytics lag behind. Waits for at least `atLeast` reads, then for the number to stop moving. */
const settledReads = async (since: string, atLeast: number) => {
  let last = -1;
  let same = 0;
  return await until(
    `R2's analytics to show at least ${atLeast} reads and settle`,
    async () => {
      const count = await bucketReads(since);
      same = count === last ? same + 1 : 0;
      last = count;
      console.log(`R2 reads counted so far: ${count}`);
      return count >= atLeast && same >= 5 ? count : undefined;
    },
    { seconds: 1800, every: 60 },
  );
};

const billingQuestion = "Are cache hits billed as R2 reads?";

const checks: Record<string, () => Promise<void>> = {
  async cache() {
    const site = await newSite(need("E2E_SERVICE_URL"));
    await hit(site.url);
    report("Are repeat reads cache hits (workers.dev)?", "YES.");
    await changeAppears(site, "workers.dev");
  },

  async "same-account"() {
    const site = { id: need("E2E_SITE_ID"), writeKey: need("E2E_WRITE_KEY") };
    await addBadge(need("E2E_SERVICE_URL"), site, "same-account");
    const seconds = await appears(need("E2E_SITE_URL"), "same-account");
    assert(seconds !== undefined, "The test site's homepage never showed the Badge.");
    report(
      "Can the test site read Fragments from the service over workers.dev in the same account?",
      "YES, with the global_fetch_strictly_public compatibility flag (not tried without it).",
    );
  },

  async billing() {
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const site = await newSite(domain());
    await hit(site.url);
    // The reads that filled the cache must show up, or a count of zero would prove nothing.
    const before = await settledReads(since, 1);

    const requests = 1000;
    let hits = 0;
    for (let sent = 0; sent < requests; sent += 20) {
      const batch = await Promise.all(Array.from({ length: 20 }, () => read(site.url)));
      hits += batch.filter(({ ok, cache }) => ok && cache === "HIT").length;
    }
    assert(hits >= requests * 0.95, `Only ${hits} of ${requests} requests were cache hits.`);

    // One more real read, made afterwards: once it is counted, the others would be too.
    const marker = await newSite(domain());
    await read(marker.url);
    const after = await settledReads(since, before + 1);

    const counted = after - before;
    const expected = requests - hits + 1;
    const figures = `${requests} requests, ${hits} cache hits, ${counted} R2 reads counted (about ${expected} expected if hits are free).`;
    if (counted > expected + 50) {
      report(billingQuestion, `**YES. STOP AND TELL THE MAINTAINER before relying on R2.** ${figures}`);
      throw new Error("Cache hits are billed as R2 reads. Tell the maintainer before relying on R2.");
    }
    report(billingQuestion, `NO. ${figures}`);
  },

  async domain() {
    const service = need("E2E_SERVICE_URL");
    const site = await newSite(domain());
    for (const headers of [{}, origin]) {
      const seen = await hit(site.url, headers);
      for (const [name, value] of [
        ["cache-control", "public, max-age=30, s-maxage=3600"],
        ["access-control-allow-origin", "*"],
        ["x-robots-tag", "noindex"],
      ] as const) {
        assert(seen.headers.get(name) === value, `${name} is ${seen.headers.get(name)}, not ${value}.`);
      }
    }
    report(
      "Are repeat reads cache hits (domain), with and without Origin?",
      "YES, with the documented headers.",
    );
    await changeAppears(site, "domain");

    /** Caches both copies, changes the Site and says whether the Origin copy followed. */
    const originCopyFollows = async () => {
      const fresh = await newSite(domain());
      await read(fresh.url);
      await read(fresh.url, origin);
      await read(fresh.url);
      await read(fresh.url, origin);
      await addBadge(service, fresh, "two");
      assert((await appears(fresh.url, "two")) !== undefined, "Even the copy without Origin stayed old.");
      return (await appears(fresh.url, "two", origin)) !== undefined;
    };

    const question = "In domain mode, does a purge reach copies requested with an Origin header?";
    report(
      `${question} (no rule)`,
      (await originCopyFollows())
        ? "YES. The rule in docs/domain-mode.md may not be needed."
        : "NO. The Origin copy stayed old, so a rule is needed.",
    );

    const ruleQuestion = "Is the rule removing Origin allowed, and does it work?";
    let refusal: string | undefined;
    try {
      await addRemoveOriginRule();
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 400)) {
        throw error;
      }
      refusal = error.message;
    }
    if (refusal === undefined) {
      await settle();
      if (await originCopyFollows()) {
        report(ruleQuestion, "YES: allowed, and with it the purge reaches Origin requests.");
        return;
      }
      await removeRules(phases.request);
    }
    await addBypassRule();
    await settle();
    const works = await originCopyFollows();
    report(
      ruleQuestion,
      `${refusal === undefined ? "Allowed, but it does NOT work." : `NOT ALLOWED: ${refusal}`} The fallback in docs/domain-mode.md (bypass cache for Origin) ${works ? "works" : "does NOT work either"}. Tell the maintainer: the docs should lead with what works.`,
    );
    assert(works, "Neither rule keeps Origin requests up to date.");
  },
};

const name = process.argv[2] ?? "";
const check = checks[name];
if (!check) {
  throw new Error(`Unknown check. One of: ${Object.keys(checks).join(", ")}`);
}
try {
  await check();
} catch (error) {
  report(`Check "${name}"`, `FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
