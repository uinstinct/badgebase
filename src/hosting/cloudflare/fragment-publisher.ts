import { Effect, Layer } from "effect";
import { FragmentPublisher } from "../fragment-publisher.ts";

// The Worker serves the stored Fragment itself, so saving it is publishing it.
export const CloudflareFragmentPublisher = Layer.succeed(FragmentPublisher, {
  publish: () => Effect.succeed(true),
});
