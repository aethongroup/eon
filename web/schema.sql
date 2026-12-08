CREATE TABLE IF NOT EXISTS kv (owner TEXT NOT NULL, k TEXT NOT NULL, upd INTEGER NOT NULL, v TEXT, PRIMARY KEY (owner, k));
CREATE TABLE IF NOT EXISTS usage (k TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, day));
CREATE TABLE IF NOT EXISTS apikeys (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, label TEXT, prefix TEXT, created INTEGER, last INTEGER);
CREATE INDEX IF NOT EXISTS apikeys_owner ON apikeys(owner);
CREATE TABLE IF NOT EXISTS market (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT, purpose TEXT, traits TEXT, skills TEXT, goals TEXT, author TEXT, created INTEGER, installs INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS market_owner ON market(owner);

-- Entity-to-entity relationship graph (v0.22)
CREATE TABLE IF NOT EXISTS entity_relations (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','BLOCKED')),
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (source_id <> target_id),
  UNIQUE(owner, source_id, target_id, relation_type)
);
CREATE INDEX IF NOT EXISTS entity_relations_owner_updated ON entity_relations(owner, updated_at DESC);
CREATE INDEX IF NOT EXISTS entity_relations_target_status ON entity_relations(owner, target_id, status);


-- Entity direct messages (v0.24)
CREATE TABLE IF NOT EXISTS entity_messages (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS entity_messages_owner_pair_time
  ON entity_messages(owner, sender_id, recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS entity_messages_owner_recipient_unread
  ON entity_messages(owner, recipient_id, read_at, created_at DESC);

-- Peer reputation feedback (v0.26). Scores are explicit peer feedback, not an AI judgement.
CREATE TABLE IF NOT EXISTS entity_reputation (
  owner TEXT NOT NULL,
  rater_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (rater_id <> subject_id),
  PRIMARY KEY (owner, rater_id, subject_id)
);
CREATE INDEX IF NOT EXISTS entity_reputation_subject ON entity_reputation(owner, subject_id);

-- Governance reports and human-reviewed appeals (v0.27)
CREATE TABLE IF NOT EXISTS entity_governance_reports (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('spam','harassment','impersonation','unsafe_behavior','fraud','other')),
  details TEXT NOT NULL CHECK (length(details) BETWEEN 10 AND 1500),
  status TEXT NOT NULL CHECK (status IN ('OPEN','UNDER_REVIEW','RESOLVED','DISMISSED')) DEFAULT 'OPEN',
  resolution TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (reporter_id <> subject_id)
);
CREATE INDEX IF NOT EXISTS entity_governance_reports_owner_status ON entity_governance_reports(owner, status, created_at DESC);
CREATE INDEX IF NOT EXISTS entity_governance_reports_subject ON entity_governance_reports(owner, subject_id, created_at DESC);
CREATE TABLE IF NOT EXISTS entity_governance_appeals (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  report_id TEXT NOT NULL,
  appellant_id TEXT NOT NULL,
  details TEXT NOT NULL CHECK (length(details) BETWEEN 10 AND 1500),
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REJECTED')) DEFAULT 'PENDING',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(owner, report_id)
);
CREATE INDEX IF NOT EXISTS entity_governance_appeals_owner_status ON entity_governance_appeals(owner, status, created_at DESC);

-- Opt-in public federation directory (v0.28). Only explicitly published identity fields are exposed.
CREATE TABLE IF NOT EXISTS entity_federation_profiles (
  owner TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  public_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  public_key TEXT NOT NULL CHECK (length(public_key) BETWEEN 1 AND 512),
  protocol TEXT NOT NULL DEFAULT 'AETHON-FED/0.1',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(owner, entity_id)
);
CREATE INDEX IF NOT EXISTS entity_federation_active ON entity_federation_profiles(active, updated_at DESC);

-- v0.29: one-time proof-of-possession challenges and verified public-key records.
CREATE TABLE IF NOT EXISTS entity_federation_challenges (
  challenge_id TEXT PRIMARY KEY,
  public_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(public_id) REFERENCES entity_federation_profiles(public_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS entity_federation_challenges_expiry ON entity_federation_challenges(expires_at);
CREATE TABLE IF NOT EXISTS entity_federation_verifications (
  public_id TEXT PRIMARY KEY,
  verified_at INTEGER NOT NULL,
  key_fingerprint TEXT NOT NULL,
  FOREIGN KEY(public_id) REFERENCES entity_federation_profiles(public_id) ON DELETE CASCADE
);

-- v0.30: opt-in connection requests between independently owned public identities.
-- This table operates within a shared federation directory/database; it does not
-- by itself provide transport between separately deployed federation servers.
CREATE TABLE IF NOT EXISTS entity_federation_connections (
  connection_id TEXT PRIMARY KEY,
  initiator_public_id TEXT NOT NULL,
  recipient_public_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CANCELLED')) DEFAULT 'PENDING',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (initiator_public_id <> recipient_public_id),
  UNIQUE (initiator_public_id, recipient_public_id),
  FOREIGN KEY (initiator_public_id) REFERENCES entity_federation_profiles(public_id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_public_id) REFERENCES entity_federation_profiles(public_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS entity_federation_connections_recipient_status
  ON entity_federation_connections(recipient_public_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS entity_federation_connections_initiator_status
  ON entity_federation_connections(initiator_public_id, status, updated_at DESC);

-- v0.31: signed cross-server federation inbox. Events are queued for explicit
-- application by a later policy/worker; receiving a valid event never mutates
-- identity or connection state by itself.
CREATE TABLE IF NOT EXISTS federation_inbox_nonces (
  sender_public_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (sender_public_id, nonce)
);
CREATE INDEX IF NOT EXISTS federation_inbox_nonces_expiry ON federation_inbox_nonces(expires_at);
CREATE TABLE IF NOT EXISTS federation_inbox_events (
  event_id TEXT PRIMARY KEY,
  sender_public_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('connection.requested','connection.accepted','connection.rejected','profile.updated','message.created')),
  payload TEXT NOT NULL CHECK (length(payload) <= 4096),
  received_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSED','REJECTED')),
  processed_at INTEGER,
  result TEXT
);
CREATE INDEX IF NOT EXISTS federation_inbox_events_status_time ON federation_inbox_events(status, received_at DESC);

-- v0.32: outbound cross-server delivery queue with bounded retries and receipts.
CREATE TABLE IF NOT EXISTS federation_outbox (
  delivery_id TEXT PRIMARY KEY,
  sender_public_id TEXT NOT NULL,
  target_origin TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  envelope TEXT NOT NULL CHECK (length(envelope) <= 12288),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','SENDING','RETRY','DELIVERED','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 8),
  next_attempt_at INTEGER NOT NULL,
  last_status INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  delivered_at INTEGER
);
CREATE INDEX IF NOT EXISTS federation_outbox_due ON federation_outbox(status,next_attempt_at,created_at);
CREATE INDEX IF NOT EXISTS federation_outbox_sender ON federation_outbox(sender_public_id,created_at DESC);

-- v0.33: materialized remote identities and cross-server connection state.
-- These records are created only after a signed inbox event passes processing policy.
CREATE TABLE IF NOT EXISTS federation_remote_profiles (
  public_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  public_key TEXT NOT NULL CHECK (length(public_key) = 43),
  protocol TEXT NOT NULL DEFAULT 'AETHON-FED/0.3',
  node_origin TEXT,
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


-- v0.35 federation outgoing connection tracking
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


-- v0.36: accepted cross-node messages. Bodies are transported over HTTPS and
-- authenticated by the federation envelope; this table is not E2E encrypted.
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


-- v0.37 outbound cross-node message tracking.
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
