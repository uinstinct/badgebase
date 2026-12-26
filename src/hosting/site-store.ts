import { Context, type Effect } from "effect";
import type { Badge, Preset } from "../badges/badge.ts";

/** One numbered version of a Site. */
export interface Version {
  readonly badges: ReadonlyArray<Badge>;
  readonly preset: Preset;
}

export interface SiteRecord extends Version {
  readonly id: string;
  readonly keyHash: string;
  /** Grows with every write, so a writer can tell that someone else got there first. */
  readonly revision: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly published: boolean;
}

export class SiteStore extends Context.Service<
  SiteStore,
  {
    create(id: string, keyHash: string, version: Version, fragment: string): Effect.Effect<void>;
    find(id: string): Effect.Effect<SiteRecord | undefined>;
    /** Stores the version after the current one. False, changing nothing, if `revision` is out of date. */
    save(id: string, revision: number, version: Version, fragment: string): Effect.Effect<boolean>;
    fragment(id: string): Effect.Effect<string | undefined>;
  }
>()("badgebase/SiteStore") {}
