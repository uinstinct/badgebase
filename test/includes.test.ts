import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestHarness } from "wrangler";
import { fragment } from "../includes/badgebase.js";
import { createService } from "./service.ts";

// What the Includes do when Badgebase fails in ways a deployed service can't be made to. See e2e.test.ts.
const root = new URL("..", import.meta.url).pathname;
const site = createTestHarness();
let id: string;
let siteUrl: string;

const startSite = async (vars: Record<string, string> = {}) => {
  await site.update({
    root,
    workers: [
      {
        configPath: "test-site/wrangler.jsonc",
        vars: { SITE_ID: id, ...vars },
      },
    ],
  });
  siteUrl = (await site.listen()).url.origin;
};

const page = async (path: string) => {
  const response = await fetch(new URL(path, siteUrl));
  return { status: response.status, html: await response.text() };
};

beforeAll(async () => {
  const service = createService();
  await service.start();
  ({ id } = await service.createSite());
  await service.server.close();
});
afterAll(() => site.close());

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

describe("when the last known Fragment can't be saved", () => {
  const badgebase = createServer((_, response) => response.end("<ul></ul>"));
  afterAll(() => {
    vi.useRealTimers();
    badgebase.close();
  });

  it("is saved at a later refresh", async () => {
    const url = await listenLocally(badgebase);
    const saved: Array<string> = [];
    let full = true;
    const store = {
      get: async () => saved.at(-1),
      put: async (_: string, html: string) => {
        if (full) {
          throw new Error("Storage is full");
        }
        saved.push(html);
      },
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    expect(await fragment(url, id, store)).toBe("<ul></ul>");
    full = false;
    vi.advanceTimersByTime(31_000);
    await fragment(url, id, store);
    expect(saved).toEqual(["<ul></ul>"]);
  });
});
