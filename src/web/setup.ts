import { html } from "./html.ts";

const code = (id: string, text: string) => html`<div class="code">
  <pre id="${id}" tabindex="0"><code>${text}</code></pre>
  <button type="button" class="copy" data-copy="${id}">Copy</button>
</div>`;

const placeholder = (siteId: string) => `<div data-badgebase="${siteId}"></div>`;

const edgeConfig = (service: string) => `{
  "name": "my-website",
  "main": "badgebase.js",
  "compatibility_date": "2026-12-17",
  "compatibility_flags": ["global_fetch_strictly_public"],
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "run_worker_first": ["/"]
  },
  "vars": { "SERVICE_URL": "${service}" },
  "durable_objects": {
    "bindings": [{ "name": "LAST_KNOWN", "class_name": "LastKnownFragment" }]
  },
  "migrations": [
    { "tag": "badgebase-1", "new_sqlite_classes": ["LastKnownFragment"] }
  ]
}`;

const serverCode = (service: string, siteId: string) => `import { fragment } from "./badgebase.js";

const badges = (await fragment("${service}", "${siteId}")) ?? "your fallback Badges";
// In your homepage template, unescaped:
const placeholder = \`<div data-badgebase="${siteId}">\${badges}</div>\`;`;

// The script reads from the address it came from. With a domain, it has to be told that Fragments are there.
const scriptCode = (address: string, service: string, siteId: string) => {
  const reads = service === address ? "" : ` data-service="${service}"`;
  return `${placeholder(siteId)}
<script src="${address}/script.js"${reads} defer></script>`;
};

const download = html`<a href="/badgebase.js" download>badgebase.js</a>`;

/** How to put a Site's Badges on its website. `address` is the service's own, `service` where Fragments are. */
export const setup = (address: string, service: string, siteId: string) => html`
<section id="setup-${siteId}" class="card" aria-labelledby="setup-title" hx-preserve>
  <h2 id="setup-title">Put your Badges on your website</h2>
  <p>Set this up once. After that, changes here appear on your website within about 30 seconds, without a rebuild.
    Pick the one that fits your hosting:</p>

  <details>
    <summary><strong>Edge Include</strong> <span>Static website on Cloudflare</span></summary>
    <p>Badges are in your page's raw HTML, so Launch Platforms can see them.</p>
    <ol>
      <li>Add the Placeholder to your homepage, where the Badges should appear.${code("edge-placeholder", placeholder(siteId))}</li>
      <li>Save ${download} next to your Wrangler config, outside the folder of static files.</li>
      <li>Set up <code>wrangler.jsonc</code> like this, then run <code>npx wrangler deploy</code>.${code("edge-config", edgeConfig(service))}</li>
    </ol>
    <p><strong>Why only the homepage:</strong> every view of a page that uses the Include spends one of your website's own
      Worker requests, and Cloudflare answers with a 429 error once the free daily limit is used up.
      Launch Platforms look at your homepage, so <code>run_worker_first</code> lists only <code>/</code>.</p>
  </details>

  <details>
    <summary><strong>Server Include</strong> <span>Server-rendered website, any host</span></summary>
    <p>Badges are in your page's raw HTML, so Launch Platforms can see them. No Cloudflare needed.</p>
    <ol>
      <li>Save ${download} in your project.</li>
      <li>Ask it for your Badges when you render the homepage.${code("server-code", serverCode(service, siteId))}</li>
    </ol>
    <p>Not using JavaScript? Fetch <code>${service}/f/${siteId}</code>, keep it for 30 seconds, and write it inside
      the Placeholder.</p>
  </details>

  <details>
    <summary><strong>Script Include</strong> <span>Static website with no edge or server</span></summary>
    <p class="warning"><strong>Some Launch Platforms may not see Badges added this way.</strong> They are added by
      JavaScript in the visitor's browser, so they are not in your raw HTML. Use it only if neither Include above
      fits your hosting.</p>
    <ol>
      <li>Add this to your homepage. There is no file to copy.${code("script-code", scriptCode(address, service, siteId))}</li>
    </ol>
  </details>

  <p class="hint">Anything you put inside the Placeholder stays until Badgebase is first reached, so it can hold
    fallback Badges. If your website has a strict content security policy, allow inline CSS or choose the Plain Preset.</p>
</section>`;
