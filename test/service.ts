import { createTestHarness } from "wrangler";

/** The smallest Snippet: a link and an image, both at `name`.example. */
export const snippet = (name: string) =>
  `<a href="https://${name}.example/"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

const root = new URL("..", import.meta.url).pathname;

/** The real service in Cloudflare's local runtime. Call `start` in `beforeAll` and `server.close` after. */
export const createService = (vars: Record<string, string> = {}, configPath = "wrangler.jsonc") => {
  const server = createTestHarness({ root, workers: [{ configPath, vars }] });

  const start = async () => {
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
