import { setTimeout } from "node:timers/promises";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { domainVars, purgeFailure as failure, interceptPurges, purgeApi } from "./cdn.ts";
import { createService, snippet } from "./service.ts";

const { server, start, createSite, send } = createService(domainVars, "test/wrangler.domain.jsonc");
const { network, purged } = interceptPurges();

let origin = "";

beforeAll(async () => {
  network.listen({ onUnhandledFrame: "error" });
  origin = (await start()).origin;
});
afterEach(() => network.resetHandlers());
afterAll(async () => {
  await server.close();
  network.close();
});

const add = async (site: { id: string; writeKey: string }, name: string) => {
  const response = await send(site.writeKey, "POST", `/sites/${site.id}/badges`, { snippets: snippet(name) });
  return (await response.json()) as { published: boolean; badges: ReadonlyArray<unknown> };
};

/** What the CDN serves from the bucket. */
const stored = async (id: string) => {
  const env = await server.getWorker<{ FRAGMENTS: R2Bucket }>().getEnv();
  return env.FRAGMENTS.get(`f/${id}`);
};

const workerFragment = async (id: string) => (await server.fetch(`/f/${id}`)).text();

describe("with a domain", () => {
  it("stores a new Site's Fragment for the CDN", async () => {
    const site = await createSite();
    expect(await (await stored(site.id))?.text()).toBe(await workerFragment(site.id));
    const read = await send(site.writeKey, "GET", `/sites/${site.id}`);
    expect(await read.json()).toMatchObject({ published: true });
  });

  it("stores the Fragment for the CDN and purges its one address", async () => {
    const site = await createSite();
    expect(await add(site, "one")).toMatchObject({ published: true });
    const object = await stored(site.id);
    expect(object?.httpMetadata).toMatchObject({
      contentType: "text/html; charset=utf-8",
      cacheControl: "public, max-age=30, s-maxage=3600",
    });
    expect(await object?.text()).toBe(await workerFragment(site.id));
    expect(purged.at(-1)).toEqual({
      authorization: "Bearer token",
      body: { files: [`https://badges.example.com/f/${site.id}`] },
    });
  });

  // What a writer overtaken by another finds, however late its own write arrives.
  it("never replaces a later version's Fragment with its own", async () => {
    const site = await createSite();
    const env = await server.getWorker<{ FRAGMENTS: R2Bucket }>().getEnv();
    const first = await stored(site.id);
    await env.FRAGMENTS.put(`f/${site.id}`, "a later version", {
      customMetadata: { ...first?.customMetadata, revision: "1000" },
    });
    expect(await add(site, "one")).toMatchObject({ published: true });
    expect(await (await stored(site.id))?.text()).toBe("a later version");
  });

  it("retries a purge that fails", async () => {
    const site = await createSite();
    network.use(http.post(purgeApi, failure, { once: true }));
    expect(await add(site, "one")).toMatchObject({ published: true });
  });

  it("keeps a change it can't publish, says so, and publishes it when asked again", async () => {
    const site = await createSite();
    network.use(http.post(purgeApi, failure));
    expect(await add(site, "one")).toMatchObject({ published: false, badges: [expect.anything()] });
    const read = await send(site.writeKey, "GET", `/sites/${site.id}`);
    expect(await read.json()).toMatchObject({ published: false, badges: [expect.anything()] });

    network.resetHandlers();
    const again = await send(site.writeKey, "POST", `/sites/${site.id}/publish`);
    expect(await again.json()).toMatchObject({ published: true, badges: [expect.anything()] });
    const after = await send(site.writeKey, "GET", `/sites/${site.id}`);
    expect(await after.json()).toMatchObject({ published: true });
  });

  it("says so when publishing again fails too", async () => {
    const site = await createSite();
    network.use(http.post(purgeApi, failure));
    const stillDown = await send(site.writeKey, "POST", `/sites/${site.id}/publish`);
    expect(await stillDown.json()).toMatchObject({ published: false });
  });

  it("leaves the latest version live after simultaneous writes", async () => {
    const site = await createSite();
    // Slow purges, so that writes overlap with each other's publishing.
    network.use(
      http.post(purgeApi, async () => {
        await setTimeout(Math.random() * 200);
        return HttpResponse.json({ success: true });
      }),
    );
    await Promise.all(["a", "b", "c", "d", "e"].map((name) => add(site, name)));
    const live = await (await stored(site.id))?.text();
    expect(live).toBe(await workerFragment(site.id));
    expect(live?.match(/<li /g)).toHaveLength(5);
    const read = await send(site.writeKey, "GET", `/sites/${site.id}`);
    expect(await read.json()).toMatchObject({ published: true });
  });
});

describe("undo with a domain", () => {
  it("publishes the restored version", async () => {
    const site = await createSite();
    await add(site, "one");
    await add(site, "two");
    const response = await send(site.writeKey, "POST", `/sites/${site.id}/undo`);
    expect(await response.json()).toMatchObject({ published: true, badges: [expect.anything()] });
    expect(await (await stored(site.id))?.text()).toBe(await workerFragment(site.id));
  });
});

describe("the web page with a domain", () => {
  it("says a change is saved but not live, and publishes it again", async () => {
    const site = await createSite();
    const headers = { origin, "hx-request": "true", cookie: `__Host-badgebase=${site.id}.${site.writeKey}` };
    const post = async (path: string, fields: Record<string, string> = {}) => {
      const body = new URLSearchParams({ site: site.id, ...fields });
      return (await fetch(`${origin}${path}`, { method: "POST", headers, body })).text();
    };
    network.use(http.post(purgeApi, failure));
    const added = await post("/web/add", { snippets: snippet("one") });
    expect(added).toContain("Saved, but not live yet.");
    expect(added).toContain("Publish again");
    expect(added).toContain(
      `src=&quot;${origin}/script.js&quot; data-service=&quot;https://badges.example.com&quot;`,
    );

    network.resetHandlers();
    const published = await post("/web/publish");
    expect(published).toContain("Published.");
    expect(published).not.toContain("Saved, but not live yet.");
  });
});

describe("the guide with a domain", () => {
  it("points the Includes at the domain, so that reads use no Worker", async () => {
    const guide = await (await server.fetch("/llms.txt")).text();
    expect(guide).toMatch(/script\.js" data-service="https:\/\/badges\.example\.com" defer/);
    expect(guide).toContain('"SERVICE_URL": "https://badges.example.com"');
  });
});
