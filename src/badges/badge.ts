import { Schema } from "effect";

/** The attributes kept from a Snippet's link and image, by name. A Badge has an image or, without one, text. */
export class Badge extends Schema.Class<Badge>("Badge")({
  id: Schema.String,
  link: Schema.Record(Schema.String, Schema.String),
  image: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  text: Schema.optionalKey(Schema.String),
}) {}

export type NewBadge = Pick<Badge, "link" | "image" | "text">;

export class Rejection extends Schema.Class<Rejection>("Rejection")({
  snippet: Schema.String,
  reason: Schema.String,
}) {}

export const Preset = Schema.Literals(["plain", "muted", "full-colour", "grid", "marquee"]);
export type Preset = typeof Preset.Type;
export const defaultPreset: Preset = "muted";
