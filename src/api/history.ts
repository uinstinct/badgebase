import { HttpApiGroup } from "effect/http-api";

/** Undo and redo. */
export const HistoryGroup = HttpApiGroup.make("history");
