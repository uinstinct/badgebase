import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Preset } from "../badges/badge.ts";
import type { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import type { RateLimiter } from "../hosting/rate-limiter.ts";
import type { SiteStore } from "../hosting/site-store.ts";
import { hostingServices } from "../http/services.ts";
import { addSnippets } from "../sites/add.ts";
import { create } from "../sites/create.ts";
import { redo, undo } from "../sites/history.ts";
import { choosePreset } from "../sites/preset.ts";
import { publishAgain } from "../sites/publish.ts";
import { read } from "../sites/read.ts";
import { removeBadge } from "../sites/remove.ts";
import { setOrder } from "../sites/reorder.ts";
import type { SiteState } from "../sites/state.ts";
import { type Html, html } from "./html.ts";
import {
  describeBadge,
  page,
  presets,
  preview,
  signedIn,
  signedOut,
  swap,
  type View,
  writeKeyNotice,
} from "./views.ts";

// `__Host-`: only this origin, over HTTPS, can have set it.
const cookieName = "__Host-badgebase";

const cookie = (value: string, maxAge: number) =>
  `${cookieName}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
const remember = (id: string, writeKey: string) => cookie(`${id}.${writeKey}`, 31_536_000);
const forget = cookie("", 0);

// Nothing from a Snippet can run here: scripts come only from our own files. Inline CSS is the Fragment's.
const contentSecurityPolicy =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src https: data:; " +
  "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const session = (request: HttpServerRequest.HttpServerRequest) => {
  const [id, writeKey] = (request.cookies[cookieName] ?? "").split(".");
  return id && writeKey ? { id, writeKey } : undefined;
};

type Services =
  SiteStore | FragmentPublisher | RateLimiter | HttpServerRequest.HttpServerRequest | HttpRouter.RouteContext;

interface Reply {
  readonly main: Html;
  readonly notice?: Html | undefined;
  readonly status?: string;
  readonly setCookie?: string;
}

const respond = (
  request: HttpServerRequest.HttpServerRequest,
  { main, notice, status = "", setCookie }: Reply,
) => {
  const body = request.headers["hx-request"] ? swap(main, notice, status) : page(main, notice, status);
  return HttpServerResponse.text(body.text, {
    contentType: "text/html; charset=utf-8",
    headers: {
      "content-security-policy": contentSecurityPolicy,
      ...(setCookie === undefined ? {} : { "set-cookie": setCookie }),
    },
  });
};

/** A Sites error in words for someone at the page, not for someone calling the API. */
const plainWords = (error: { readonly _tag: string; readonly message: string }) =>
  error._tag === "Unauthorized"
    ? "That Write Key doesn't match this site ID."
    : error._tag === "NotFound"
      ? "No Site has that ID."
      : error.message;

const plural = (count: number) => `${count} Badge${count === 1 ? "" : "s"}`;

/** Where to put focus after an action, given the Site as it now is. */
interface Outcome {
  readonly site: SiteState;
  readonly status?: string;
  readonly focus: string;
  readonly rejected?: View["rejected"];
  readonly paste?: string;
}

interface Action {
  readonly id: string;
  readonly writeKey: string;
  readonly field: (name: string) => string;
  readonly params: Readonly<Record<string, string | undefined>>;
  readonly before: SiteState;
}

/**
 * The web page. `fragmentsUrl` is where Includes read Fragments from, if not this address.
 */
export const webRoutes = (fragmentsUrl: () => string | undefined) =>
  HttpRouter.use(
    Effect.fn(function* (router) {
      const services = yield* hostingServices;

      const webRequest = HttpServerRequest.HttpServerRequest.pipe(
        Effect.flatMap((request) => Effect.orDie(HttpServerRequest.toWeb(request))),
      );

      const view = Effect.fnUntraced(function* (outcome: Omit<View, "address" | "service">) {
        const address = new URL((yield* webRequest).url).origin;
        return signedIn({ ...outcome, address, service: fragmentsUrl() ?? address });
      });

      /** A form post. Refused unless it comes from this page. */
      const post = <E>(
        path: `/web/${string}`,
        handle: (
          field: (name: string) => string,
          request: HttpServerRequest.HttpServerRequest,
        ) => Effect.Effect<Reply, E, Services>,
      ) =>
        router.add("POST", path, (request) =>
          Effect.gen(function* () {
            const web = yield* webRequest;
            if (request.headers["origin"] !== new URL(web.url).origin) {
              return HttpServerResponse.text("This form was not sent from Badgebase's own page.", {
                status: 403,
              });
            }
            const data = yield* Effect.promise(() => web.formData().catch(() => new FormData()));
            const field = (name: string) => {
              const value = data.get(name);
              return typeof value === "string" ? value : "";
            };
            return respond(request, yield* handle(field, request));
          }).pipe(Effect.provide(services)),
        );

      /** A change to the Site this browser is signed in to. */
      const action = <E extends { readonly _tag: string; readonly message: string }>(
        path: `/web/${string}`,
        run: (input: Action) => Effect.Effect<Outcome, E, Services>,
      ) =>
        post(path, (field, request) =>
          Effect.gen(function* () {
            const who = session(request);
            const signOut = (error: string): Reply => ({
              main: signedOut({ error }),
              notice: html``,
              setCookie: forget,
            });
            if (!who) {
              return signOut("You are signed out. Open your Site again.");
            }
            const params = yield* HttpRouter.params;
            const outcome = yield* Effect.gen(function* () {
              const before = yield* read(who.id, who.writeKey);
              if (field("site") !== who.id) {
                const error =
                  "You opened a different Site in another tab. This is that Site; nothing was changed.";
                return { site: before, focus: "alert", error };
              }
              return yield* run({ ...who, field, params, before }).pipe(
                Effect.catch((error) =>
                  // Read again: whatever went wrong, show the Site as it is now.
                  read(who.id, who.writeKey).pipe(
                    Effect.map((site) => ({
                      site,
                      focus: "alert",
                      error: error._tag === "NotFound" ? "That Badge is no longer there." : plainWords(error),
                      paste: field("snippets"),
                    })),
                  ),
                ),
              );
            });
            const status = "status" in outcome ? outcome.status : undefined;
            return { main: yield* view(outcome), ...(status === undefined ? {} : { status }) };
          }).pipe(
            Effect.catch((error) =>
              Effect.succeed({
                main: signedOut({ error: plainWords(error) }),
                notice: html``,
                setCookie: forget,
              }),
            ),
          ),
        );

      yield* router.add("GET", "/", (request) =>
        Effect.gen(function* () {
          const who = session(request);
          if (!who) {
            return respond(request, { main: signedOut({}) });
          }
          return yield* read(who.id, who.writeKey).pipe(
            Effect.flatMap((site) => view({ site })),
            Effect.map((main) => respond(request, { main })),
            Effect.catch((error) =>
              Effect.succeed(
                respond(request, { main: signedOut({ error: plainWords(error) }), setCookie: forget }),
              ),
            ),
          );
        }).pipe(Effect.provide(services)),
      );

      yield* router.add("GET", "/web/preview", (request) =>
        Effect.gen(function* () {
          const who = session(request);
          const asked = new URL((yield* webRequest).url).searchParams.get("preset");
          const shown = Preset.literals.find((preset) => preset === asked);
          if (!who || !shown) {
            return HttpServerResponse.empty({ status: 404 });
          }
          return yield* read(who.id, who.writeKey).pipe(
            Effect.map((site) =>
              HttpServerResponse.text(preview(site, shown).text, {
                contentType: "text/html; charset=utf-8",
                headers: { "content-security-policy": contentSecurityPolicy },
              }),
            ),
            Effect.catch((error) =>
              Effect.succeed(HttpServerResponse.text(plainWords(error), { status: 404 })),
            ),
          );
        }).pipe(Effect.provide(services)),
      );

      yield* post("/web/create", (_, request) =>
        // Cloudflare sets this header itself, so a caller can't choose it.
        create(request.headers["cf-connecting-ip"]).pipe(
          Effect.flatMap(({ id, writeKey }) =>
            read(id, writeKey).pipe(
              Effect.flatMap((site) => view({ site })),
              Effect.map((main) => ({
                main,
                notice: writeKeyNotice(id, writeKey),
                status: "Site created.",
                setCookie: remember(id, writeKey),
              })),
            ),
          ),
          Effect.catch((error) => Effect.succeed({ main: signedOut({ error: plainWords(error) }) })),
        ),
      );

      yield* post("/web/open", (field) => {
        const id = field("siteId").trim();
        const writeKey = field("writeKey").trim();
        return read(id, writeKey).pipe(
          Effect.flatMap((site) => view({ site, focus: "snippets" })),
          // The notice is another Site's, if there is one.
          Effect.map((main) => ({ main, notice: html``, setCookie: remember(id, writeKey) })),
          Effect.catch((error) =>
            Effect.succeed({ main: signedOut({ error: plainWords(error), siteId: id }) }),
          ),
        );
      });

      yield* post("/web/signout", () =>
        Effect.succeed({
          main: signedOut({ focus: "create" }),
          notice: html``,
          status: "Signed out.",
          setCookie: forget,
        }),
      );

      yield* action("/web/add", ({ id, writeKey, field }) =>
        addSnippets(id, writeKey, field("snippets")).pipe(
          Effect.map(({ added, unchanged, rejected, ...site }) => ({
            site,
            rejected,
            focus: rejected.length > 0 ? "rejected" : "snippets",
            paste: added.length + unchanged.length === 0 ? field("snippets") : "",
            status: [
              added.length > 0 && `Added ${plural(added.length)}.`,
              unchanged.length > 0 && `${plural(unchanged.length)} already there.`,
              rejected.length > 0 && `${rejected.length} not added.`,
            ]
              .filter(Boolean)
              .join(" "),
          })),
        ),
      );

      yield* action("/web/badges/:badgeId/move", ({ id, writeKey, field, params, before }) => {
        const ids = before.badges.map((badge) => badge.id);
        const from = ids.indexOf(params["badgeId"] ?? "");
        const up = field("direction") === "up";
        const to = from + (up ? -1 : 1);
        const badge = before.badges[from];
        if (badge && to >= 0 && to < ids.length) {
          ids[from] = ids[to] as string;
          ids[to] = badge.id;
        }
        return setOrder(id, writeKey, ids).pipe(
          Effect.map((site) => {
            const at = site.badges.findIndex((other) => other.id === badge?.id);
            if (!badge || at < 0) {
              return { site, focus: "snippets", status: "That Badge is no longer there." };
            }
            // Stay on the button pressed, unless the Badge has reached that end.
            const atEnd = up ? at === 0 : at === site.badges.length - 1;
            const direction = up === atEnd ? "down" : "up";
            return {
              site,
              focus: `${direction}-${badge.id}`,
              status: `Moved ${describeBadge(badge)} to position ${at + 1} of ${site.badges.length}.`,
            };
          }),
        );
      });

      yield* action("/web/badges/:badgeId/remove", ({ id, writeKey, params, before }) => {
        const at = before.badges.findIndex((badge) => badge.id === params["badgeId"]);
        const badge = before.badges[at];
        return removeBadge(id, writeKey, params["badgeId"] ?? "").pipe(
          Effect.map((site) => {
            const neighbour = site.badges[Math.min(at, site.badges.length - 1)];
            return {
              site,
              focus: neighbour ? `remove-${neighbour.id}` : "snippets",
              status: `Removed ${badge ? describeBadge(badge) : "the Badge"}. Undo brings it back.`,
            };
          }),
        );
      });

      yield* action("/web/preset", ({ id, writeKey, field }) => {
        const chosen = Preset.literals.find((preset) => preset === field("preset"));
        return (chosen ? choosePreset(id, writeKey, chosen) : read(id, writeKey)).pipe(
          Effect.map((site) => ({
            site,
            focus: `preset-${site.preset}`,
            status: `Your website now uses ${presets[site.preset].name}.`,
          })),
        );
      });

      yield* action("/web/undo", ({ id, writeKey }) =>
        undo(id, writeKey).pipe(
          Effect.map((site) => ({
            site,
            focus: site.canUndo ? "undo" : "redo",
            status: "Undid the last change.",
          })),
        ),
      );

      yield* action("/web/redo", ({ id, writeKey }) =>
        redo(id, writeKey).pipe(
          Effect.map((site) => ({
            site,
            focus: site.canRedo ? "redo" : "undo",
            status: "Redid the change.",
          })),
        ),
      );

      yield* action("/web/publish", ({ id, writeKey }) =>
        publishAgain(id, writeKey).pipe(
          Effect.map((site) => ({
            site,
            focus: site.published ? "snippets" : "publish",
            status: site.published ? "Published." : "Still not live. Try again in a minute.",
          })),
        ),
      );
    }),
  );
