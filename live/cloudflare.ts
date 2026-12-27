/** What the live check's scripts share: the names it deploys under, Cloudflare's API and Wrangler. */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

/** Its own names, so that it never touches a real Badgebase in the same account. Cleanup deletes these. */
export const serviceName = "badgebase-live-check";
export const siteName = "badgebase-live-check-site";
export const configFile = "wrangler.live.json";

export const need = (name: string) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set.`);
  }
  return value;
};

export const account = () => `/accounts/${need("CLOUDFLARE_ACCOUNT_ID")}`;
export const zone = () => `/zones/${need("CLOUDFLARE_ZONE_ID")}`;
export const domain = () => `https://${need("LIVE_DOMAIN")}`;

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const base = "https://api.cloudflare.com/client/v4";

/** Errors carry Cloudflare's answer, which never holds the token. */
export const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${need("CLOUDFLARE_API_TOKEN")}`,
      "content-type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const answer = text ? (JSON.parse(text) as { success?: boolean; errors?: unknown; result?: T }) : {};
  // The GraphQL API has `errors: null` and no `success`.
  if (!response.ok || answer.success === false) {
    throw new ApiError(
      response.status,
      `${method} ${path}: ${response.status} ${JSON.stringify(answer.errors)}`,
    );
  }
  return (path === "/graphql" ? answer : answer.result) as T;
};

export const wrangler = (args: ReadonlyArray<string>, input?: string) => {
  execFileSync("npx", ["wrangler", ...args], {
    stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
    ...(input === undefined ? {} : { input }),
  });
};

/** Passes values to the workflow's later steps. */
export const exportEnv = (values: Record<string, string>) => {
  for (const [name, value] of Object.entries(values)) {
    process.env[name] = value;
    appendFileSync(need("GITHUB_ENV"), `${name}=${value}\n`);
  }
};

/** Tries until `attempt` returns something, or gives up. */
export const until = async <T>(
  what: string,
  attempt: () => Promise<T | undefined>,
  { seconds = 120, every = 2 } = {},
): Promise<T> => {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    // A new Worker or domain refuses connections for a while.
    const value = await attempt().catch(() => undefined);
    if (value !== undefined) {
      return value;
    }
    await sleep(every * 1000);
  }
  throw new Error(`Gave up after ${seconds} seconds waiting for ${what}.`);
};

/** A new Worker reaches some of Cloudflare's machines before others, so one good answer is not enough. */
export const answers = async (url: string) => {
  let inARow = 0;
  await until(
    `${url} to answer steadily`,
    async () => {
      const ok = await fetch(url).then(
        (response) => response.ok,
        () => false,
      );
      inARow = ok ? inARow + 1 : 0;
      return inARow >= 10 ? true : undefined;
    },
    { seconds: 180, every: 1 },
  );
};

export const snippet = (name: string) =>
  `<a href="https://${name}.example/p"><img src="https://${name}.example/badge.svg" alt="${name}"></a>`;

export interface Site {
  readonly id: string;
  readonly writeKey: string;
}

export const addBadge = async (service: string, { id, writeKey }: Site, name: string) => {
  const response = await fetch(`${service}/sites/${id}/badges`, {
    method: "POST",
    headers: { authorization: `Bearer ${writeKey}`, "content-type": "application/json" },
    body: JSON.stringify({ snippets: snippet(name) }),
  });
  const state = (await response.json()) as { published?: boolean };
  if (!response.ok || state.published !== true) {
    throw new Error(`Adding a Badge failed: ${response.status}, published: ${state.published}`);
  }
};

/** A new Site. Its Write Key is hidden from the log before anything else can print it. */
export const createSite = async (service: string): Promise<Site> => {
  const response = await fetch(`${service}/sites`, { method: "POST" });
  if (response.status !== 201) {
    throw new Error(`Creating a Site failed: ${response.status}`);
  }
  const site = (await response.json()) as Site;
  console.log(`::add-mask::${site.writeKey}`);
  return site;
};
