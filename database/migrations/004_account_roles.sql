ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('customer', 'admin', 'employee', 'delivery'));

CREATE INDEX IF NOT EXISTS users_role_created_idx ON users (role, created_at DESC);
