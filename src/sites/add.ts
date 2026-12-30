import { Effect } from "effect";
import { Badge, type NewBadge } from "../badges/badge.ts";
import { parseSnippets } from "../badges/parse.ts";
import type { SiteKey } from "./authorize.ts";
import { change } from "./change.ts";
import { PasteTooLarge } from "./errors.ts";

const pasteLimit = 1_048_576;

/** What makes two Badges the same: where they link to, and what they show. */
const identity = ({ link, image, text }: NewBadge) => JSON.stringify([link["href"], image?.["src"], text]);

export const addSnippets = (key: SiteKey, paste: string) =>
  Effect.gen(function* () {
    // Run by `change` only once the Write Key and the write limit have passed, and once if reapplied.
    const parse = yield* Effect.cached(
      Effect.suspend(() =>
        new TextEncoder().encode(paste).byteLength > pasteLimit
          ? Effect.fail(
              new PasteTooLarge({
                message: "One paste is limited to 1 MB. Send the Snippets in smaller parts.",
              }),
            )
          : Effect.sync(() => parseSnippets(paste)),
      ),
    );
    return yield* change(key, (site) =>
      Effect.map(parse, (parsed) => {
        const known = new Map(site.badges.map((badge) => [identity(badge), badge]));
        const added: Array<Badge> = [];
        const unchanged: Array<Badge> = [];
        for (const pasted of parsed.badges) {
          const existing = known.get(identity(pasted));
          if (existing) {
            unchanged.push(existing);
          } else {
            const badge = new Badge({ id: crypto.randomUUID(), ...pasted });
            known.set(identity(badge), badge);
            added.push(badge);
          }
        }
        const result = { added, unchanged, rejected: parsed.rejected };
        return added.length === 0
          ? { result }
          : { next: { badges: [...site.badges, ...added], preset: site.preset }, result };
      }),
    ).pipe(Effect.map(({ state, result }) => ({ ...state, ...result })));
  });
