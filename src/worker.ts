import { Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "./api/index.ts";
import { CloudflareFragmentPublisher } from "./hosting/cloudflare/fragment-publisher.ts";
import { CloudflareRateLimiter } from "./hosting/cloudflare/rate-limiter.ts";
import { D1SiteStore } from "./hosting/cloudflare/site-store.ts";
import { AuthLive } from "./http/auth.ts";
import { BadgesLive } from "./http/badges.ts";
import { HistoryLive } from "./http/history.ts";
import { PresetLive } from "./http/preset.ts";
import { PublishingLive } from "./http/publishing.ts";
import { SitesLive } from "./http/sites.ts";

const Hosting = Layer.mergeAll(D1SiteStore, CloudflareFragmentPublisher, CloudflareRateLimiter);

const Routes = HttpApiBuilder.layer(Api, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide([SitesLive, BadgesLive, HistoryLive, PresetLive, PublishingLive]),
  Layer.provide([AuthLive, Hosting]),
  Layer.provide(HttpServer.layerServices),
);

const { handler } = HttpRouter.toWebHandler(Routes);

export default { fetch: (request) => handler(request) } satisfies ExportedHandler<Env>;
