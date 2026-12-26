import { Effect } from "effect";
import { SiteStore, type Step } from "../hosting/site-store.ts";
import { change } from "./change.ts";
import { NoHistory } from "./errors.ts";

const move = (step: Step, message: string) => (id: string, writeKey: string) =>
  change(id, writeKey, () =>
    Effect.gen(function* () {
      const store = yield* SiteStore;
      const next = yield* store.neighbour(id, step);
      if (!next) {
        return yield* new NoHistory({ message });
      }
      return { next, step, result: undefined };
    }),
  ).pipe(
    Effect.map(({ state }) => state),
    // Moving between versions already saved stores nothing that could be too large.
    Effect.catchTag("SiteTooLarge", Effect.die),
  );

export const undo = move(-1, "Nothing to undo. `canUndo` in the Site's state says when there is.");
export const redo = move(1, "Nothing to redo. `canRedo` in the Site's state says when there is.");
