import { Effect } from "effect";
import { Badge } from "../badges/badge.ts";
import { parseSnippets } from "../badges/parse.ts";
import { change } from "./change.ts";

export const addSnippets = (id: string, writeKey: string, paste: string) =>
  Effect.suspend(() => {
    const parsed = parseSnippets(paste);
    return change(id, writeKey, (site) => {
      const added = parsed.badges.map((badge) => new Badge({ id: crypto.randomUUID(), ...badge }));
      const unchanged: Array<Badge> = [];
      return {
        next: { badges: [...site.badges, ...added], preset: site.preset },
        result: { added, unchanged, rejected: parsed.rejected },
      };
    }).pipe(Effect.map(({ state, result }) => ({ ...state, ...result })));
  });
