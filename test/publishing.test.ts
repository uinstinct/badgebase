import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

beforeAll(start);
afterAll(() => server.close());

describe("a Fragment", () => {
  it("is kept for 30 seconds, tagged by Site, and kept out of search results", async () => {
    const { id } = await createSite();
    const { headers } = await server.fetch(`/f/${id}`);
    expect(headers.get("cache-control")).toBe("public, max-age=30");
    expect(headers.get("cache-tag")).toBe(`site-${id}`);
    expect(headers.get("x-robots-tag")).toBe("noindex");
    expect(headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("every other response", () => {
  it("is not cacheable", async () => {
    const { id, writeKey } = await createSite();
    const responses = [
      await server.fetch("/sites", { method: "POST" }),
      await send(writeKey, "GET", `/sites/${id}`),
      await send("wrong", "GET", `/sites/${id}`),
      await send(writeKey, "POST", `/sites/${id}/publish`),
      await server.fetch("/f/nope"),
      await server.fetch("/no-such-route"),
      await server.fetch("/openapi.json"),
    ];
    expect(responses.map((response) => response.headers.get("cache-control"))).toEqual(
      responses.map(() => "no-store"),
    );
  });
});

describe("publishing again", () => {
  it("returns the Site's state and adds nothing to its history", async () => {
    const { id, writeKey } = await createSite();
    const response = await send(writeKey, "POST", `/sites/${id}/publish`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id,
      badges: [],
      preset: "muted",
      canUndo: false,
      canRedo: false,
      published: true,
    });
  });

  it("needs the Write Key", async () => {
    const { id } = await createSite();
    expect((await send("wrong", "POST", `/sites/${id}/publish`)).status).toBe(401);
  });
});

describe("HEAD", () => {
  it("is answered as GET is, without the body", async () => {
    const { id } = await createSite();
    for (const path of ["/", "/llms.txt", `/f/${id}`]) {
      const head = await server.fetch(path, { method: "HEAD" });
      const get = await server.fetch(path);
      expect([path, head.status]).toEqual([path, 200]);
      expect(head.headers.get("content-type")).toBe(get.headers.get("content-type"));
      expect(head.headers.get("cache-control")).toBe(get.headers.get("cache-control"));
      expect(await head.text()).toBe("");
    }
  });
});
