import { Effect, Option, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Preset } from "../badges/badge.ts";
import type { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import type { RateLimiter } from "../hosting/rate-limiter.ts";
import type { SiteStore } from "../hosting/site-store.ts";
import { hostingServices } from "../http/services.ts";
import { addSnippets } from "../sites/add.ts";
import type { SiteKey } from "../sites/authorize.ts";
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
const remember = ({ id, writeKey }: SiteKey) => cookie(`${id}.${writeKey}`, 31_536_000);
const forget = cookie("", 0);

// Nothing from a Snippet can run here: scripts come only from our own files. Inline CSS is the Fragment's.
const contentSecurityPolicy =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src https: data:; " +
  "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const Cookie = Schema.Tuple([Schema.NonEmptyString, Schema.NonEmptyString]);
const decodeCookie = Schema.decodeUnknownOption(Cookie);

const session = (request: HttpServerRequest.HttpServerRequest): SiteKey | undefined =>
  Option.getOrUndefined(
    Option.map(decodeCookie(request.cookies[cookieName]?.split(".")), ([id, writeKey]) => ({ id, writeKey })),
  );

// A field the browser left out, such as an unchecked choice, reads as empty.
const Field = Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed("")));
const Trimmed = Schema.Trim.pipe(Schema.withDecodingDefaultKey(Effect.succeed("")));
/** Every form about a Site says which one the page was showing. */
const SiteForm = { site: Field };
const NoFields = Schema.Struct({});
const OpenForm = Schema.Struct({ siteId: Trimmed, writeKey: Trimmed });
const AddForm = Schema.Struct({ ...SiteForm, snippets: Field });
const MoveForm = Schema.Struct({ ...SiteForm, direction: Schema.Literals(["up", "down"]) });
const PresetForm = Schema.Struct({ ...SiteForm, preset: Schema.optionalKey(Preset) });
const PlainForm = Schema.Struct(SiteForm);
const decodePreset = Schema.decodeUnknownOption(Preset);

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

interface Action<Form> {
  readonly key: SiteKey;
  readonly form: Form;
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

      const view = Effect.fnUntraced(function* (outcome: Omit<View, "apiUrl" | "fragmentsUrl">) {
        const apiUrl = new URL((yield* webRequest).url).origin;
        return signedIn({ ...outcome, apiUrl, fragmentsUrl: fragmentsUrl() ?? apiUrl });
      });

