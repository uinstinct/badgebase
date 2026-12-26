import { Effect } from "effect";
import type { Preset } from "../badges/badge.ts";
import { change } from "./change.ts";

export const choosePreset = (id: string, writeKey: string, preset: Preset) =>
  change(id, writeKey, (site) =>
    site.preset === preset
      ? { result: undefined }
      : { next: { badges: site.badges, preset }, result: undefined },
  ).pipe(Effect.map(({ state }) => state));
