-- Apply after v0.32. Safe to run more than once.
CREATE TABLE IF NOT EXISTS federation_remote_profiles (
  public_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  public_key TEXT NOT NULL CHECK (length(public_key) = 43),
  protocol TEXT NOT NULL DEFAULT 'AETHON-FED/0.3',
  verified_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS federation_remote_profiles_updated ON federation_remote_profiles(updated_at DESC);
CREATE TABLE IF NOT EXISTS federation_remote_connections (
  remote_connection_id TEXT PRIMARY KEY,
  initiator_public_id TEXT NOT NULL,
  recipient_public_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REJECTED')) DEFAULT 'PENDING',
  source_event_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (initiator_public_id <> recipient_public_id),
  FOREIGN KEY (initiator_public_id) REFERENCES federation_remote_profiles(public_id),
  FOREIGN KEY (source_event_id) REFERENCES federation_inbox_events(event_id)
);
CREATE INDEX IF NOT EXISTS federation_remote_connections_recipient ON federation_remote_connections(recipient_public_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS federation_remote_connections_initiator ON federation_remote_connections(initiator_public_id,status,updated_at DESC);
