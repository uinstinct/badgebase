import { Effect } from "effect";
import { SiteStore, type Step } from "../hosting/site-store.ts";
import type { SiteKey } from "./authorize.ts";
import { rearrange } from "./change.ts";
import { NoHistory } from "./errors.ts";

// Moving between versions already saved stores nothing new.
const move = (step: Step, message: string) => (key: SiteKey) =>
  rearrange(key, () =>
    Effect.gen(function* () {
      const store = yield* SiteStore;
      const next = yield* store.neighbour(key.id, step);
      if (!next) {
        return yield* new NoHistory({ message });
      }
      return { next, step };
    }),
  );

export const undo = move(-1, "Nothing to undo. `canUndo` in the Site's state says when there is.");
export const redo = move(1, "Nothing to redo. `canRedo` in the Site's state says when there is.");
