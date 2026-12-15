-- One private bucket, one D1 writer database. Install in one migration batch.
-- NULL means no operator limit; zero explicitly freezes all new R2 objects.
CREATE TABLE r2_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cap_bytes INTEGER CHECK (cap_bytes IS NULL OR cap_bytes BETWEEN 0 AND 9007199254740991),
  reserved_bytes INTEGER NOT NULL CHECK (reserved_bytes >= 0)
) STRICT;

-- Every generation, including in-flight reservations, all revisions, orphan
-- staging and pending purges. Never derive usage from just the current heads.
INSERT INTO r2_budget (id, cap_bytes, reserved_bytes)
  SELECT 1, NULL, COALESCE(SUM(size), 0) FROM blobs;

-- AFTER INSERT skips deduplication conflicts. ABORT rolls back both this
-- reservation and the account charge before the Worker can call R2.put.
CREATE TRIGGER reserve_r2_budget AFTER INSERT ON blobs BEGIN
  SELECT RAISE(ABORT, 'storage unavailable') WHERE NOT EXISTS (
    SELECT 1 FROM r2_budget WHERE id = 1 AND (
      cap_bytes IS NULL OR (reserved_bytes < cap_bytes AND NEW.size <= cap_bytes - reserved_bytes)
    )
  );
  UPDATE r2_budget SET reserved_bytes = reserved_bytes + NEW.size WHERE id = 1;
END;

-- The Worker deletes a row only after R2 confirms deletion of its generation.
-- Failed cleanup continues to consume budget until a successful retry.
CREATE TRIGGER release_r2_budget AFTER DELETE ON blobs BEGIN
  SELECT RAISE(ABORT, 'invalid purge') WHERE OLD.state != 'deleting'
    OR NOT EXISTS (SELECT 1 FROM r2_budget WHERE id = 1);
  UPDATE r2_budget SET reserved_bytes = reserved_bytes - OLD.size WHERE id = 1;
END;

CREATE TRIGGER immutable_r2_size BEFORE UPDATE OF size ON blobs
WHEN NEW.size != OLD.size BEGIN
  SELECT RAISE(ABORT, 'immutable blob size');
END;

CREATE TRIGGER preserve_r2_budget BEFORE DELETE ON r2_budget BEGIN
  SELECT RAISE(ABORT, 'cannot drop storage accounting');
END;
