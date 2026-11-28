-- Admin role and audit trail. Existing rows become ordinary users.
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));

CREATE INDEX IF NOT EXISTS ix_users_role ON users(role);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL CHECK (result IN ('success', 'failure')),
  ip TEXT,
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_admin_audit_created
  ON admin_audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS ix_admin_audit_admin
  ON admin_audit_logs(admin_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_admin_audit_action
  ON admin_audit_logs(action, created_at DESC);

-- Admin list/dashboard queries scan by creation time and model.
CREATE INDEX IF NOT EXISTS ix_ai_usage_created ON ai_usage(created_at DESC);
CREATE INDEX IF NOT EXISTS ix_ai_usage_model ON ai_usage(model, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_readings_created ON readings(created_at DESC);
