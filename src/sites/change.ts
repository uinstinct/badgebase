import { Effect } from "effect";
import { renderFragment } from "../badges/render.ts";
import { FragmentPublisher } from "../hosting/fragment-publisher.ts";
import { type SiteRecord, SiteStore, type Version } from "../hosting/site-store.ts";
import { authorize } from "./authorize.ts";
import { Conflict } from "./errors.ts";
import { toState } from "./state.ts";

/**
 * Saves a new version of a Site and publishes its Fragment. If someone else wrote first, `edit` runs again
 * on their version. An `edit` that returns no `next` changes nothing.
 */
export const change = <A>(
  id: string,
  writeKey: string,
  edit: (site: SiteRecord) => { readonly next?: Version; readonly result: A },
) =>
  Effect.gen(function* () {
    const store = yield* SiteStore;
    const publisher = yield* FragmentPublisher;
    const site = yield* authorize(id, writeKey);
    const { next, result } = edit(site);
    if (!next) {
      return { state: toState(site), result };
    }
    const fragment = renderFragment({ id, ...next });
    if (!(yield* store.save(id, site.revision, next, fragment))) {
      return yield* new Conflict({ message: "The Site kept changing at the same time. Try again." });
    }
    const published = yield* publisher.publish(id, fragment);
    const saved = yield* authorize(id, writeKey);
    return { state: { ...toState(saved), published }, result };
  }).pipe(Effect.retry({ times: 20, while: (error) => error._tag === "Conflict" }));
