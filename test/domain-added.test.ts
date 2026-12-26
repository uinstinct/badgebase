import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { domainVars, interceptPurges } from "./cdn.ts";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService();
const { network, purged } = interceptPurges();
const root = new URL("..", import.meta.url).pathname;

beforeAll(async () => {
  network.listen({ onUnhandledFrame: "error" });
  await start();
});
afterAll(async () => {
  await server.close();
  network.close();
});

describe("adding a domain to a running service", () => {
  it("publishes the Sites made before it, with no Write Key", async () => {
    const { id, writeKey } = await createSite();
    await server.update({
      root,
      workers: [
        {
          configPath: "test/wrangler.domain.jsonc",
          vars: { ...domainVars, FRAGMENTS_URL: `${domainVars.FRAGMENTS_URL}/` },
        },
      ],
    });
    await server.listen();
    const published = async () =>
      ((await (await send(writeKey, "GET", `/sites/${id}`)).json()) as { published: boolean }).published;
    const stored = async () => {
      const env = await server.getWorker<{ FRAGMENTS: R2Bucket }>().getEnv();
      return (await env.FRAGMENTS.get(`f/${id}`))?.text();
    };
    expect(await published()).toBe(false);

    await server.getWorker().scheduled({ cron: "* * * * *", scheduledTime: new Date() });
    expect(await stored()).toBe(await (await server.fetch(`/f/${id}`)).text());
    expect(purged.at(-1)?.body).toEqual({ files: [`https://badges.example.com/f/${id}`] });
    expect(await published()).toBe(true);
  });
});
