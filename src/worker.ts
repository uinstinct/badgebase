import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "./api/index.ts";
import { CloudflareFragmentPublisher, fragmentsUrl } from "./hosting/cloudflare/fragment-publisher.ts";
import { CloudflareRateLimiter } from "./hosting/cloudflare/rate-limiter.ts";
import { D1SiteStore } from "./hosting/cloudflare/site-store.ts";
import { AuthLive } from "./http/auth.ts";
import { BadgesLive } from "./http/badges.ts";
import { BodyLimit, explain, FailuresLive, RequestBodyLive, UnknownRoute } from "./http/errors.ts";
import { guideRoute } from "./http/guide.ts";
import { HistoryLive } from "./http/history.ts";
import { PresetLive } from "./http/preset.ts";
import { PublishingLive } from "./http/publishing.ts";
import { SitesLive } from "./http/sites.ts";
import { publishPending } from "./sites/publish.ts";
import { webRoutes } from "./web/routes.ts";

const Hosting = Layer.mergeAll(D1SiteStore, CloudflareFragmentPublisher, CloudflareRateLimiter);

const Routes = Layer.mergeAll(
  HttpApiBuilder.layer(Api, { openapiPath: "/openapi.json" }),
  guideRoute(fragmentsUrl()),
  UnknownRoute,
  BodyLimit,
).pipe(
  Layer.provide([SitesLive, BadgesLive, HistoryLive, PresetLive, PublishingLive]),
  Layer.provide([AuthLive, RequestBodyLive, FailuresLive]),
);

const Web = webRoutes(fragmentsUrl);

const { handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(Routes, Web).pipe(Layer.provide(Hosting), Layer.provide(HttpServer.layerServices)),
);

export default {
  async fetch(request) {
    // HEAD is GET without the body.
    const head = request.method === "HEAD";
    const response = explain(await handler(head ? new Request(request, { method: "GET" }) : request));
    // Workers Cache sits in front of everything and keeps a response with no Cache-Control for hours.
    if (!response.headers.has("cache-control")) {
      response.headers.set("cache-control", "no-store");
    }
    return head ? new Response(null, response) : response;
  },
  // The Cron Trigger. See docs/domain-mode.md.
  async scheduled() {
    await Effect.runPromise(publishPending().pipe(Effect.provide(Hosting)));
  },
} satisfies ExportedHandler<Env>;
