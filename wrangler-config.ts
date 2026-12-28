import { convertToWranglerConfig, loadAndParseConfig } from "@cloudflare/config";

const configPath = new URL("cloudflare.config.ts", import.meta.url).pathname;

/**
 * cloudflare.config.ts in Wrangler's own format, which is all that Wrangler's test harness and the live check's
 * deployments can read. The static files' folder is the one in wrangler.config.ts.
 */
export const readServiceConfig = async () => {
  const { config } = await loadAndParseConfig(configPath, { mode: undefined, isPreview: false });
  return { ...convertToWranglerConfig(config), assets: { directory: "./public" } };
};
