import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();
let origin = "";

beforeAll(async () => {
  origin = (await start()).origin;
});
afterAll(() => server.close());

let visitors = 0;

/** A browser on the page: keeps the cookie and posts forms as htmx does. Each has its own IP address. */
const browser = () => {
  visitors += 1;
  const ipAddress = `10.1.0.${visitors}`;
  let cookie = "";
  const request = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${origin}${path}`, {
      ...init,
      headers: { cookie, "hx-request": "true", "cf-connecting-ip": ipAddress, ...init.headers },
    });
    const set = response.headers.get("set-cookie");
    if (set) {
      cookie = set.split(";")[0] ?? "";
    }
    return { status: response.status, headers: response.headers, html: await response.text() };
  };
  const post = (path: string, fields: Record<string, string> = {}, from = origin) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      body.set(name, value);
    }
    return request(path, { method: "POST", body, headers: { origin: from } });
  };
  return { get: (path: string) => request(path), post, cookie: () => cookie };
};

const snippet = (name: string) =>
  `<a href="https://${name}.example/"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

const fieldValue = (html: string, id: string) =>
  new RegExp(`id="${id}"[^>]* value="([^"]*)"`).exec(html)?.[1] ?? "";

/** A browser signed in to a new Site, with a Badge per name. */
const signedIn = async (...names: ReadonlyArray<string>) => {
  const page = browser();
  const created = await page.post("/web/create");
  const id = fieldValue(created.html, "site-id");
  const writeKey = fieldValue(created.html, "write-key");
  if (names.length > 0) {
    await page.post("/web/add", { site: id, snippets: names.map(snippet).join("\n") });
  }
  const state = async () =>
    (await (await send(writeKey, "GET", `/sites/${id}`)).json()) as {
      badges: ReadonlyArray<{ id: string; image: { alt: string } }>;
      preset: string;
    };
  const badgeId = async (name: string) =>
    (await state()).badges.find((badge) => badge.image.alt === name)?.id ?? "";
  const order = async () => (await state()).badges.map((badge) => badge.image.alt);
  const act = (path: string, fields: Record<string, string> = {}) => page.post(path, { site: id, ...fields });
  return { page, id, writeKey, act, state, badgeId, order };
};

/** The opening tag with this id. */
const tag = (html: string, id: string) => new RegExp(`<[a-z]+ [^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
const focused = (html: string) => /<[a-z0-9]+ [^>]*id="([^"]+)"[^>]* autofocus/.exec(html)?.[1];

describe("the page", () => {
  it("offers to create or open a Site, uncached, with htmx from our own origin", async () => {
    const response = await fetch(`${origin}/`);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-security-policy")).toContain("script-src 'self';");
    expect(html).toContain("Create a Site");
    expect(html).toContain('<script src="/htmx.min.js" defer></script>');
    const script = await fetch(`${origin}/htmx.min.js`);
    expect(script.status).toBe(200);
  });

  it("answers a form posted without htmx with a whole page", async () => {
    const response = await fetch(`${origin}/web/create`, { method: "POST", headers: { origin } });
    expect(await response.text()).toMatch(/^<!doctype html>/);
  });
});

describe("the Include files", () => {
  it.each([
    ["/badgebase.js", "export const fragment"],
    ["/script.js", "document.currentScript"],
  ])("are served by the service itself: %s", async (path, part) => {
    const response = await fetch(`${origin}${path}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("javascript");
    expect(await response.text()).toContain(part);
  });

  it("are what the guide tells agents to use", async () => {
    const guide = await (await fetch(`${origin}/llms.txt`)).text();
    expect(guide).toContain(`${origin}/badgebase.js`);
    expect(guide).toContain(`<script src="${origin}/script.js" defer></script>`);
    expect(guide).not.toContain("github");
  });
});

describe("creating a Site", () => {
  it("shows the Write Key once, with a warning, and keeps it in a cookie", async () => {
    const page = browser();
    const created = await page.post("/web/create");
    const writeKey = fieldValue(created.html, "write-key");
    expect((await send(writeKey, "GET", `/sites/${fieldValue(created.html, "site-id")}`)).status).toBe(200);
    expect(created.html).toContain("can't be recovered");
    expect(created.headers.get("set-cookie")).toMatch(/; HttpOnly; Secure; SameSite=Lax/);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const reloaded = await page.get("/");
    expect(reloaded.html).toContain(fieldValue(created.html, "site-id"));
    expect(reloaded.html).not.toContain(writeKey);
  });

  it("gives copy-ready instructions for each Include", async () => {
    const { page, id } = await signedIn();
    const { html } = await page.get("/");
    expect(html).toContain(`&lt;div data-badgebase=&quot;${id}&quot;&gt;&lt;/div&gt;`);
    expect(html).toContain(`fragment(&quot;${origin}&quot;, &quot;${id}&quot;)`);
    // What the Server Include can't get must leave the Owner's fallback Badges, not an empty Placeholder.
    expect(html).toContain("?? &quot;your fallback Badges&quot;;");
    expect(html).toContain(`&lt;script src=&quot;${origin}/script.js&quot; defer&gt;&lt;/script&gt;`);
    expect(html).not.toContain("data-service");
    expect(html).toContain('href="/badgebase.js" download');
    expect(html).not.toContain("github");
    expect(html).toContain("run_worker_first");
    expect(html).toContain("429");
    expect(html).toContain("may not see");
  });
});

describe("limits", () => {
  it("are explained on the page", async () => {
    const page = browser();
    let last = "";
    for (let count = 0; count < 11; count += 1) {
      last = (await page.post("/web/create")).html;
    }
    expect(last).toContain("Too many new Sites from this IP address. Wait a minute, then try again.");
  });
});

