CREATE TABLE IF NOT EXISTS ledger_users (
 id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 push_key TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1,
 generation INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
 generation INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_sessions_expiry ON ledger_sessions(expires);
CREATE INDEX IF NOT EXISTS ledger_sessions_user ON ledger_sessions(user_id);
CREATE TABLE IF NOT EXISTS ledger_auth_attempts (
 bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_auth_attempts_expiry ON ledger_auth_attempts(expires);
