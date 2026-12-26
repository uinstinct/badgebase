import { Context, type Effect } from "effect";

export class FragmentPublisher extends Context.Service<
  FragmentPublisher,
  {
    /** Names where `publish` puts Fragments, so that a change of configuration is noticed. */
    readonly target: string;
    /**
     * Makes a saved Fragment live at every address it is read from. False if it could not be. A Fragment
     * never replaces one of a later revision, however calls overlap or fail.
     */
    publish(id: string, fragment: string, revision: number): Effect.Effect<boolean>;
  }
>()("badgebase/FragmentPublisher") {}

/** Labels the cached copies of one Site's Fragment, so that publishing can purge them. */
export const cacheTag = (id: string) => `site-${id}`;
