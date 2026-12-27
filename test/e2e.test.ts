/**
 * The second seam: an Owner's journey from the web page to the test site's homepage, by keyboard only.
 *
 * It runs against the local runtime, or against deployed addresses if E2E_SERVICE_URL is set, along with
 * E2E_SITE_URL, E2E_SITE_ID and E2E_WRITE_KEY (the test site must be deployed with that site ID).
 * E2E_STOP_COMMAND stops the deployed service and redeploys the test site with RESTARTED=$E2E_RUN.
 */
import { execSync } from "node:child_process";
import { type Browser, chromium, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestHarness } from "wrangler";
import { report } from "../live/report.ts";
import { createService } from "./service.ts";

const {
  E2E_SERVICE_URL: deployed,
  E2E_SITE_URL: deployedSite,
  E2E_SITE_ID: deployedId = "",
  E2E_WRITE_KEY: deployedKey = "",
  E2E_STOP_COMMAND: stopCommand,
  E2E_RUN: run = "local",
} = process.env;

const root = new URL("..", import.meta.url).pathname;
const service = deployed ? undefined : createService();
const site = deployed ? undefined : createTestHarness();

/** A change is promised in about 30 seconds: the Include keeps a Fragment that long. */
const patience = { timeout: 45_000, interval: 1000 };
const slow = 90_000;

let serviceUrl: string;
let siteUrl: string;
let id = deployedId;
let writeKey = deployedKey;
let browser: Browser;
let owner: Page;

const startSite = async (vars: Record<string, string> = {}) => {
  await site?.update({
    root,
    workers: [
      { configPath: "test-site/wrangler.jsonc", vars: { SERVICE_URL: serviceUrl, SITE_ID: id, ...vars } },
    ],
  });
  siteUrl = (await site?.listen())?.url.origin ?? siteUrl;
};

const visit = async (path = "/", headers: Record<string, string> = {}) => {
  const response = await fetch(new URL(path, siteUrl), { headers });
  return { status: response.status, headers: response.headers, html: await response.text() };
};

/** The homepage's raw HTML, once it passes `check`. */
const homepage = (check: (html: string) => void, headers: Record<string, string> = {}) =>
  vi.waitFor(async () => {
    const seen = await visit("/", headers);
    check(seen.html);
    return seen;
  }, patience);

// Badge names are new on each run, since a deployed Site may have been used before.
const first = `first-${run}`;
const second = `second-${run}`;
const address = (name: string) => `https://${name}.example/badge.svg`;
const served = (name: string) =>
  `<a href="https://${name}.example/p"><img src="${address(name)}" alt="${name}"></a>`;

