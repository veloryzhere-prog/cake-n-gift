CREATE TABLE IF NOT EXISTS developer_access_attempts (
  ip_address text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE developer_access_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_developer_access_attempts_locked_until ON developer_access_attempts(locked_until);
