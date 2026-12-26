import { setTimeout } from "node:timers/promises";
import { HttpResponse, http } from "msw";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { domainVars, interceptPurges, purgeApi, purgeFailure } from "./cdn.ts";
import { createService } from "./service.ts";

const { server, start, createSite, send } = createService(domainVars, "test/wrangler.slow-r2.jsonc");
const { network } = interceptPurges();

beforeAll(async () => {
  network.listen({ onUnhandledFrame: "error" });
  await start();
});
afterAll(async () => {
  await server.close();
  network.close();
});

const snippet = (name: string) =>
  `<a href="https://${name}.example/"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

describe("a write that is overtaken", () => {
  it("can't replace the newer Fragment, even if it then fails", async () => {
    const { id, writeKey } = await createSite();
    let purges = 0;
    // The first purge is the later writer's, which is slow to succeed. The earlier writer's all fail.
    network.use(
      http.post(purgeApi, async () => {
        purges += 1;
        if (purges > 1) {
          return purgeFailure();
        }
        await setTimeout(3000);
        return HttpResponse.json({ success: true });
      }),
    );
    const add = (name: string) => send(writeKey, "POST", `/sites/${id}/badges`, { snippets: snippet(name) });
    const earlier = add("slow");
    await setTimeout(150);
    await Promise.all([earlier, add("fast")]);

    const read = await send(writeKey, "GET", `/sites/${id}`);
    expect(await read.json()).toMatchObject({ published: true });
    const env = await server.getWorker<{ FRAGMENTS: R2Bucket }>().getEnv();
    const live = await (await env.FRAGMENTS.get(`f/${id}`))?.text();
    expect(live).toBe(await (await server.fetch(`/f/${id}`)).text());
  }, 20_000);
});
