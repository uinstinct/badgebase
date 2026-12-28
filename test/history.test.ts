import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService, snippet } from "./service.ts";

// One Site here takes over 100 writes, so this service is configured with a higher write limit.
const { server, start, createSite, send } = createService(
  {},
  // As an operator who allows more writes would have it.
  {
    ratelimits: [
      { name: "CREATE_LIMIT", namespace_id: "1001", simple: { limit: 10, period: 60 } },
      { name: "WRITE_LIMIT", namespace_id: "1002", simple: { limit: 1000, period: 60 } },
    ],
  },
);

beforeAll(start);
afterAll(() => server.close());

interface State {
  readonly badges: ReadonlyArray<{ readonly id: string; readonly image: { readonly alt: string } }>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

const names = (state: State) => state.badges.map((badge) => badge.image.alt);

/** A Site with a Badge per name, added one change at a time. */
const siteWith = async (...badges: ReadonlyArray<string>) => {
  const { id, writeKey } = await createSite();
  const call = (method: string, path: string, body?: unknown) =>
    send(writeKey, method, `/sites/${id}${path}`, body);
  const add = (name: string) => call("POST", "/badges", { snippets: snippet(name) });
  for (const name of badges) {
    await add(name);
  }
  const state = async (response = call("GET", "")) => (await (await response).json()) as State;
  /** The Badge names in the order the Fragment shows them. */
  const shown = async () => {
    const fragment = await (await server.fetch(`/f/${id}`)).text();
    return Array.from(fragment.matchAll(/alt="([^"]*)"/g), (match) => match[1]);
  };
  const idOf = async (name: string) =>
    (await state()).badges.find((badge) => badge.image.alt === name)?.id ?? "";
  return { call, add, state, shown, idOf };
};

describe("removing a Badge", () => {
  it("drops it from the Site and the Fragment", async () => {
    const { call, state, shown, idOf } = await siteWith("a", "b", "c");
    const response = await call("DELETE", `/badges/${await idOf("b")}`);
    expect(response.status).toBe(200);
    expect(names(await state(Promise.resolve(response)))).toEqual(["a", "c"]);
    expect(await shown()).toEqual(["a", "c"]);
  });

  it("says there is no such Badge, and changes nothing", async () => {
    const { call, shown } = await siteWith("a");
    const response = await call("DELETE", "/badges/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("No such Badge") });
    expect(await shown()).toEqual(["a"]);
  });
});

describe("setting the order", () => {
  it("reorders the Badges and the Fragment", async () => {
    const { call, state, shown, idOf } = await siteWith("a", "b", "c");
    const ids = [await idOf("c"), await idOf("a"), await idOf("b")];
    const response = await call("PUT", "/badges/order", { ids });
    expect(response.status).toBe(200);
    expect(names(await state(Promise.resolve(response)))).toEqual(["c", "a", "b"]);
    expect(await shown()).toEqual(["c", "a", "b"]);
  });

  it("ignores unknown and repeated IDs, and keeps unnamed Badges after the named ones", async () => {
    const { call, shown, idOf } = await siteWith("a", "b", "c", "d");
    const c = await idOf("c");
    await call("PUT", "/badges/order", { ids: ["nope", c, c] });
    expect(await shown()).toEqual(["c", "a", "b", "d"]);
  });

  it("is not a change when the order stays the same", async () => {
    const { call, state, idOf } = await siteWith("a", "b");
    await call("POST", "/undo");
    await call("PUT", "/badges/order", { ids: [await idOf("a")] });
    expect(await state()).toMatchObject({ canRedo: true });
  });
});

describe("undo and redo", () => {
  it("steps back and forward through changes, as any client sees them", async () => {
    const { call, state, shown, idOf } = await siteWith("a", "b");
    await call("PUT", "/badges/order", { ids: [await idOf("b")] });
    await call("DELETE", `/badges/${await idOf("a")}`);

    const undone = await call("POST", "/undo");
    expect(undone.status).toBe(200);
    expect(await state(Promise.resolve(undone))).toMatchObject({ canUndo: true, canRedo: true });
    expect(await shown()).toEqual(["b", "a"]);
    await call("POST", "/undo");
    expect(await shown()).toEqual(["a", "b"]);

    const redone = await state(call("POST", "/redo"));
    expect(names(redone)).toEqual(["b", "a"]);
    expect(await shown()).toEqual(["b", "a"]);
    expect(await state()).toEqual(redone);
    expect(await state(call("POST", "/redo"))).toMatchObject({ canUndo: true, canRedo: false });
    expect(await shown()).toEqual(["b"]);
  });

  it("discards the versions ahead when a new change is made", async () => {
    const { call, add, state, shown } = await siteWith("a", "b", "c");
    await call("POST", "/undo");
    await call("POST", "/undo");
    await add("d");
    expect(await state()).toMatchObject({ canRedo: false });
    expect((await call("POST", "/redo")).status).toBe(409);
    await call("POST", "/undo");
    expect(await shown()).toEqual(["a"]);
  });

  it("says when there is nothing to undo or redo", async () => {
    const { call } = await siteWith();
    for (const step of ["undo", "redo"]) {
      const response = await call("POST", `/${step}`);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        message: expect.stringContaining(`Nothing to ${step}`),
      });
    }
  });

  describe("after more than 50 changes", () => {
    let site: Awaited<ReturnType<typeof siteWith>>;
    // Over 100 writes, one after another, so they are made here.
    beforeAll(async () => {
      site = await siteWith(...Array.from({ length: 52 }, (_, index) => `n${index}`));
      for (let undone = 0; undone < 50; undone++) {
        expect((await site.call("POST", "/undo")).status).toBe(200);
      }
    }, 30_000);

    it("goes back 50 and no further", async () => {
      expect(await site.state()).toMatchObject({ canUndo: false, canRedo: true });
      expect((await site.call("POST", "/undo")).status).toBe(409);
      expect(await site.shown()).toEqual(["n0", "n1"]);
    });
  });
});

describe("simultaneous writes", () => {
  it("keeps every removal, reorder and addition", async () => {
    const { call, add, shown, idOf } = await siteWith("a", "b", "c", "d");
    const [a, b, d] = [await idOf("a"), await idOf("b"), await idOf("d")];
    const responses = await Promise.all([
      call("DELETE", `/badges/${a}`),
      call("DELETE", `/badges/${b}`),
      call("PUT", "/badges/order", { ids: [d] }),
      add("e"),
      add("f"),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    const after = await shown();
    expect(after[0]).toBe("d");
    expect([...after].sort()).toEqual(["c", "d", "e", "f"]);
  });

  it("applies each of several undos", async () => {
    const { call, shown } = await siteWith("a", "b", "c", "d");
    const responses = await Promise.all([1, 2, 3].map(() => call("POST", "/undo")));
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200]);
    expect(await shown()).toEqual(["a"]);
  });
});
