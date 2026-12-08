-- v0.37: persistent outbound federated messages and delivery state.
CREATE TABLE IF NOT EXISTS federation_outgoing_messages (
  message_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  local_entity_id TEXT NOT NULL,
  local_public_id TEXT NOT NULL,
  remote_public_id TEXT NOT NULL,
  remote_origin TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  event_id TEXT NOT NULL UNIQUE,
  delivery_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','DELIVERED','FAILED')),
  created_at INTEGER NOT NULL,
  delivered_at INTEGER
);
CREATE INDEX IF NOT EXISTS federation_outgoing_messages_entity_time
  ON federation_outgoing_messages(owner,local_entity_id,created_at DESC);
