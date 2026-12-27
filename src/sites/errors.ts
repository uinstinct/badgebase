import { Schema } from "effect";

export class Unauthorized extends Schema.TaggedError<Unauthorized>()(
  "Unauthorized",
  { message: Schema.String },
  { httpApiStatus: 401 },
) {}

export class NotFound extends Schema.TaggedError<NotFound>()(
  "NotFound",
  { message: Schema.String },
  { httpApiStatus: 404 },
) {}

export class Conflict extends Schema.TaggedError<Conflict>()(
  "Conflict",
  { message: Schema.String },
  { httpApiStatus: 409 },
) {}

export class PasteTooLarge extends Schema.TaggedError<PasteTooLarge>()(
  "PasteTooLarge",
  { message: Schema.String },
  { httpApiStatus: 413 },
) {}

export class NoHistory extends Schema.TaggedError<NoHistory>()(
  "NoHistory",
  { message: Schema.String },
  { httpApiStatus: 409 },
) {}

export const noSuchSite = new NotFound({ message: "No such Site. Check the site ID." });

export class TooManyRequests extends Schema.TaggedError<TooManyRequests>()(
  "TooManyRequests",
  { message: Schema.String },
  { httpApiStatus: 429 },
) {}

export class SiteTooLarge extends Schema.TaggedError<SiteTooLarge>()(
  "SiteTooLarge",
  { message: Schema.String },
  { httpApiStatus: 413 },
) {}
