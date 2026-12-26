# Fragments are published on write, with two read paths

Fragments are rendered when a Site changes, never when they are read, because reads vastly outnumber writes. By default the Worker serves the stored Fragment through Workers Cache on `workers.dev`, which needs no domain but spends one Worker request per read. With a custom domain, Fragments are also written to R2 behind the CDN and purged by URL, so reads need no Worker or database at all.

## Considered Options

- **Purging only through Workers Cache**: limited to 5 purges per minute across all Sites after a burst of 25, so it can't be the only path for a busy service.
- **KV**: changes can take 60 seconds or more to spread, which misses our 30 second target.
- **Requiring a domain**: simpler, but someone self-hosting may not have one.
