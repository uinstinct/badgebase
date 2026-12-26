import { Schema } from "effect";
import { Badge, Preset } from "../badges/badge.ts";
import type { SiteRecord } from "../hosting/site-store.ts";

/** What every operation on an existing Site returns. */
export const siteStateFields = {
  id: Schema.String,
  badges: Schema.Array(Badge),
  preset: Preset,
  canUndo: Schema.Boolean,
  canRedo: Schema.Boolean,
  published: Schema.Boolean,
};

export const SiteState = Schema.Struct(siteStateFields);
export type SiteState = typeof SiteState.Type;

/** `target` is where the publisher puts Fragments now. */
export const toState = (
  { id, badges, preset, canUndo, canRedo, publishedTo }: SiteRecord,
  target: string,
): SiteState => ({
  id,
  badges,
  preset,
  canUndo,
  canRedo,
  published: publishedTo === target,
});
