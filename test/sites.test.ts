import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

beforeAll(start);
afterAll(() => server.close());

const snippet = (name: string) =>
  `<a href="https://${name}.example/p?a=1&amp;b=2" rel="noopener"><img src="https://${name}.example/badge.svg" alt="Featured on ${name}"></a>`;

/** The Fragment without its Preset's CSS. */
const markup = async (id: string) =>
  (await (await server.fetch(`/f/${id}`)).text()).replace(/^<style>.*<\/style>/s, "");

describe("a new Site", () => {
  it("is created with a site ID and a Write Key", async () => {
    const response = await server.fetch("/sites", { method: "POST" });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: expect.any(String), writeKey: expect.any(String) });
  });

  it("has no Badges, the Muted Preset and nothing to undo", async () => {
    const { id, writeKey } = await createSite();
    const response = await send(writeKey, "GET", `/sites/${id}`);
    expect(await response.json()).toEqual({
      id,
      badges: [],
      preset: "muted",
      canUndo: false,
      canRedo: false,
      published: true,
    });
  });
});

describe("adding a Snippet", () => {
  it("returns the Site's full state with what was added", async () => {
    const { id, writeKey } = await createSite();
    const response = await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("one") });
    const badge = {
      id: expect.any(String),
      link: { href: "https://one.example/p?a=1&b=2", rel: "noopener" },
      image: { src: "https://one.example/badge.svg", alt: "Featured on one" },
    };
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id,
      badges: [badge],
      preset: "muted",
      canUndo: true,
      canRedo: false,
      published: true,
      added: [badge],
      unchanged: [],
      rejected: [],
    });
  });

  it("puts the Badge in the Fragment, readable from any origin without a key", async () => {
    const { id, writeKey } = await createSite();
    await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("two") });
    const response = await server.fetch(`/f/${id}`);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await markup(id)).toBe(
      '<ul class="badgebase"><li class="badgebase-item"><a href="https://two.example/p?a=1&amp;b=2" rel="noopener"><img src="https://two.example/badge.svg" alt="Featured on two"></a></li></ul>',
    );
  });

  it("keeps every Badge when writes arrive at the same time", async () => {
    const { id, writeKey } = await createSite();
    const names = ["a", "b", "c", "d", "e"];
    await Promise.all(
      names.map((name) => send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet(name) })),
    );
    const fragment = await (await server.fetch(`/f/${id}`)).text();
    expect(names.filter((name) => fragment.includes(`https://${name}.example/badge.svg`))).toEqual(names);
  });
});

describe("errors", () => {
  it("say the Write Key is missing", async () => {
    const { id } = await createSite();
    const response = await server.fetch(`/sites/${id}`);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("Missing Write Key") });
  });

  it("say the Write Key is wrong, and leave the Site unchanged", async () => {
    const { id } = await createSite();
    const response = await send("wrong", "POST", `/sites/${id}/badges`, { snippets: snippet("no") });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("Wrong Write Key") });
    expect(await markup(id)).toBe('<ul class="badgebase"></ul>');
  });

  it("say the Site does not exist", async () => {
    for (const response of [await send("any", "GET", "/sites/nope"), await server.fetch("/f/nope")]) {
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ message: expect.stringContaining("No such Site") });
    }
  });
});

describe("many writes at once, within the limit", () => {
  it("keeps every one", async () => {
    const { id, writeKey } = await createSite();
    const responses = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet(`b${index}`) }),
      ),
    );
    expect(responses.map((response) => response.status)).toEqual(responses.map(() => 200));
    expect((await markup(id)).match(/<li /g)).toHaveLength(50);
  }, 60_000);
});
