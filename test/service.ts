import { createTestHarness } from "wrangler";

const root = new URL("..", import.meta.url).pathname;

/** The real service in Cloudflare's local runtime. Call `start` in `beforeAll` and `server.close` after. */
export const createService = (vars: Record<string, string> = {}, configPath = "wrangler.jsonc") => {
  const server = createTestHarness({ root, workers: [{ configPath, vars }] });

  const start = async () => {
    const { url } = await server.listen();
    await server.getWorker().applyD1Migrations("DB");
    return url;
  };

  const createSite = async () => {
    const response = await server.fetch("/sites", { method: "POST" });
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
