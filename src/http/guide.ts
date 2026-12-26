import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { guide } from "./guide-text.ts";

/** `fragmentsUrl` is where Includes read from, if that is not the address the API answers at. */
export const guideRoute = (fragmentsUrl: string | undefined) =>
  HttpRouter.add(
    "GET",
    "/llms.txt",
    HttpServerRequest.HttpServerRequest.pipe(
      Effect.map((request) => {
        const { origin } = new URL((request.source as Request).url);
        return HttpServerResponse.text(guide(origin, fragmentsUrl ?? origin), {
          contentType: "text/plain; charset=utf-8",
        });
      }),
    ),
  );
