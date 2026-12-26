const files = "https://raw.githubusercontent.com/uinstinct/badgebase/main/includes";

/** The plain-text guide: everything an agent needs, in one request. */
export const guide = (api: string, fragments: string) => `# Badgebase

Badgebase shows Launch Platform badges on a website, and lets them change without rebuilding it.
A Site is one website's ordered set of Badges. A Snippet is the markup a Launch Platform hands out.

## 1. Create a Site

    POST ${api}/sites

Answers 201 {"id": "SITE_ID", "writeKey": "WRITE_KEY"}.

WARNING: the Write Key is shown only once and cannot be recovered. Save it now, somewhere secret. Anyone
who has it can change the Site's Badges. Never put it in the website or its repository. The site ID is public.

Every other call on the Site needs the header: Authorization: Bearer WRITE_KEY
Bodies are JSON, with Content-Type: application/json.

## 2. Add Snippets

    POST ${api}/sites/SITE_ID/badges
    {"snippets": "<a href=\\"https://example.com/p\\"><img src=\\"https://example.com/badge.svg\\" alt=\\"Featured\\"></a>"}

Paste Snippets exactly as given, many at once if you like, up to 1 MB. A Badge is a link containing an image.
Addresses must be absolute HTTPS. Scripts, event handlers and styles are removed. The answer lists what was
"added", "unchanged" (already there, so retrying is safe) and "rejected", with a reason for each.
A new Badge is live without approval, normally within about 30 seconds.

## 3. Put the Badges on the website (once)

Add this Placeholder where the Badges should appear. Anything inside it is shown only if Badgebase
has never been reached, so it can hold fallback Badges.

    <div data-badgebase="SITE_ID"></div>

Then use one Include. The first two put Badges in the raw HTML, where Launch Platforms' checkers find them.

### Edge Include: a static website on Cloudflare

Copy ${files}/badgebase.js next to the Wrangler config, outside the assets folder, and run it as the Worker
in front of the static files.
In wrangler.jsonc:

    "main": "badgebase.js",
    "compatibility_date": "2026-12-17",
    "compatibility_flags": ["global_fetch_strictly_public"],
    "assets": { "directory": "./public", "binding": "ASSETS", "run_worker_first": ["/"] },
    "durable_objects": { "bindings": [{ "name": "LAST_KNOWN", "class_name": "LastKnownFragment" }] },
    "migrations": [{ "tag": "badgebase-1", "new_sqlite_classes": ["LastKnownFragment"] }],
    "vars": { "SERVICE_URL": "${fragments}" }

It covers only the homepage ("run_worker_first": ["/"]) on purpose: each view of a covered page spends one
of your own Worker requests, and pages answer 429 once the free daily limit is used up.

### Server Include: a server-rendered website on any host

Copy ${files}/badgebase.js into the server, and render its result inside the Placeholder:

    import { fragment } from "./badgebase.js";
    const badges = (await fragment("${fragments}", "SITE_ID")) ?? "your fallback";

### Script Include: a static website with no edge or server

WARNING: some Launch Platforms' checkers do not run JavaScript and will not see these Badges. Use it only
if neither Include above fits. Copy ${files}/script.js to the website as /badgebase.js, and add:

    <script src="/badgebase.js" data-service="${fragments}" defer></script>

A website with a strict content security policy may need to allow inline CSS, or use the Preset "plain".

## 4. Manage the Site

    GET ${api}/sites/SITE_ID                    read its state
    DELETE ${api}/sites/SITE_ID/badges/BADGE_ID    remove a Badge
    PUT ${api}/sites/SITE_ID/badges/order       {"ids": ["BADGE_ID", ...]}; unnamed Badges follow
    PUT ${api}/sites/SITE_ID/preset             {"preset": "muted"}
    POST ${api}/sites/SITE_ID/undo               the last 50 changes can be undone
    POST ${api}/sites/SITE_ID/redo               until a new change is made
    POST ${api}/sites/SITE_ID/publish            publish the saved state again

Each answers with the Site's full state: {"id", "badges", "preset", "canUndo", "canRedo", "published"}.
Each Badge has an "id". If "published" is false, the change is saved but not live: call publish.
Do not repeat the change.

Presets: "muted" (the default: grey, coloured on hover), "full-colour" (wrapped row), "grid" (equal tiles),
"marquee" (slow moving strip), "plain" (no styling; your CSS decides, using the classes badgebase and
badgebase-item).

The Fragment the Includes read, with no key: GET ${fragments}/f/SITE_ID

## Errors and limits

Errors are JSON {"_tag", "message"}; the message says what to do.
400 invalid body, 401 missing or wrong Write Key, 404 no such Site, Badge or route, 409 nothing to undo or
redo, or the Site kept changing at the same time, 413 paste, body or Site too large, 415 body not marked as
JSON, 429 too many requests (wait the seconds in Retry-After), 500 fault here (read the Site before retrying).

Limits: 10 new Sites a minute per IP address, and 60 writes a minute per Site. There is no limit on the
number of Badges, but a Site's Badges must fit in about 2 MB.

OpenAPI description: ${api}/openapi.json
`;
