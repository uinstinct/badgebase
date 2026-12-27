import { defineWranglerConfig } from "wrangler/experimental-config";

// How `cf` builds the service with Wrangler's bundler. What it deploys is in cloudflare.config.ts.
export default defineWranglerConfig({
  assetsDirectory: "./public",
  types: { generate: false },
});
