-- v0.39: public encryption-key registry. Private keys are never stored server-side.
CREATE TABLE IF NOT EXISTS entity_federation_encryption_keys (
  public_id TEXT PRIMARY KEY,
  public_jwk TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'P-256-ECDH',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ROTATED','REVOKED')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (public_id) REFERENCES entity_federation_profiles(public_id)
);
CREATE TABLE IF NOT EXISTS federation_remote_encryption_keys (
  public_id TEXT PRIMARY KEY,
  public_jwk TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'P-256-ECDH',
  trust_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (trust_status IN ('UNVERIFIED','PINNED','REVOKED')),
  published_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (public_id) REFERENCES federation_remote_profiles(public_id)
);
CREATE INDEX IF NOT EXISTS federation_remote_encryption_trust ON federation_remote_encryption_keys(trust_status,updated_at DESC);
