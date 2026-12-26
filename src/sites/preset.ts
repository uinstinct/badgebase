import type { Preset } from "../badges/badge.ts";
import type { SiteKey } from "./authorize.ts";
import { changeSite } from "./change.ts";

export const choosePreset = (key: SiteKey, preset: Preset) =>
  changeSite(key, (site) => (site.preset === preset ? {} : { next: { badges: site.badges, preset } }));
