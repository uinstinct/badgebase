import { Context, type Effect } from "effect";

export class FragmentPublisher extends Context.Service<
  FragmentPublisher,
  {
    /** Names where `publish` puts Fragments, so that a change of configuration is noticed. */
    readonly target: string;
    /** Headers a served Fragment needs, so that publishing can find its cached copies. */
    servingHeaders(id: string): Readonly<Record<string, string>>;
    /**
     * Makes a saved Fragment live at every address it is read from. False if it could not be. A Fragment
     * never replaces one of a later revision, however calls overlap or fail.
     */
    publish(id: string, fragment: string, revision: number): Effect.Effect<boolean>;
  }
>()("badgebase/FragmentPublisher") {}