describe("opening and leaving a Site", () => {
  it("opens one with its ID and Write Key", async () => {
    const { id, writeKey } = await createSite();
    const page = browser();
    const opened = await page.post("/web/open", { siteId: ` ${id} `, writeKey });
    expect(opened.html).toContain("Sign out");
    expect((await page.get("/")).html).toContain(id);
  });

  it("says in plain words when the Write Key or site ID is wrong", async () => {
    const { id, writeKey } = await createSite();
    const page = browser();
    const wrongKey = await page.post("/web/open", { siteId: id, writeKey: "nope" });
    expect(wrongKey.html).toContain("That Write Key doesn&#39;t match this site ID.");
    const noSite = await page.post("/web/open", { siteId: "nope", writeKey });
    expect(noSite.html).toContain("No Site has that ID.");
    expect(page.cookie()).toBe("");
  });

  it("signs out", async () => {
    const { page, act, id } = await signedIn();
    const out = await act("/web/signout");
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await page.get("/")).html).not.toContain(id);
  });

  it("rejects forms posted from other origins", async () => {
    const { page, id, order } = await signedIn();
    for (const from of ["https://evil.example", "null"]) {
      const response = await page.post("/web/add", { site: id, snippets: snippet("one") }, from);
      expect(response.status).toBe(403);
    }
    expect((await page.post("/web/create", {}, "https://evil.example")).status).toBe(403);
    expect(await order()).toEqual([]);
  });

  it("changes nothing from a tab left on another Site", async () => {
    const { page, id, order } = await signedIn();
    const stale = await page.post("/web/add", { site: "another", snippets: snippet("one") });
    expect(stale.html).toContain("another tab");
    expect(stale.html).toContain(id);
    expect(await order()).toEqual([]);
  });
});

describe("Badges on the page", () => {
  it("adds what it can and says why the rest was rejected", async () => {
    const { act, order } = await signedIn();
    const { html } = await act("/web/add", {
      snippets: `${snippet("one")}<a href="http://two.example/"><img src="https://two.example/b.svg"></a>`,
    });
    expect(await order()).toEqual(["one"]);
    expect(html).toContain("Added 1 Badge.");
    expect(html).toContain("The link address must be a full https:// address.");
    expect(html).toContain("&lt;a href=&quot;http://two.example/&quot;&gt;");
    expect(focused(html)).toBe("rejected");
  });

  it("keeps the paste for fixing when nothing in it could be added", async () => {
    const { act } = await signedIn();
    const { html } = await act("/web/add", { snippets: "<script>alert(1)</script>" });
    expect(html).toMatch(/<textarea[^>]*>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/textarea>/);
    expect(html).not.toContain("<script>alert");
  });

  it("shows the preview with the real Fragment markup", async () => {
    const { page, id } = await signedIn("one");
    const fragment = await (await server.fetch(`/f/${id}`)).text();
    expect((await page.get("/")).html).toContain(fragment);
  });

  it("previews another Preset without saving it, then saves it", async () => {
    const { page, id, act, state } = await signedIn("one");
    const preview = await page.get("/web/preview?preset=grid");
    expect(preview.html).toContain("grid-template-columns");
    expect((await state()).preset).toBe("muted");
    const saved = await act("/web/preset", { preset: "grid" });
    expect((await state()).preset).toBe("grid");
    expect(saved.html).toContain(await (await server.fetch(`/f/${id}`)).text());
    expect(focused(saved.html)).toBe("preset-grid");
  });

  it("reorders, keeping focus on the Badge that moved", async () => {
    const { act, badgeId, order } = await signedIn("one", "two", "three");
    const two = await badgeId("two");
    const up = await act(`/web/badges/${two}/move`, { direction: "up" });
    expect(await order()).toEqual(["two", "one", "three"]);
    expect(tag(up.html, `up-${two}`)).toContain("disabled");
    expect(focused(up.html)).toBe(`down-${two}`);
    const down = await act(`/web/badges/${two}/move`, { direction: "down" });
    expect(await order()).toEqual(["one", "two", "three"]);
    expect(focused(down.html)).toBe(`down-${two}`);
  });

  it("removes, moving focus to a neighbour and then to the paste box", async () => {
    const { act, badgeId, order } = await signedIn("one", "two");
    const [one, two] = [await badgeId("one"), await badgeId("two")];
    const first = await act(`/web/badges/${one}/remove`);
    expect(await order()).toEqual(["two"]);
    expect(focused(first.html)).toBe(`remove-${two}`);
    const again = await act(`/web/badges/${one}/remove`);
    expect(again.html).toContain("That Badge is no longer there.");
    const last = await act(`/web/badges/${two}/remove`);
    expect(focused(last.html)).toBe("snippets");
  });

  it("undoes and redoes, with each button disabled when it can do nothing", async () => {
    const { page, act, order } = await signedIn();
    const fresh = (await page.get("/")).html;
    expect(tag(fresh, "undo")).toContain("disabled");
    expect(tag(fresh, "redo")).toContain("disabled");
    await act("/web/add", { snippets: snippet("one") });
    const undone = await act("/web/undo");
    expect(await order()).toEqual([]);
    expect(tag(undone.html, "undo")).toContain("disabled");
    expect(tag(undone.html, "redo")).not.toContain("disabled");
    expect(focused(undone.html)).toBe("redo");
    const redone = await act("/web/redo");
    expect(await order()).toEqual(["one"]);
    expect(focused(redone.html)).toBe("undo");
    expect((await act("/web/redo")).html).toContain("Nothing to redo.");
  });
});
