-- Sour Buy schema v3: live presence + visitor messaging on top of the consent/telemetry tables from 0001.
alter table app.visitor_sessions add column if not exists token_hash text unique;      -- sha256 of the httpOnly visitor cookie
alter table app.visitor_sessions add column if not exists current_path text;           -- redacted path, analytics consent only
alter table app.visitor_sessions add column if not exists current_step text;           -- quote wizard step, analytics consent only
alter table app.visitor_sessions add column if not exists visit_started timestamptz not null default now();
create index if not exists visitor_sessions_seen on app.visitor_sessions (last_seen desc);
create index if not exists visitor_messages_session on app.visitor_messages (session_id, created_at);

alter table app.visitor_sessions enable row level security;
revoke all on all tables in schema app from anon, authenticated;