/** Presses Tab until `target` has focus, as someone without a mouse would. */
const tabTo = async (target: Locator) => {
  // Nothing can be focused while a change is being saved.
  await owner.locator(".htmx-request").waitFor({ state: "detached" });
  await target.waitFor();
  for (let presses = 0; presses < 100; presses += 1) {
    if (await target.evaluate((element) => element === element.ownerDocument.activeElement)) {
      return;
    }
    await owner.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
};

const activate = async (target: Locator, key = "Enter") => {
  await tabTo(target);
  await owner.keyboard.press(key);
};

const button = (name: string) => owner.getByRole("button", { name, exact: true });

const addByKeyboard = async (name: string) => {
  await tabTo(owner.locator("#snippets"));
  await owner.keyboard.insertText(served(name));
  await activate(button("Add Badges"));
  await owner.getByRole("button", { name: `Remove ${name}` }).waitFor();
};

beforeAll(async () => {
  serviceUrl = deployed ?? (await service?.start())?.origin ?? "";
  siteUrl = deployedSite ?? "";
  browser = await chromium.launch();
  owner = await browser.newPage();
  // The Badge images are on made-up hosts.
  await owner.route(/\.example\//, (route) => route.abort());
  await owner.goto(serviceUrl);
  if (deployed) {
    await tabTo(owner.locator("#open-id"));
    await owner.keyboard.insertText(id);
    await tabTo(owner.locator("#open-key"));
    await owner.keyboard.insertText(writeKey);
    await activate(button("Open Site"));
  } else {
    await activate(button("Create a Site"));
    id = await owner.locator("#site-id").inputValue();
    writeKey = await owner.locator("#write-key").inputValue();
    await activate(button("I've saved it"));
    await startSite();
  }
  await owner.locator("#snippets").waitFor();
}, slow);

afterAll(async () => {
  await browser?.close();
  await site?.close();
  await service?.server.close();
});

// Each journey happens in a hook, where waiting for the website belongs; the tests look at what it saw.
describe("adding a Badge through the web page, by keyboard", () => {
  let html: string;
  beforeAll(async () => {
    await addByKeyboard(first);
    ({ html } = await homepage((seen) => expect(seen).toContain(address(first))));
  }, slow);

  it("puts it in the homepage's raw HTML, in place of the fallback", () => {
    expect(html).toContain(`<a href="https://${first}.example/p"><img src="${address(first)}"`);
    expect(html).not.toContain("Fallback Badges");
  });
});

describe("a returning visitor, who kept the page from before the Include", () => {
  let etag: string | null;
  let revalidated: number;
  let seen: { status: number; headers: Headers; html: string };
  beforeAll(async () => {
    // `/plain` is the homepage without the Include, so it has the ETag an earlier visit left behind.
    // Cloudflare's network drops the ETag from HTML on workers.dev, so there a made-up one stands in for it.
    etag = (await visit("/plain")).headers.get("etag");
    const kept = etag ?? '"from-an-earlier-visit"';
    revalidated = (await visit("/plain", { "if-none-match": kept })).status;
    await addByKeyboard(second);
    seen = await homepage((html) => expect(html).toContain(address(second)), { "if-none-match": kept });
  }, slow);

  it("gets the whole page with the new Badge", () => {
    // Locally the ETag must be there and must work, or this would prove nothing.
    expect(revalidated).toBe(etag || !deployed ? 304 : 200);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("etag")).toBeNull();
  });
});

describe("the undo and redo buttons", () => {
  let undone: string;
  let redone: string;
  beforeAll(async () => {
    await activate(button("Undo"));
    ({ html: undone } = await homepage((html) => expect(html).not.toContain(address(second))));
    await activate(button("Redo"));
    ({ html: redone } = await homepage((html) => expect(html).toContain(address(second))));
  }, slow * 2);

  it("take the last Badge off the homepage and put it back", () => {
    expect(undone).toContain(address(first));
    expect(redone).toContain(address(first));
  });
});

describe("while a change is being saved", () => {
  const usePreset = () => button("Use this Preset");
  let during: boolean;
  beforeAll(async () => {
    const saving = Promise.withResolvers<void>();
    await owner.route("**/web/undo", async (route) => {
      await saving.promise;
      await route.continue();
    });
    await activate(button("Undo"));
    await owner.locator(".htmx-request").waitFor({ state: "attached" });
    during = await usePreset().isEnabled();
    saving.resolve();
    await activate(button("Redo"));
    await owner.unroute("**/web/undo");
  }, slow);

  it("nothing else can be pressed, so no action is lost", async () => {
    expect(during).toBe(false);
    await owner.locator(".htmx-request").waitFor({ state: "detached" });
    expect(await usePreset().isEnabled()).toBe(true);
  });
});

describe("reordering and removing", () => {
  let moved: string;
  let removed: string;
  beforeAll(async () => {
    await activate(button(`Move ${second} up`));
    ({ html: moved } = await homepage((html) =>
      expect(html.indexOf(address(second))).toBeLessThan(html.indexOf(address(first))),
    ));
    await activate(button(`Remove ${second}`));
    ({ html: removed } = await homepage((html) => expect(html).not.toContain(address(second))));
    await activate(button("Undo"));
    await homepage((html) => expect(html).toContain(address(second)));
  }, slow * 3);

  it("reach the homepage", () => {
    expect(moved).toContain(address(second));
    expect(removed).toContain(address(first));
  });
});

describe("a Preset change", () => {
  let html: string;
  beforeAll(async () => {
    // The radios are one tab stop, on the checked one; arrows move between them.
    await tabTo(owner.locator('input[name="preset"]:checked'));
    await owner.keyboard.press("ArrowDown");
    await owner.keyboard.press("ArrowDown");
    await owner.locator("#preset-grid:checked").waitFor();
    await activate(button("Use this Preset"));
    ({ html } = await homepage((seen) => expect(seen).toContain("grid-template-columns")));
  }, slow);

  it("restyles the homepage", () => {
    expect(html).toContain(address(first));
  });
});

describe("the Server Include", () => {
  let html: string;
  beforeAll(async () => {
    ({ html } = await vi.waitFor(async () => {
      const seen = await visit("/server");
      expect(seen.html).toContain(address(first));
      return seen;
    }, patience));
  }, slow);

  it("puts the Badge in a server-rendered page's raw HTML", () => {
    expect(html).not.toContain("Fallback Badges");
  });
});

describe("the Script Include", () => {
  let raw: string;
  let tab: Page;
  beforeAll(async () => {
    raw = (await visit("/script")).html;
    tab = await browser.newPage();
    await tab.route(/\.example\//, (route) => route.abort());
    await tab.goto(new URL("/script", siteUrl).href);
  }, slow);

  it("adds the Badge in a browser, though the raw HTML does not have it", async () => {
    expect(raw).not.toContain(address(first));
    await tab.locator(`[data-badgebase] img[alt="${first}"]`).waitFor({ state: "attached" });
  });
});

// Last: a stopped service does not come back. A deployed service needs a command to stop it.
describe.skipIf(deployed !== undefined && stopCommand === undefined)("when Badgebase has stopped", () => {
  let seen: { status: number; html: string };
  beforeAll(async () => {
    await homepage((html) => expect(html).toContain(address(second)));
    if (stopCommand === undefined) {
      await service?.server.close();
      await startSite({ RESTARTED: run });
    } else {
      execSync(stopCommand, { stdio: "inherit" });
    }
    // The restarted website is a new process, so the Badges can't come from its memory.
    seen = await vi.waitFor(async () => {
      const latest = await visit();
      expect(latest.headers.get("x-test-site-restarted")).toBe(run);
      return latest;
    }, patience);
  }, slow * 3);

  it("shows the last known Badges, even after the website restarts", () => {
    expect(seen.status).toBe(200);
    expect(seen.html).toContain(address(second));
    if (deployed) {
      report(
        "Does the Edge Include's Durable Object deploy and work, and does the last known Badge survive the service being stopped?",
        "YES. It deployed as a SQLite-backed class (the kind the free plan allows; the account's plan itself is not checked), and after the service was deleted and the test site redeployed the homepage still showed the Badges.",
      );
    }
  });
});
