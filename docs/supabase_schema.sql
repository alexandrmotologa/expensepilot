-- Isolated schema and tables for ExpensePilot on shared or dedicated Supabase Postgres.
-- Run once via Supabase SQL Editor or migration, then configure environment variables:
--   SUPABASE_URL, SUPABASE_API_KEY, EXPENSEPILOT_SERVER_DB_SECRET

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS expensepilot_internal;
REVOKE ALL ON SCHEMA expensepilot_internal FROM PUBLIC;
GRANT USAGE ON SCHEMA expensepilot_internal TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS expensepilot_internal.app_config (
  key text PRIMARY KEY,
  secret_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE expensepilot_internal.app_config FROM PUBLIC, anon, authenticated;
ALTER TABLE expensepilot_internal.app_config ENABLE ROW LEVEL SECURITY;

-- Populate server secret hash (lowercase hex SHA-256 of EXPENSEPILOT_SERVER_DB_SECRET):
-- INSERT INTO expensepilot_internal.app_config (key, secret_hash)
-- VALUES ('server_secret', '<SHA256_OF_EXPENSEPILOT_SERVER_DB_SECRET>')
-- ON CONFLICT (key) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, updated_at = now();

CREATE OR REPLACE FUNCTION expensepilot_internal.verify_server_secret()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  provided text;
  expected_hash text;
BEGIN
  provided := coalesce(current_setting('request.headers', true)::jsonb ->> 'x-expensepilot-server-secret', '');
  IF provided = '' THEN
    RETURN false;
  END IF;
  SELECT secret_hash INTO expected_hash
  FROM expensepilot_internal.app_config
  WHERE key = 'server_secret'
  LIMIT 1;
  IF expected_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN encode(extensions.digest(convert_to(provided, 'UTF8'), 'sha256'), 'hex') = expected_hash;
END;
$$;

REVOKE ALL ON FUNCTION expensepilot_internal.verify_server_secret() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expensepilot_internal.verify_server_secret() TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.expensepilot_workspaces (
  id text PRIMARY KEY,
  version int NOT NULL DEFAULT 1,
  policy jsonb NOT NULL,
  metrics jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expensepilot_employees (
  workspace_id text NOT NULL REFERENCES public.expensepilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  department text NOT NULL,
  cost_center text NOT NULL,
  default_country text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.expensepilot_claims (
  workspace_id text NOT NULL REFERENCES public.expensepilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  employee_id text NOT NULL,
  employee_name text NOT NULL,
  department text NOT NULL,
  trip_title text NOT NULL,
  destination_country text NOT NULL,
  trip_start text NOT NULL,
  trip_end text NOT NULL,
  merchant text NOT NULL,
  receipt_date text NOT NULL,
  receipt_hash text NOT NULL,
  original_currency text NOT NULL,
  original_total numeric(12, 2) NOT NULL,
  total_eur numeric(12, 2) NOT NULL,
  compliant_eur numeric(12, 2) NOT NULL,
  deducted_eur numeric(12, 2) NOT NULL,
  per_diem_cap_eur numeric(12, 2) NOT NULL,
  meals_claimed_eur numeric(12, 2) NOT NULL,
  approved_eur numeric(12, 2),
  vat_number_present boolean NOT NULL DEFAULT true,
  line_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  verdict text NOT NULL,
  status text NOT NULL,
  notes text NOT NULL DEFAULT '',
  submitted_via text NOT NULL DEFAULT 'manual',
  ai_engine text NOT NULL DEFAULT 'deterministic-fallback',
  decided_by text,
  decided_at text,
  decision_note text,
  created_at text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.expensepilot_audit_log (
  workspace_id text NOT NULL REFERENCES public.expensepilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  timestamp text NOT NULL,
  actor text NOT NULL,
  actor_name text NOT NULL,
  workflow text NOT NULL,
  summary text NOT NULL,
  minutes_saved int NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.expensepilot_outbox (
  workspace_id text NOT NULL REFERENCES public.expensepilot_workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  timestamp text NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  subject text NOT NULL,
  body_preview text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  delivery_status text NOT NULL,
  workflow text NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS public.expensepilot_rate_limits (
  key text PRIMARY KEY,
  window_hits bigint[] NOT NULL DEFAULT '{}'::bigint[],
  day_key text NOT NULL,
  day_count int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.expensepilot_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expensepilot_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expensepilot_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expensepilot_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expensepilot_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expensepilot_rate_limits ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_workspaces TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_employees TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_claims TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_audit_log TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_outbox TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expensepilot_rate_limits TO anon, authenticated, service_role;

CREATE POLICY expensepilot_workspaces_server_only ON public.expensepilot_workspaces
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());

CREATE POLICY expensepilot_employees_server_only ON public.expensepilot_employees
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());

CREATE POLICY expensepilot_claims_server_only ON public.expensepilot_claims
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());

CREATE POLICY expensepilot_audit_server_only ON public.expensepilot_audit_log
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());

CREATE POLICY expensepilot_outbox_server_only ON public.expensepilot_outbox
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());

CREATE POLICY expensepilot_rate_limits_server_only ON public.expensepilot_rate_limits
  FOR ALL TO anon, authenticated
  USING (expensepilot_internal.verify_server_secret())
  WITH CHECK (expensepilot_internal.verify_server_secret());
