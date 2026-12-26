import { HttpApiBuilder } from "effect/http-api";
import { Api } from "../api/index.ts";

export const HistoryLive = HttpApiBuilder.group(Api, "history", (handlers) => handlers.handleAll({}));
