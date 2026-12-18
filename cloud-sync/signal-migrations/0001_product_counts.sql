-- A separate PPT_SIGNALS_DB binding. Never run this on the account or billing database.
CREATE TABLE IF NOT EXISTS signal_activity (
  audience TEXT NOT NULL, mark TEXT NOT NULL, last INTEGER NOT NULL,
  PRIMARY KEY (audience,mark)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS signal_expiry ON signal_activity(last,audience);
CREATE TABLE IF NOT EXISTS signal_counts (
  day INTEGER NOT NULL, metric TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (day,metric)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS signal_marks (mark TEXT PRIMARY KEY, day INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS signal_mark_expiry ON signal_marks(day);
