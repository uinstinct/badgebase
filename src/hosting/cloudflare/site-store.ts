import { env } from "cloudflare:workers";
import { Effect, Layer, Schema } from "effect";
import { Badge, Preset } from "../../badges/badge.ts";
import { SiteTooLarge } from "../../sites/errors.ts";
import { SiteStore } from "../site-store.ts";

const Badges = Schema.fromJsonString(Schema.Array(Badge));
const encodeBadges = Schema.encodeSync(Badges);
const decodeBadges = Schema.decodeUnknownSync(Badges);
const decodePreset = Schema.decodeUnknownSync(Preset);

// D1 allows 2,000,000 bytes in a row (https://developers.cloudflare.com/d1/platform/limits/). The Badges and
// the Fragment are each one row's bulk; the rest is room for its other columns. Local D1 doesn't enforce it.
const rowRoom = 1_999_000;
const tooLarge = (text: string) => new TextEncoder().encode(text).byteLength > rowRoom;

interface Row {
  readonly key_hash: string;
  readonly revision: number;
  readonly published_to: string | null;
  readonly badges: string;
  readonly preset: string;
  readonly can_undo: number;
  readonly can_redo: number;
}

const neighbour = (step: string) =>
  `EXISTS (SELECT 1 FROM versions WHERE site_id = s.id AND position = s.position ${step})`;

const findSite = `SELECT s.key_hash, s.revision, s.published_to, v.badges, v.preset,
  ${neighbour("- 1")} AS can_undo, ${neighbour("+ 1")} AS can_redo
  FROM sites s JOIN versions v ON v.site_id = s.id AND v.position = s.position WHERE s.id = ?1`;

// The versions a new change makes unreachable: those ahead of the current one, and those that would be
// more than 50 changes behind the new one.
const discardVersions = `DELETE FROM versions WHERE site_id = ?1 AND EXISTS (SELECT 1 FROM sites s
  WHERE s.id = ?1 AND s.revision = ?2
  AND (versions.position > s.position OR versions.position < s.position - 49))`;

export const D1SiteStore = Layer.succeed(SiteStore, {
  create: (id, keyHash, { badges, preset }, fragment) =>
    Effect.promise(async () => {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO sites (id, key_hash, revision, position, fragment) VALUES (?1, ?2, 0, 0, ?3)",
        ).bind(id, keyHash, fragment),
        env.DB.prepare("INSERT INTO versions VALUES (?1, 0, ?2, ?3)").bind(id, encodeBadges(badges), preset),
      ]);
    }),

  find: (id) =>
    Effect.promise(async () => {
      const row = await env.DB.prepare(findSite).bind(id).first<Row>();
      return row
        ? {
            id,
            keyHash: row.key_hash,
            revision: row.revision,
            badges: decodeBadges(row.badges),
            preset: decodePreset(row.preset),
            canUndo: row.can_undo === 1,
            canRedo: row.can_redo === 1,
            publishedTo: row.published_to,
          }
        : undefined;
    }),

  // D1 runs a batch as one transaction. Every statement is guarded by the revision the caller read,
  // and the one that changes it goes last.
  save: (id, revision, { badges, preset }, fragment) =>
    Effect.suspend(() => {
      const encoded = encodeBadges(badges);
      if (tooLarge(encoded) || tooLarge(fragment)) {
        return Effect.fail(
          new SiteTooLarge({
            message:
              "This Site would be too large to store, so nothing changed. Remove some Badges, or add them to another Site.",
          }),
        );
      }
      return Effect.promise(async () => {
        const [, , update] = await env.DB.batch([
          env.DB.prepare(discardVersions).bind(id, revision),
          env.DB.prepare(
            "INSERT INTO versions SELECT id, position + 1, ?3, ?4 FROM sites WHERE id = ?1 AND revision = ?2",
          ).bind(id, revision, encoded, preset),
          env.DB.prepare(
            "UPDATE sites SET position = position + 1, revision = revision + 1, fragment = ?3, published_to = NULL WHERE id = ?1 AND revision = ?2",
          ).bind(id, revision, fragment),
        ]);
        return update?.meta.changes === 1;
      });
    }),

  neighbour: (id, step) =>
    Effect.promise(async () => {
      const row = await env.DB.prepare(
        "SELECT v.badges, v.preset FROM sites s JOIN versions v ON v.site_id = s.id AND v.position = s.position + ?2 WHERE s.id = ?1",
      )
        .bind(id, step)
        .first<Pick<Row, "badges" | "preset">>();
      return row ? { badges: decodeBadges(row.badges), preset: decodePreset(row.preset) } : undefined;
    }),

  move: (id, revision, step, fragment) =>
    Effect.promise(async () => {
      const update = await env.DB.prepare(
        "UPDATE sites SET position = position + ?3, revision = revision + 1, fragment = ?4, published_to = NULL WHERE id = ?1 AND revision = ?2",
      )
        .bind(id, revision, step, fragment)
        .run();
      return update.meta.changes === 1;
    }),

  fragment: (id) =>
    Effect.promise(async () => {
      const row = await env.DB.prepare("SELECT fragment, revision FROM sites WHERE id = ?1")
        .bind(id)
        .first<{ fragment: string; revision: number }>();
      return row ?? undefined;
    }),

  setPublished: (id, publishedTo, revision) =>
    Effect.promise(async () => {
      await env.DB.prepare("UPDATE sites SET published_to = ?2 WHERE id = ?1 AND revision = ?3")
        .bind(id, publishedTo, revision)
        .run();
    }),

  unpublished: (target, limit) =>
    Effect.promise(async () => {
      const { results } = await env.DB.prepare(
        "SELECT id FROM sites WHERE published_to IS NOT ?1 ORDER BY random() LIMIT ?2",
      )
        .bind(target, limit)
        .all<{ id: string }>();
      return results.map(({ id }) => id);
    }),
});
