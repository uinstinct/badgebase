import { createTestHarness } from "wrangler";
import { readServiceConfig } from "../wrangler-config.ts";

/** The smallest Snippet: a link and an image, both at `name`.example. */
export const snippet = (name: string) =>
  `<a href="https://${name}.example/"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

type ServiceConfig = Awaited<ReturnType<typeof readServiceConfig>>;

const root = new URL("..", import.meta.url).pathname;

/** The service's own configuration. `extra` replaces whole settings of it. */
export const serviceWorker = async (
  vars: Record<string, string> = {},
  extra: Partial<ServiceConfig> = {},
) => ({ config: { ...(await readServiceConfig()), ...extra, vars } });

/** The real service in Cloudflare's local runtime. Call `start` in `beforeAll` and `server.close` after. */
export const createService = (vars: Record<string, string> = {}, extra: Partial<ServiceConfig> = {}) => {
  const server = createTestHarness();

  const start = async () => {
    await server.update({ root, workers: [await serviceWorker(vars, extra)] });
    const { url } = await server.listen();
    await server.getWorker().applyD1Migrations("DB");
    return url;
  };

  // Site creation is limited by IP address, which Cloudflare puts in this header. Each Site made here comes
  // from a new one, as from different people.
  let clients = 0;
  const createSite = async () => {
    clients += 1;
    const response = await server.fetch("/sites", {
      method: "POST",
      headers: { "cf-connecting-ip": `10.0.${Math.floor(clients / 256)}.${clients % 256}` },
    });
    return (await response.json()) as { id: string; writeKey: string };
  };

  /** A request carrying the Write Key, with `body` sent as JSON. */
  const send = (writeKey: string, method: string, path: string, body?: unknown) =>
    server.fetch(path, {
      method,
      headers: { authorization: `Bearer ${writeKey}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  return { server, start, createSite, send };
};
