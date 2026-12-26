import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Conflict, NoHistory, NotFound, TooManyRequests } from "../sites/errors.ts";
import { SiteState } from "../sites/state.ts";
import { Auth } from "./auth.ts";

const step = <const Name extends "undo" | "redo">(name: Name) =>
  HttpApiEndpoint.post(name, `/sites/:id/${name}`, {
    params: { id: Schema.String },
    success: SiteState,
    error: [NotFound, Conflict, NoHistory, TooManyRequests],
  }).middleware(Auth);

/** Undo and redo. */
export const HistoryGroup = HttpApiGroup.make("history").add(step("undo"), step("redo"));
