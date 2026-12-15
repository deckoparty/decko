-- A day-scoped keyed digest, never a stable account identifier. One row per
-- consenting PPT account per KST day; no exact time, device ID, or user content.
CREATE TABLE ppt_usage_day (
  day TEXT NOT NULL CHECK (length(day) = 10),
  daily_subject TEXT NOT NULL CHECK (length(daily_subject) = 64),
  platform TEXT NOT NULL CHECK (platform IN ('macos','windows','linux','other')),
  version TEXT NOT NULL CHECK (length(version) BETWEEN 1 AND 11),
  PRIMARY KEY (day,daily_subject)
) STRICT, WITHOUT ROWID;

-- Marks days a consenting account successfully contributed. This is kept
-- when their row is removed, distinguishing an observed zero from unknown.
CREATE TABLE ppt_usage_observed (
  day TEXT PRIMARY KEY CHECK (length(day) = 10)
) STRICT, WITHOUT ROWID;
