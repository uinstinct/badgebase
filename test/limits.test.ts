import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

beforeAll(start);
afterAll(() => server.close());

/**
 * Makes this many calls at once and returns a refused one. Over twice the limit must break it in some minute.
 * Bodies are read straight away, because Node can discard an unread one while the others are still arriving.
 */
const refusedOf = async (times: number, call: () => ReturnType<typeof server.fetch>) => {
  const answers = await Promise.all(
    Array.from({ length: times }, async () => {
      const response = await call();
      return { status: response.status, headers: response.headers, body: await response.text() };
    }),
  );
  const refused = answers.find(({ status }) => status === 429);
  if (!refused) {
    throw new Error(`${times} calls and none refused`);
  }
  return { headers: refused.headers, body: JSON.parse(refused.body) as unknown };
};

const createFrom = (address: string) =>
  server.fetch("/sites", { method: "POST", headers: { "cf-connecting-ip": address } });

describe("Site creation", () => {
  it("is limited by IP address", async () => {
    const refused = await refusedOf(21, () => createFrom("192.0.2.1"));
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(refused.body).toEqual({
      _tag: "TooManyRequests",
      message: expect.stringContaining("Wait a minute"),
    });
    expect((await createFrom("192.0.2.2")).status).toBe(201);
  });
});

describe("writes", () => {
  it("are limited by Site, leaving reads and other Sites alone", async () => {
    const busy = await createSite();
    const other = await createSite();
    const publish = (site: typeof busy) => send(site.writeKey, "POST", `/sites/${site.id}/publish`);
    // Removing a Badge that isn't there is a write that saves nothing, so it is quick.
    const refused = await refusedOf(121, () =>
      send(busy.writeKey, "DELETE", `/sites/${busy.id}/badges/nope`),
    );
    expect(refused.body).toMatchObject({ message: expect.stringContaining("Wait a minute") });

    const writes = [
      ["POST", "badges", { snippets: '<a href="https://a.example/"><img src="https://a.example/b"></a>' }],
      ["DELETE", "badges/nope"],
      ["PUT", "badges/order", { ids: [] }],
      ["PUT", "preset", { preset: "grid" }],
      ["POST", "undo"],
      ["POST", "redo"],
    ] as const;
    for (const [method, path, body] of writes) {
      const response = await send(busy.writeKey, method, `/sites/${busy.id}/${path}`, body);
      expect([path, response.status]).toEqual([path, 429]);
    }
    const read = await send(busy.writeKey, "GET", `/sites/${busy.id}`);
    expect(await read.json()).toMatchObject({ badges: [], preset: "muted" });
    expect((await server.fetch(`/f/${busy.id}`)).status).toBe(200);
    expect((await publish(other)).status).toBe(200);
  });

  it("without the Write Key don't count against the Owner", async () => {
    const { id, writeKey } = await createSite();
    const attempts = Array.from({ length: 121 }, () => send("wrong", "POST", `/sites/${id}/publish`));
    expect(new Set((await Promise.all(attempts)).map(({ status }) => status))).toEqual(new Set([401]));
    expect((await send(writeKey, "POST", `/sites/${id}/publish`)).status).toBe(200);
  });
});
