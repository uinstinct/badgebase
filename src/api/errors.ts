import { Schema } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

export class InvalidRequest extends Schema.TaggedError<InvalidRequest>()(
  "InvalidRequest",
  { message: Schema.String },
  { httpApiStatus: 400 },
) {}

export class BodyTooLarge extends Schema.TaggedError<BodyTooLarge>()(
  "BodyTooLarge",
  { message: Schema.String },
  { httpApiStatus: 413 },
) {}

export class UnsupportedMediaType extends Schema.TaggedError<UnsupportedMediaType>()(
  "UnsupportedMediaType",
  { message: Schema.String },
  { httpApiStatus: 415 },
) {}

export class InternalError extends Schema.TaggedError<InternalError>()(
  "InternalError",
  { message: Schema.String },
  { httpApiStatus: 500 },
) {}

/** For endpoints that read a body. */
export class RequestBody extends HttpApiMiddleware.Service<RequestBody>()("badgebase/RequestBody", {
  error: [InvalidRequest, BodyTooLarge, UnsupportedMediaType],
}) {}

/** What any endpoint can answer when the service itself fails. */
export class Failures extends HttpApiMiddleware.Service<Failures>()("badgebase/Failures", {
  error: InternalError,
}) {}
