-- D1 owns visibility, immutable revision history and quota. R2 never serves public URLs.
CREATE TABLE accounts (
  account_id TEXT PRIMARY KEY,
  erased INTEGER NOT NULL DEFAULT 0 CHECK (erased IN (0,1)),
  used_bytes INTEGER NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),
  blob_count INTEGER NOT NULL DEFAULT 0 CHECK (blob_count >= 0),
  manifest_bytes INTEGER NOT NULL DEFAULT 0 CHECK (manifest_bytes >= 0),
  deck_count INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE blobs (
  account_id TEXT NOT NULL REFERENCES accounts,
  hash TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size >= 0),
  object_key TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'staged', 'saved', 'deleting')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, hash)
) STRICT;
CREATE INDEX blobs_gc ON blobs (state, created_at);

-- Reserving a slot consumes quota *before* writing R2, even across concurrent requests.
CREATE TRIGGER reserve_bytes AFTER INSERT ON blobs BEGIN
  UPDATE accounts SET used_bytes = used_bytes + NEW.size, blob_count = blob_count + 1
    WHERE account_id = NEW.account_id;
END;
CREATE TRIGGER release_bytes AFTER DELETE ON blobs BEGIN
  UPDATE accounts SET used_bytes = used_bytes - OLD.size, blob_count = blob_count - 1
    WHERE account_id = OLD.account_id;
END;

CREATE TABLE revisions (
  account_id TEXT NOT NULL REFERENCES accounts,
  deck_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  title TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  files TEXT NOT NULL,
  request_id TEXT NOT NULL,
  metadata_bytes INTEGER NOT NULL,
  PRIMARY KEY (account_id, deck_id, revision),
  UNIQUE (account_id, request_id)
) STRICT;

CREATE TABLE heads (
  account_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (account_id, deck_id),
  FOREIGN KEY (account_id, deck_id, revision) REFERENCES revisions (account_id, deck_id, revision)
) STRICT;

-- Only a successful CAS can publish the head, pin staged files and charge metadata.
CREATE TRIGGER publish_revision AFTER INSERT ON revisions BEGIN
  INSERT INTO heads (account_id, deck_id, revision)
    VALUES (NEW.account_id, NEW.deck_id, NEW.revision)
    ON CONFLICT (account_id, deck_id) DO UPDATE SET revision = excluded.revision;
  UPDATE accounts SET manifest_bytes = manifest_bytes + NEW.metadata_bytes,
      deck_count = deck_count + (NEW.revision = 1)
    WHERE account_id = NEW.account_id;
  UPDATE blobs SET state = 'saved'
    WHERE account_id = NEW.account_id AND state = 'staged'
      AND hash IN (SELECT json_extract(value, '$.sha256') FROM json_each(NEW.files));
END;
