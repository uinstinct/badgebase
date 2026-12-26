import { Context, type Effect } from "effect";

export class FragmentPublisher extends Context.Service<
  FragmentPublisher,
  {
    /** Makes a saved Fragment live. False if it could not be. */
    publish(id: string, fragment: string): Effect.Effect<boolean>;
  }
>()("badgebase/FragmentPublisher") {}
