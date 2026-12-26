# Includes

The Edge, Server and Script Includes. Dependency-free: no Effect, nothing from `src/`.

Each fills the Placeholder, any element with `data-badgebase="<site ID>"`, with the Fragment from `GET /f/<site ID>`.
Whatever you put inside the Placeholder stays until a Fragment arrives, so it can hold fallback Badges.

## Edge Include (static website on Cloudflare)

1. Add `<div data-badgebase="<site ID>"></div>` to your homepage.
2. Download [badgebase.js](badgebase.js) from your service (`/badgebase.js`) and save it next to your Wrangler config, outside the assets folder.
3. Set up `wrangler.jsonc` like this, with your own name and assets folder:

```jsonc
{
  "name": "my-website",
  "main": "badgebase.js",
  "compatibility_date": "2026-12-17",
  "compatibility_flags": ["global_fetch_strictly_public"],
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "run_worker_first": ["/"]
  },
  "vars": { "SERVICE_URL": "https://badgebase.<you>.workers.dev" },
  "durable_objects": {
    "bindings": [{ "name": "LAST_KNOWN", "class_name": "LastKnownFragment" }]
  },
  "migrations": [{ "tag": "badgebase-1", "new_sqlite_classes": ["LastKnownFragment"] }]
}
```

`badgebase.js` must export the class too; its default export is the Worker. If your website already has a Worker,
`migrations` needs a tag after your own.

`run_worker_first` names only the homepage because each view of a listed page spends one of your Worker requests,
and Cloudflare returns a 429 error once the free daily limit is used up.

The last known Fragment is kept in a Durable Object, which the deploy creates. Without that binding it is only
kept in memory.

## Server Include (server-rendered website, any host)

Download `/badgebase.js` from your service into your project.

```js
import { fragment } from "./badgebase.js";

const badges = (await fragment("https://badgebase.<you>.workers.dev", "<site ID>")) ?? "your fallback Badges";
// In your homepage template, unescaped:
const placeholder = `<div data-badgebase="<site ID>">${badges}</div>`;
```

The last known Fragment is kept in memory, so a restart during an outage shows the fallback.

## Script Include (no edge or server)

Some Launch Platforms may not see Badges added this way, because they are not in your raw HTML.

There is no file to copy: the service serves [script.js](script.js).

```html
<div data-badgebase="<site ID>"></div>
<script src="https://badgebase.<you>.workers.dev/script.js" defer></script>
```

The script reads Fragments from the address it came from. With [a domain](../docs/domain-mode.md), add
`data-service="https://<your domain>"`. A strict content security policy must allow the service's address in
`script-src` and `connect-src`.
