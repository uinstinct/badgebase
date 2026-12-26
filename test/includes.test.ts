import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type Browser, chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestHarness } from "wrangler";
import { createService } from "./service.ts";

const root = new URL("..", import.meta.url).pathname;
const service = createService();
const site = createTestHarness();
let serviceUrl: string;
let siteUrl: string;
let id: string;
let writeKey: string;

const startSite = async (vars: Record<string, string> = {}) => {
  await site.update({
    root,
    workers: [
      {
        configPath: "test-site/wrangler.jsonc",
        vars: { SERVICE_URL: serviceUrl, SITE_ID: id, ...vars },
      },
    ],
  });
  siteUrl = (await site.listen()).url.origin;
};

const addBadge = (name: string) =>
  service.send(writeKey, "POST", `/sites/${id}/badges`, {
    snippets: `<a href="https://${name}.example/p"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`,
  });

const page = async (path = "/", headers: Record<string, string> = {}) => {
  const response = await fetch(new URL(path, siteUrl), { headers });
  return { status: response.status, etag: response.headers.get("etag"), html: await response.text() };
};

beforeAll(async () => {
  serviceUrl = (await service.start()).origin;
  ({ id, writeKey } = await service.createSite());
  await addBadge("first");
  await startSite();
});
afterAll(async () => {
  await site.close();
  await service.server.close();
});

describe("the Edge Include", () => {
  it("puts the Badge in the homepage's raw HTML, in place of the fallback", async () => {
    const { html } = await page();
    expect(html).toContain('<a href="https://first.example/p"><img src="https://first.example/badge.svg"');
    expect(html).not.toContain("Fallback Badges");
  });
});

describe("a returning visitor", () => {
  let cached: string;
  let seen: { status: number; etag: string | null; html: string };

  // The visitor holds the page as it was before the include, ETag and all, and a new Badge is then added.
  beforeAll(async () => {
    const plain = createTestHarness({ root, workers: [{ configPath: "test/plain-website.wrangler.jsonc" }] });
    const { url } = await plain.listen();
    cached = (await fetch(url)).headers.get("etag") ?? "";
    await plain.close();
    await page();
    await addBadge("second");
    // The include keeps a Fragment for 30 seconds.
    seen = await vi.waitFor(
      async () => {
        const latest = await page("/", { "if-none-match": cached });
        expect(latest.html).not.toBe("");
        expect(latest.html).toContain("https://second.example/badge.svg");
        return latest;
      },
      { timeout: 40_000, interval: 1000 },
    );
  }, 45_000);

  it("gets the whole page with the new Badge within about 30 seconds", () => {
    expect(cached).not.toBe("");
    expect(seen.status).toBe(200);
    expect(seen.etag).toBeNull();
  });
});

describe("the Server Include", () => {
  it("puts the Badge in a server-rendered page's raw HTML", async () => {
    const { html } = await page("/server");
    expect(html).toContain("https://first.example/badge.svg");
  });
});

describe("the Script Include", () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(() => browser.close());

  it("adds the Badge in a browser, though the raw HTML does not have it", async () => {
    expect((await page("/script")).html).not.toContain("first.example");
    const tab = await browser.newPage();
    // The Badge images are on made-up hosts.
    await tab.route(/\.example\//, (route) => route.abort());
    await tab.goto(new URL("/script", siteUrl).href);
    await tab.locator('[data-badgebase] img[alt="first"]').waitFor({ state: "attached" });
  });
});

const listenLocally = async (server: Server) => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const expectFallback = async () => {
  for (const path of ["/", "/server"]) {
    const { status, html } = await page(path);
    expect(status).toBe(200);
    expect(html).toContain("Fallback Badges");
  }
};

describe("when Badgebase has never been reached", () => {
  beforeAll(async () => {
    const closed = createServer();
    const url = await listenLocally(closed);
    await new Promise((resolve) => closed.close(resolve));
    await startSite({ SERVICE_URL: url });
  });

  it("keeps the fallback", expectFallback);
});

describe("when Badgebase is slow", () => {
  const silent = createServer(() => {});
  beforeAll(async () => {
    await startSite({ SERVICE_URL: await listenLocally(silent) });
  });
  afterAll(() => {
    silent.closeAllConnections();
    silent.close();
  });

  // The service never answers, so any response at all means the include gave up.
  it("serves the page with the fallback anyway", expectFallback);
});

// Last: a stopped service does not come back on the same address.
describe("when Badgebase has stopped", () => {
  beforeAll(async () => {
    await startSite();
    await page();
    await service.server.close();
    // A new process, so the last known Badges can't come from memory.
    await startSite({ RESTARTED: "yes" });
  });

  it("shows the last known Badges, even after the website restarts", async () => {
    expect((await page()).html).toContain("https://second.example/badge.svg");
  });
});
