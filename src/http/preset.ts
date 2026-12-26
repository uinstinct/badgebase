import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";

export const PresetLive = HttpApiBuilder.group(Api, "preset", (handlers) => handlers.handleAll({}));
