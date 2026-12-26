import { Context, type Effect } from "effect";

export class FragmentPublisher extends Context.Service<
  FragmentPublisher,
  {
    /** Makes a saved Fragment live at every address it is read from. False if it could not be. */
    publish(id: string, fragment: string): Effect.Effect<boolean>;
  }
>()("badgebase/FragmentPublisher") {}

/** Labels the cached copies of one Site's Fragment, so that publishing can purge them. */
export const cacheTag = (id: string) => `site-${id}`;
