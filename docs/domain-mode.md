# Running with a domain

Without a domain, the Worker serves every Fragment, and each read counts towards Cloudflare's daily Worker requests. With a domain, each change is also written to an R2 bucket behind the CDN, so reads use no Worker or database. The Worker's `workers.dev` address keeps serving Fragments, so websites that use it need no change.

The examples use `badges.example.com`. You need that domain's zone in the same Cloudflare account as the Worker.

## 1. Set up the zone

Create all of these **before** step 2.

### R2 bucket

Create a bucket and connect `badges.example.com` to it as a [custom domain](https://developers.cloudflare.com/r2/buckets/public-buckets/#custom-domains). Do not add a CORS policy to the bucket, and leave its `r2.dev` URL off.

### Cache Rule

_Caching > Cache Rules._ Without it Cloudflare [does not cache HTML or files without an extension](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/).

| Setting           | Value                                                                               |
| ----------------- | ----------------------------------------------------------------------------------- |
| Expression        | `(http.host eq "badges.example.com")`                                               |
| Cache eligibility | Eligible for cache                                                                  |
| Edge TTL          | Use cache-control header if present, use default Cloudflare caching behavior if not |
| Browser TTL       | Respect origin                                                                      |

Do not narrow the expression to `GET`: purging [uses the `PURGE` method](https://developers.cloudflare.com/cache/how-to/purge-cache/purge-by-single-file/#cache-rules-that-match-on-request-properties), and a rule that does not match it leaves the old copy in place.

"Respect origin" matters because the zone's default Browser Cache TTL is 4 hours, which [replaces any shorter `max-age`](https://developers.cloudflare.com/cache/how-to/edge-browser-cache-ttl/set-browser-ttl/), including our 30 seconds.

### Request Header Transform Rule

_Rules > Transform Rules > Modify Request Header._

| Setting    | Value                                 |
| ---------- | ------------------------------------- |
| Expression | `(http.host eq "badges.example.com")` |
| Action     | Remove the header `Origin`            |

Cloudflare [keeps a separate cached copy for each `Origin`](https://developers.cloudflare.com/cache/how-to/cache-keys/), and purging an address removes only the copy for requests without one. Without this rule, the Script Include could show old Badges for up to an hour.

Cloudflare's docs say that removing some browser-controlled headers is [not allowed](https://developers.cloudflare.com/rules/transform/request-header-modification/#important-remarks), and do not say whether `Origin` is one. The live check found on 27 December 2026 that it is allowed and works, and that without it the old copy stays. If the dashboard ever refuses this rule, or the check in step 3 fails, add this second Cache Rule **after** the one above instead:

| Setting           | Value                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Expression        | `(http.host eq "badges.example.com" and any(http.request.headers.names[*] == "origin"))` |
| Cache eligibility | Bypass cache                                                                             |

Requests from the Script Include then read R2 every time, which R2 bills as reads. Other requests are still cached.

### Response Header Transform Rule

_Rules > Transform Rules > Modify Response Header._

| Setting           | Value                                 |
| ----------------- | ------------------------------------- |
| Expression        | `(http.host eq "badges.example.com")` |
| Set static header | `Access-Control-Allow-Origin` = `*`   |
| Set static header | `X-Robots-Tag` = `noindex`            |

### API token

Create a token with only the **Zone > Cache Purge** permission, limited to this zone.

## 2. Configure the Worker

Add to `env` in `cloudflare.config.ts`, with your own bucket name, domain and [zone ID](https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/):

```ts
FRAGMENTS: bindings.r2({ name: "badgebase-fragments" }),
FRAGMENTS_URL: bindings.text("https://badges.example.com"),
ZONE_ID: bindings.text("<zone ID>"),
```

Then deploy and store the token:

```sh
npx cf deploy
npx cf workers secrets update PURGE_TOKEN --worker badgebase
```

Sites created before this are put in the bucket for you: the Cron Trigger in `cloudflare.config.ts` publishes up to 8 a minute, and no Write Key is needed. Until then they report `"published": false`. Wait for a Site to report `true` before pointing its website at the domain.

The same trigger retries any Site whose publishing failed. It counts towards your account's [Cron Trigger limit](https://developers.cloudflare.com/workers/platform/limits/).

## 3. Check it

With a Site that has been published:

```sh
url=https://badges.example.com/f/<site ID>
curl -sI "$url"
curl -sI -H 'Origin: https://x.test' "$url"
```

Run each twice. Both should show `cache-control: public, max-age=30, s-maxage=3600`, `access-control-allow-origin: *`, `x-robots-tag: noindex` and, the second time, `cf-cache-status: HIT` (with the fallback rule, the `Origin` request shows `BYPASS` or `DYNAMIC`).

Then change the Site's Badges and run both again. Both must show the change. If only the `Origin` one is old, the `Origin` header is still part of the cache key: use the fallback rule.
