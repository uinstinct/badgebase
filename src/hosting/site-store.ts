import { Context, type Effect } from "effect";
import type { Badge, Preset } from "../badges/badge.ts";
import type { SiteTooLarge } from "../sites/errors.ts";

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
  /** The publisher target the current revision is live at, or null if it has not been published. */
  readonly publishedTo: string | null;
}

/** One version back, or one forward. */
export type Step = -1 | 1;

export class SiteStore extends Context.Service<
  SiteStore,
  {
    create(id: string, keyHash: string, version: Version, fragment: string): Effect.Effect<void>;
    find(id: string): Effect.Effect<SiteRecord | undefined>;
    /**
     * Stores the version after the current one, as not yet published, discarding any ahead of it and any
     * more than 50 changes back. False, changing nothing, if `revision` is out of date. Fails, changing
     * nothing, if the Site is too large to store.
     */
    save(
      id: string,
      revision: number,
      version: Version,
      fragment: string,
    ): Effect.Effect<boolean, SiteTooLarge>;
    /** The version `step` away from the current one, if there is one. */
    neighbour(id: string, step: Step): Effect.Effect<Version | undefined>;
    /** Makes that version current, as not yet published. False, changing nothing, if `revision` is out of date. */
    move(id: string, revision: number, step: Step, fragment: string): Effect.Effect<boolean>;
    /** The last saved Fragment, and the revision it belongs to. */
    fragment(id: string): Effect.Effect<{ readonly fragment: string; readonly revision: number } | undefined>;
    /** Records where `revision` is live, or null. Does nothing if something has been written since. */
    setPublished(id: string, publishedTo: string | null, revision: number): Effect.Effect<void>;
    /** Up to `limit` Sites, chosen at random, whose current version is not live at `target`. */
    unpublished(target: string, limit: number): Effect.Effect<ReadonlyArray<string>>;
  }
>()("badgebase/SiteStore") {}
