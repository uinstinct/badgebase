import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();

beforeAll(start);
afterAll(() => server.close());

const snippet = (name: string) =>
  `<a href="https://${name}.example/"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

const setPreset = (writeKey: string, id: string, preset: string) =>
  send(writeKey, "PUT", `/sites/${id}/preset`, { preset });

const fragment = async (id: string) => (await server.fetch(`/f/${id}`)).text();

const css = (html: string) => /<style>(.*)<\/style>/s.exec(html)?.[1] ?? "";

/** Every style rule's selectors, leaving out at-rules and keyframe steps. */
const selectors = (styles: string) =>
  [...styles.matchAll(/([^{}]+)\{/g)]
    .map(([, head = ""]) => head.trim())
    .filter((head) => !/^(@|from$|to$)/.test(head))
    .flatMap((head) => head.split(","));

const styled = ["muted", "full-colour", "grid", "marquee"];

describe("choosing a Preset", () => {
  it("returns the Site's full state as a new version", async () => {
    const { id, writeKey } = await createSite();
    const response = await setPreset(writeKey, id, "grid");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id,
      badges: [],
      preset: "grid",
      canUndo: true,
      canRedo: false,
      published: true,
    });
  });

  it("changes nothing when the Site already has that Preset", async () => {
    const { id, writeKey } = await createSite();
    const response = await setPreset(writeKey, id, "muted");
    expect(await response.json()).toMatchObject({ preset: "muted", canUndo: false });
  });

  it("refuses a Preset that does not exist", async () => {
    const { id, writeKey } = await createSite();
    expect((await setPreset(writeKey, id, "neon")).status).toBe(400);
    expect(await (await send(writeKey, "GET", `/sites/${id}`)).json()).toMatchObject({ preset: "muted" });
  });

  it("needs the Site's Write Key", async () => {
    const { id } = await createSite();
    expect((await setPreset("wrong", id, "grid")).status).toBe(401);
  });
});

describe("a Fragment's Preset", () => {
  it("is Muted on a new Site: grey, coloured on hover", async () => {
    const { id } = await createSite();
    const styles = css(await fragment(id));
    expect(styles).toContain("grayscale(1)");
    expect(styles).toContain(":hover");
  });

  it("is Plain: no styling, and stable class names to style", async () => {
    const { id, writeKey } = await createSite();
    await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("one") });
    await setPreset(writeKey, id, "plain");
    expect(await fragment(id)).toBe(
      '<ul class="badgebase"><li class="badgebase-item"><a href="https://one.example/"><img src="https://one.example/badge.svg" alt="one"></a></li></ul>',
    );
  });

  it.each(styled)("%s styles only its own Site's Placeholder", async (preset) => {
    const { id, writeKey } = await createSite();
    await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("one") });
    await setPreset(writeKey, id, preset);
    const found = selectors(css(await fragment(id)));
    expect(found).not.toEqual([]);
    expect(found.filter((selector) => !selector.startsWith(`[data-badgebase="${id}"]`))).toEqual([]);
  });

  it.each(["plain", ...styled])("%s applies to Badges added later, each appearing once", async (preset) => {
    const { id, writeKey } = await createSite();
    await setPreset(writeKey, id, preset);
    await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("one") + snippet("two") });
    const html = await fragment(id);
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html.match(/one\.example\/badge\.svg/g)).toHaveLength(1);
    expect(css(html) === "").toBe(preset === "plain");
  });

  it("Marquee moves only when the visitor has not asked for reduced motion", async () => {
    const { id, writeKey } = await createSite();
    await send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet("one") });
    await setPreset(writeKey, id, "marquee");
    const [still, moving] = css(await fragment(id)).split("@media(prefers-reduced-motion:no-preference)");
    expect(still).not.toContain("animation");
    expect(moving).toContain("animation");
  });
});
