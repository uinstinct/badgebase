import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

let origin = "";
beforeAll(async () => {
  origin = (await start()).origin;
});
afterAll(() => server.close());

describe("includes/README.md", () => {
  it("sets up the Edge and Server Includes as the service says to", async () => {
    const readme = await readFile(`${new URL("..", import.meta.url).pathname}includes/README.md`, "utf8");
    const blocks = [...readme.matchAll(/```(?:jsonc|js)\n(.*?)```/gs)].map(([, code = ""]) => code.trimEnd());
    const guide = (await (await server.fetch("/llms.txt")).text()).replace(/^ {4}/gm, "");
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      expect(guide).toContain(
        block.replaceAll("https://badgebase.<you>.workers.dev", origin).replaceAll("<site ID>", "SITE_ID"),
      );
    }
  });
});

describe("the guide", () => {
  it("is plain text that covers the whole flow, the Includes and the Write Key", async () => {
    const response = await server.fetch("/llms.txt");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const guide = await response.text();
    for (const part of [
      `POST ${origin}/sites`,
      `GET ${origin}/sites/SITE_ID`,
      `POST ${origin}/sites/SITE_ID/badges`,
      `DELETE ${origin}/sites/SITE_ID/badges/BADGE_ID`,
      `PUT ${origin}/sites/SITE_ID/badges/order`,
      `PUT ${origin}/sites/SITE_ID/preset`,
      `POST ${origin}/sites/SITE_ID/undo`,
      `POST ${origin}/sites/SITE_ID/redo`,
      `POST ${origin}/sites/SITE_ID/publish`,
      `${origin}/openapi.json`,
      '<div data-badgebase="SITE_ID">',
      "Edge Include",
      "Server Include",
      "Script Include",
      "shown only once",
    ]) {
      expect(guide).toContain(part);
    }
  });
});

interface Operation {
  readonly responses: Record<string, unknown>;
}

describe("OpenAPI", () => {
  it("lists every operation with each status it can answer", async () => {
    const spec = (await (await server.fetch("/openapi.json")).json()) as {
      paths: Record<string, Record<string, Operation>>;
    };
    const statuses = Object.fromEntries(
      Object.entries(spec.paths).flatMap(([path, operations]) =>
        Object.entries(operations).map(([method, operation]) => [
          `${method.toUpperCase()} ${path}`,
          Object.keys(operation.responses).join(" "),
        ]),
      ),
    );
    expect(statuses).toEqual({
      "POST /sites": "201 429 500",
      "GET /sites/{id}": "200 401 404 500",
      "POST /sites/{id}/badges": "200 400 401 404 409 413 415 429 500",
      "DELETE /sites/{id}/badges/{badgeId}": "200 401 404 409 429 500",
      "PUT /sites/{id}/badges/order": "200 400 401 404 409 413 415 429 500",
      "PUT /sites/{id}/preset": "200 400 401 404 409 413 415 429 500",
      "POST /sites/{id}/undo": "200 401 404 409 429 500",
      "POST /sites/{id}/redo": "200 401 404 409 429 500",
      "POST /sites/{id}/publish": "200 401 404 429 500",
      "GET /f/{id}": "200 404 500",
    });
  });
});

const post = async (body: string, contentType = "application/json") => {
  const { id, writeKey } = await createSite();
  return server.fetch(`/sites/${id}/badges`, {
    method: "POST",
    headers: { authorization: `Bearer ${writeKey}`, "content-type": contentType },
    body,
  });
};

describe("errors", () => {
  it.each([
    ["JSON that doesn't parse", "{", "valid JSON"],
    ["a missing field", "{}", "snippets"],
    ["no body", "", "openapi.json"],
  ])("explain %s", async (_, body, expected) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      _tag: "InvalidRequest",
      message: expect.stringContaining(expected),
    });
  });

  it("explain a body that isn't marked as JSON", async () => {
    const response = await post("snippets=x", "text/plain");
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({
      _tag: "UnsupportedMediaType",
      message: expect.stringContaining("application/json"),
    });
  });

  it("explain a body too large to read", async () => {
    const response = await post(JSON.stringify({ snippets: "a".repeat(9 * 1024 * 1024) }));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      _tag: "BodyTooLarge",
      message: expect.stringContaining("smaller"),
    });
  });

  it.each([
    ["GET", "/nope"],
    ["GET", "/sites"],
    ["PATCH", "/sites/x/preset"],
  ])("explain the unknown route %s %s", async (method, path) => {
    const response = await server.fetch(path, { method });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      _tag: "NotFound",
      message: expect.stringContaining("/llms.txt"),
    });
  });
});

describe("a Site too big to store", () => {
  /** About 900 KB of Snippets, all different from those of another paste. */
  const paste = (name: string) =>
    Array.from(
      { length: 100 },
      (_, index) =>
        `<a href="https://${name}.example/${index}/${"x".repeat(9000)}"><img src="https://${name}.example/b.svg"></a>`,
    ).join("");

  it("refuses the change with what to do, and stays as it was", async () => {
    const { id, writeKey } = await createSite();
    const add = (name: string) => send(writeKey, "POST", `/sites/${id}/badges`, { snippets: paste(name) });
    const state = async () => (await (await send(writeKey, "GET", `/sites/${id}`)).json()) as object;
    const live = async () => (await server.fetch(`/f/${id}`)).text();
    expect((await add("one")).status).toBe(200);
    expect((await add("two")).status).toBe(200);
    const [before, shown] = [await state(), await live()];

    const response = await add("three");
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      _tag: "SiteTooLarge",
      message: expect.stringContaining("Remove some Badges"),
    });
    expect(await state()).toEqual(before);
    expect(await live()).toBe(shown);
  });
});
