PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  account_type TEXT NOT NULL CHECK (account_type IN ('guest', 'registered')),
  email TEXT COLLATE NOCASE,
  password_hash TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email
  ON users(email) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent_hash TEXT
);

CREATE INDEX IF NOT EXISTS ix_auth_sessions_user
  ON auth_sessions(user_id);

CREATE INDEX IF NOT EXISTS ix_auth_sessions_expiry
  ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS readings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_legacy_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('single', 'multi', 'spread', 'daily')),
  spread_id TEXT NOT NULL,
  spread_name TEXT NOT NULL,
  question TEXT NOT NULL DEFAULT '',
  interpretation TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('draft', 'completed', 'deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS ix_readings_user_created
  ON readings(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS ux_readings_legacy
  ON readings(user_id, client_legacy_id) WHERE client_legacy_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS reading_cards (
  id TEXT PRIMARY KEY,
  reading_id TEXT NOT NULL REFERENCES readings(id) ON DELETE CASCADE,
  position_index INTEGER NOT NULL,
  position_key TEXT NOT NULL DEFAULT '',
  position_name TEXT NOT NULL,
  position_desc TEXT NOT NULL DEFAULT '',
  card_id INTEGER NOT NULL,
  card_name_snapshot TEXT NOT NULL,
  orientation TEXT NOT NULL CHECK (orientation IN ('正位', '逆位')),
  meaning_snapshot TEXT NOT NULL,
  element_snapshot TEXT NOT NULL DEFAULT '',
  planet_snapshot TEXT NOT NULL DEFAULT '',
  UNIQUE (reading_id, position_index)
);

CREATE INDEX IF NOT EXISTS ix_reading_cards_reading
  ON reading_cards(reading_id);

CREATE TABLE IF NOT EXISTS ai_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_id TEXT NOT NULL REFERENCES readings(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  depth TEXT NOT NULL CHECK (depth IN ('simple', 'standard', 'complex')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled', 'failed')),
  prompt_version TEXT NOT NULL,
  last_verdict TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS ix_ai_sessions_user
  ON ai_sessions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_ai_sessions_reading
  ON ai_sessions(reading_id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_sessions_active
  ON ai_sessions(reading_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS ai_messages (
  id TEXT PRIMARY KEY,
  ai_session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant')),
  content TEXT NOT NULL,
  token_count INTEGER,
  status TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'partial', 'failed')),
  created_at TEXT NOT NULL,
  UNIQUE (ai_session_id, sequence)
);

CREATE INDEX IF NOT EXISTS ix_ai_messages_session
  ON ai_messages(ai_session_id, sequence);

CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_id TEXT REFERENCES readings(id) ON DELETE SET NULL,
  ai_session_id TEXT REFERENCES ai_sessions(id) ON DELETE SET NULL,
  request_id TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error_code TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_ai_usage_user_created
  ON ai_usage(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS daily_draws (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  timezone TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  orientation TEXT NOT NULL CHECK (orientation IN ('正位', '逆位')),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, local_date)
);

CREATE TABLE IF NOT EXISTS draw_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spread_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('single', 'multi', 'spread')),
  slots_json TEXT NOT NULL,
  picks_json TEXT NOT NULL DEFAULT '[]',
  required_picks INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_draw_sessions_user
  ON draw_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (key, user_id, scope)
);
