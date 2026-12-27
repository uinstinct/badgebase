# Badgebase

Show Launch Platform badges on your website, and change them without rebuilding it. You add a **Placeholder**
once; after that you, or your agent, paste each Launch Platform's **Snippet** into Badgebase and the **Badge** is live
in about 30 seconds. The words used here are defined in [GLOSSARY.md](GLOSSARY.md), and the decisions behind
the design are in [docs/adr](docs/adr).

A running service explains itself: the web page at `/`, a guide for agents at `/llms.txt`, and the API at
`/openapi.json`.

## Self-host without a domain

You need a Cloudflare account (the free plan) and Node 22.19 or newer.

```sh
git clone https://github.com/uinstinct/badgebase.git && cd badgebase
npm ci
npx cf auth login
npx cf d1 create --name badgebase
```

Put the `uuid` it prints into [cloudflare.config.ts](cloudflare.config.ts), as the `id` of `DB`. Then:

```sh
npx cf d1 migrations apply <database ID>
npx cf deploy
```

Your service is at the `workers.dev` address the deploy prints. Every Fragment read counts towards
Cloudflare's 100,000 free Worker requests a day, cached or not.

To update, pull, then run the last two commands again.

## Add a domain later

Reads then come from R2 behind Cloudflare's CDN and use no Worker or database. The `workers.dev` address keeps
working, so no website has to change.

Follow [docs/domain-mode.md](docs/domain-mode.md). In short: an R2 bucket on the domain, a Cache Rule, a rule
removing the `Origin` request header, a token that can only purge the cache, and a **Response Header Transform
Rule** (_Rules > Transform Rules > Modify Response Header_) for your hostname that sets:

| Header                        | Value     |
| ----------------------------- | --------- |
| `Access-Control-Allow-Origin` | `*`       |
| `X-Robots-Tag`                | `noindex` |

Without it the Script Include can't read the Fragment, and search engines may index it.

## Includes

An Include fills the Placeholder on your website. Use the Edge Include for a static website on Cloudflare, the
Server Include for a server-rendered website on any host, and the Script Include only when neither fits, since
some Launch Platforms may not see its Badges. The service serves the files itself, at `/badgebase.js` and
`/script.js`. See [includes/README.md](includes/README.md).

## Development

```sh
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm test
```

Tests run the real service in Cloudflare's local runtime, with no credentials. Only Cloudflare's purge API is
intercepted. [test-site](test-site) is a website of our own that uses the Includes, and
`test/e2e.test.ts` goes from the web page to its homepage.

To run the service locally:

```sh
npx cf d1 migrations apply <the id in cloudflare.config.ts> --local
npx cf dev
```

## Live check

Local tests can't show how Cloudflare caches and bills, so the **Live check** workflow
([live-check.yml](.github/workflows/live-check.yml)), started by hand from the Actions tab, deploys to a real
account, runs the end-to-end tests there, answers its questions in the run's summary and deletes what it
deployed. It takes about 12 minutes.

Tick the **billing** box to also check that cache hits are not billed as R2 reads. That adds 25 to 45 minutes of
waiting for R2's analytics. It passed twice on 27 December 2026, so it is off by default. If it ever fails, tell
the maintainer before relying on a domain.

It uses `badges.launchchecked.com` (change `LIVE_DOMAIN` for your own), which must have no DNS record, and
resources named `badgebase-live-check*`. Its zone rules apply to that hostname only.

Repository secrets:

| Secret                   | What it is                                                             |
| ------------------------ | ---------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`   | A new token made for this project, with the permissions below          |
| `CLOUDFLARE_ACCOUNT_ID`  | The account to deploy to. It needs R2 enabled and a `workers.dev` name |
| `CLOUDFLARE_ZONE_ID`     | The zone of the test domain                                            |
| `CLOUDFLARE_PURGE_TOKEN` | A second token with only Zone > Cache Purge on that zone               |

Permissions of `CLOUDFLARE_API_TOKEN`:

- Account: Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Account Analytics Read, Account Rulesets Edit,
  Account Filter Lists Edit
- Zone (the test domain's only): Cache Rules Edit, Transform Rules Edit