      /** A form post. Refused unless it comes from this page. */
      const post = <Form, E>(
        path: `/web/${string}`,
        schema: Schema.Decoder<Form>,
        handle: (
          form: Form,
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
            const fields = Object.fromEntries([...data].filter(([, value]) => typeof value === "string"));
            const form = Schema.decodeUnknownOption(schema)(fields);
            if (Option.isNone(form)) {
              return HttpServerResponse.text("That form was not filled in as Badgebase's page does it.", {
                status: 400,
              });
            }
            return respond(request, yield* handle(form.value, request));
          }).pipe(Effect.provide(services)),
        );

      /** A change to the Site this browser is signed in to. */
      const action = <
        Form extends { readonly site: string; readonly snippets?: string },
        E extends { readonly _tag: string; readonly message: string },
      >(
        path: `/web/${string}`,
        schema: Schema.Decoder<Form>,
        run: (input: Action<Form>) => Effect.Effect<Outcome, E, Services>,
      ) =>
        post(path, schema, (form, request) =>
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
              const before = yield* read(who);
              if (form.site !== who.id) {
                const error =
                  "You opened a different Site in another tab. This is that Site; nothing was changed.";
                return { site: before, focus: "alert", error };
              }
              return yield* run({ key: who, form, params, before }).pipe(
                Effect.catch((error) =>
                  // Read again: whatever went wrong, show the Site as it is now.
                  read(who).pipe(
                    Effect.map((site) => ({
                      site,
                      focus: "alert",
                      error: error._tag === "NotFound" ? "That Badge is no longer there." : plainWords(error),
                      paste: form.snippets,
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
          return yield* read(who).pipe(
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
          const shown = Option.getOrUndefined(decodePreset(asked));
          if (!who || !shown) {
            return HttpServerResponse.empty({ status: 404 });
          }
          return yield* read(who).pipe(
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

      yield* post("/web/create", NoFields, (_, request) =>
        create(request.headers).pipe(
          Effect.flatMap((key) =>
            read(key).pipe(
              Effect.flatMap((site) => view({ site })),
              Effect.map((main) => ({
                main,
                notice: writeKeyNotice(key),
                status: "Site created.",
                setCookie: remember(key),
              })),
            ),
          ),
          Effect.catch((error) => Effect.succeed({ main: signedOut({ error: plainWords(error) }) })),
        ),
      );

      yield* post("/web/open", OpenForm, ({ siteId: id, writeKey }) =>
        read({ id, writeKey }).pipe(
          Effect.flatMap((site) => view({ site, focus: "snippets" })),
          // The notice is another Site's, if there is one.
          Effect.map((main) => ({ main, notice: html``, setCookie: remember({ id, writeKey }) })),
          Effect.catch((error) =>
            Effect.succeed({ main: signedOut({ error: plainWords(error), siteId: id }) }),
          ),
        ),
      );

      yield* post("/web/signout", NoFields, () =>
        Effect.succeed({
          main: signedOut({ focus: "create" }),
          notice: html``,
          status: "Signed out.",
          setCookie: forget,
        }),
      );

      yield* action("/web/add", AddForm, ({ key, form }) =>
        addSnippets(key, form.snippets).pipe(
          Effect.map(({ added, unchanged, rejected, ...site }) => ({
            site,
            rejected,
            focus: rejected.length > 0 ? "rejected" : "snippets",
            paste: added.length + unchanged.length === 0 ? form.snippets : "",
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

      yield* action("/web/badges/:badgeId/move", MoveForm, ({ key, form, params, before }) => {
        const ids = before.badges.map((badge) => badge.id);
        const from = ids.indexOf(params["badgeId"] ?? "");
        const up = form.direction === "up";
        const to = from + (up ? -1 : 1);
        const badge = before.badges[from];
        if (badge && to >= 0 && to < ids.length) {
          ids[from] = ids[to] as string;
          ids[to] = badge.id;
        }
        return setOrder(key, ids).pipe(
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

      yield* action("/web/badges/:badgeId/remove", PlainForm, ({ key, params, before }) => {
        const at = before.badges.findIndex((badge) => badge.id === params["badgeId"]);
        const badge = before.badges[at];
        return removeBadge(key, params["badgeId"] ?? "").pipe(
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

      yield* action("/web/preset", PresetForm, ({ key, form }) =>
        (form.preset ? choosePreset(key, form.preset) : read(key)).pipe(
          Effect.map((site) => ({
            site,
            focus: `preset-${site.preset}`,
            status: `Your website now uses ${presets[site.preset].name}.`,
          })),
        ),
      );

      yield* action("/web/undo", PlainForm, ({ key }) =>
        undo(key).pipe(
          Effect.map((site) => ({
            site,
            focus: site.canUndo ? "undo" : "redo",
            status: "Undid the last change.",
          })),
        ),
      );

      yield* action("/web/redo", PlainForm, ({ key }) =>
        redo(key).pipe(
          Effect.map((site) => ({
            site,
            focus: site.canRedo ? "redo" : "undo",
            status: "Redid the change.",
          })),
        ),
      );

      yield* action("/web/publish", PlainForm, ({ key }) =>
        publishAgain(key).pipe(
          Effect.map((site) => ({
            site,
            focus: site.published ? "snippets" : "publish",
            status: site.published ? "Published." : "Still not live. Try again in a minute.",
          })),
        ),
      );
    }),
  );
