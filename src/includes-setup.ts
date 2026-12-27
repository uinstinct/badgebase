// How to set up the Edge and Server Includes, for the web page and the guide. includes/README.md repeats it,
// and a test holds the two together.

/** The website's wrangler.jsonc. */
export const edgeConfig = (fragmentsUrl: string) => `{
  "name": "my-website",
  "main": "badgebase.js",
  "compatibility_date": "2026-12-17",
  "compatibility_flags": ["global_fetch_strictly_public"],
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "run_worker_first": ["/"]
  },
  "vars": { "SERVICE_URL": "${fragmentsUrl}" },
  "durable_objects": {
    "bindings": [{ "name": "LAST_KNOWN", "class_name": "LastKnownFragment" }]
  },
  "migrations": [{ "tag": "badgebase-1", "new_sqlite_classes": ["LastKnownFragment"] }]
}`;

export const serverCode = (
  fragmentsUrl: string,
  siteId: string,
) => `import { fragment } from "./badgebase.js";

const badges = (await fragment("${fragmentsUrl}", "${siteId}")) ?? "your fallback Badges";
// In your homepage template, unescaped:
const placeholder = \`<div data-badgebase="${siteId}">\${badges}</div>\`;`;
