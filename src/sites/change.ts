import { Duration, Effect, Random, Schedule } from "effect";
import { renderFragment } from "../badges/render.ts";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { type SiteRecord, SiteStore, type Step, type Version } from "../hosting/site-store.ts";
import { authorize, authorizeWrite } from "./authorize.ts";
import { Conflict } from "./errors.ts";
import { publishAndRead } from "./publish.ts";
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

/**
 * A save fails only because another one succeeded, and the write limit bounds how many can. So writers keep
 * trying, each after a random pause that grows to a second, which spreads them out.
 */
const backoff = Schedule.exponential("20 millis").pipe(
  Schedule.modifyDelay(({ duration }) =>
    Effect.map(Random.next, (random) =>
      Duration.millis(random * Math.min(Duration.toMillis(duration), 1000)),
    ),
  ),
);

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
      const { target } = yield* FragmentPublisher;
      return { state: toState(site, target), result };
    }
    const fragment = renderFragment({ id, ...next });
    const written = step
      ? store.move(id, site.revision, step, fragment)
      : store.save(id, site.revision, next, fragment);
    if (!(yield* written)) {
      return yield* new Conflict({ message: "The Site kept changing at the same time. Try again." });
    }
    return { state: yield* publishAndRead(id, writeKey), result };
  }).pipe(Effect.retry({ times: 100, schedule: backoff, while: (error) => error instanceof Conflict }));
  // Counted once, however often the change is reapplied.
  return authorizeWrite(id, writeKey).pipe(Effect.andThen(attempt));
};
