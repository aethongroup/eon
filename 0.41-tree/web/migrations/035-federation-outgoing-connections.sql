-- v0.35: track connection requests initiated toward remote federation nodes.
CREATE TABLE IF NOT EXISTS federation_outgoing_connections (
  connection_id TEXT PRIMARY KEY,
  initiator_public_id TEXT NOT NULL,
  recipient_public_id TEXT NOT NULL,
  target_origin TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REJECTED')) DEFAULT 'PENDING',
  event_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (initiator_public_id <> recipient_public_id),
  FOREIGN KEY (initiator_public_id) REFERENCES entity_federation_profiles(public_id)
);
CREATE INDEX IF NOT EXISTS federation_outgoing_connections_owner ON federation_outgoing_connections(initiator_public_id,status,updated_at DESC);
