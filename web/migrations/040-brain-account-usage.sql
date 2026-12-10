-- The shared reservation counter. Existing production counts are preserved.
CREATE TABLE IF NOT EXISTS brain_account_usage (
  day TEXT PRIMARY KEY NOT NULL,
  calls INTEGER NOT NULL CHECK (typeof(calls) = 'integer' AND calls >= 0)
);
