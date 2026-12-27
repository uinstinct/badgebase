import { HttpApi, OpenApi } from "effect/http-api";
import { BadgesGroup } from "./badges.ts";
import { Failures } from "./errors.ts";
import { HistoryGroup } from "./history.ts";
import { PresetGroup } from "./preset.ts";
import { PublishingGroup } from "./publishing.ts";
import { SitesGroup } from "./sites.ts";

export const Api = HttpApi.make("badgebase")
  .add(SitesGroup, BadgesGroup, HistoryGroup, PresetGroup, PublishingGroup)
  .middleware(Failures)
  .annotate(OpenApi.Title, "Badgebase");
