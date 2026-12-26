-- `revision` only ever grows and guards writes. `position` is the current version, which undo and redo move.
CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  revision INTEGER NOT NULL,
  position INTEGER NOT NULL,
  fragment TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE versions (
  site_id TEXT NOT NULL REFERENCES sites (id),
  position INTEGER NOT NULL,
  badges TEXT NOT NULL,
  preset TEXT NOT NULL,
  PRIMARY KEY (site_id, position)
);
