import { Effect } from "effect";
import { renderFragment } from "../badges/render.ts";
import { type SiteRecord, SiteStore, type Step, type Version } from "../hosting/site-store.ts";
import { authorize, authorizeWrite } from "./authorize.ts";
import { Conflict } from "./errors.ts";
import { publishLatest } from "./publish.ts";
import { toState } from "./state.ts";

/**
 * Saves a new version of a Site and publishes its Fragment. If someone else wrote first, `edit` runs again
 * on their version. An `edit` that returns no `next` changes nothing. `next` becomes a new version, unless
 * `step` says it is the one before or after the current one.
 */
interface Edit<A> {
  readonly next?: Version;
  readonly step?: Step;
  readonly result: A;
}

export const change = <A, E = never, R = never>(
  id: string,
  writeKey: string,
  edit: (site: SiteRecord) => Edit<A> | Effect.Effect<Edit<A>, E, R>,
) => {
  const attempt = Effect.gen(function* () {
    const store = yield* SiteStore;
    const site = yield* authorize(id, writeKey);
    const edited = edit(site);
    const { next, step, result } = Effect.isEffect(edited) ? yield* edited : edited;
    if (!next) {
      return { state: toState(site), result };
    }
    const fragment = renderFragment({ id, ...next });
    const written = step
      ? store.move(id, site.revision, step, fragment)
      : store.save(id, site.revision, next, fragment);
    if (!(yield* written)) {
      return yield* new Conflict({ message: "The Site kept changing at the same time. Try again." });
    }
    const published = yield* publishLatest(id);
    const saved = yield* authorize(id, writeKey);
    return { state: { ...toState(saved), published }, result };
  }).pipe(Effect.retry({ times: 20, while: (error) => error instanceof Conflict }));
  // Counted once, however often the change is reapplied.
  return authorizeWrite(id, writeKey).pipe(Effect.andThen(attempt));
};
