import { ByteSize, Effect, Layer } from "effect";
import { HttpIncomingMessage, HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";
import { Failures, InvalidRequest, RequestBody } from "../api/errors.ts";

export const RequestBodyLive = HttpApiMiddleware.layerSchemaErrorTransform(RequestBody, (error) =>
  Effect.fail(
    new InvalidRequest({
      // The reason can quote what was sent, which may be large.
      message: `Invalid request body: ${error.cause.message.slice(0, 500)}. Send JSON as /openapi.json describes.`,
    }),
  ),
);

// Only declares the response: `explain` writes it.
export const FailuresLive = Layer.succeed(Failures, (httpEffect) => httpEffect);

// A paste is limited to 1 MB, and escaping it as JSON can make it several times longer.
export const BodyLimit = HttpRouter.middleware(
  (httpEffect) => Effect.provideService(httpEffect, HttpIncomingMessage.MaxBodySize, ByteSize.mebibytes(8)),
  { global: true },
);

export const UnknownRoute = HttpRouter.add(
  "*",
  "/*",
  HttpServerResponse.jsonUnsafe(
    {
      _tag: "NotFound",
      message: "No such route. Read the guide at /llms.txt, or /openapi.json for every operation.",
    },
    { status: 404 },
  ),
);

const frameworkErrors: Record<number, readonly [tag: string, message: string]> = {
  413: ["BodyTooLarge", "The request body is over 8 MB. Send the Snippets in smaller parts."],
  415: ["UnsupportedMediaType", "Send the body as JSON, with `Content-Type: application/json`."],
  500: ["InternalError", "Something went wrong here. Wait a moment, read the Site, then try again."],
};

/** Gives the errors that the framework answers without explanation the same shape as our own. */
export const explain = (response: Response) => {
  if (response.status === 429) {
    response.headers.set("retry-after", "60");
  }
  const known = frameworkErrors[response.status];
  if (!known || response.headers.get("content-type")?.startsWith("application/json")) {
    return response;
  }
  const [tag, message] = known;
  return Response.json({ _tag: tag, message }, { status: response.status });
};
