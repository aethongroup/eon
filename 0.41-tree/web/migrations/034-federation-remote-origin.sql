-- v0.34: persist the allowlisted origin of a remote federation peer.
ALTER TABLE federation_remote_profiles ADD COLUMN node_origin TEXT;
