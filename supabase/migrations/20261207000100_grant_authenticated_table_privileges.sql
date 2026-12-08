-- BandTime Cloud Fix — Migration 20261207000100: Grant table & sequence privileges to authenticated
-- PostgreSQL requires both table-level privileges AND RLS policies for authenticated queries.
-- Every table in public has ENABLE + FORCE ROW LEVEL SECURITY, so RLS remains the authoritative
-- per-user / per-band access control gate, while anon remains strictly revoked.

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
