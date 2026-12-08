-- v0.36: permit the new message.created event while preserving existing inbox data.
-- SQLite requires a table rebuild to extend the existing event_type CHECK.
-- Defer FK validation until commit so dependent rows remain valid after the table is recreated.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE federation_inbox_events_v036 (
  event_id TEXT PRIMARY KEY,
  sender_public_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('connection.requested','connection.accepted','connection.rejected','profile.updated','message.created')),
  payload TEXT NOT NULL CHECK (length(payload) <= 4096),
  received_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSED','REJECTED')),
  processed_at INTEGER,
  result TEXT
);
INSERT INTO federation_inbox_events_v036 (event_id,sender_public_id,event_type,payload,received_at,status,processed_at,result)
SELECT event_id,sender_public_id,event_type,payload,received_at,status,processed_at,result FROM federation_inbox_events;
DROP TABLE federation_inbox_events;
ALTER TABLE federation_inbox_events_v036 RENAME TO federation_inbox_events;
CREATE INDEX IF NOT EXISTS federation_inbox_events_status_time ON federation_inbox_events(status, received_at DESC);

-- Bodies are transported over HTTPS and authenticated by the federation envelope;
-- this is not end-to-end encryption.
CREATE TABLE IF NOT EXISTS federation_messages (
  message_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  local_entity_id TEXT NOT NULL,
  remote_public_id TEXT NOT NULL,
  remote_origin TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('INBOUND','OUTBOUND')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  source_event_id TEXT UNIQUE NOT NULL,
  FOREIGN KEY (source_event_id) REFERENCES federation_inbox_events(event_id)
);
CREATE INDEX IF NOT EXISTS federation_messages_entity_time
  ON federation_messages(owner,local_entity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS federation_messages_unread
  ON federation_messages(owner,local_entity_id,read_at,created_at DESC);
