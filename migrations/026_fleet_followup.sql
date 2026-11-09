-- Follow-up additive migration: these tables were added after 025 had already shipped.
CREATE TABLE IF NOT EXISTS fleet_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL,
 vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 insurer text NOT NULL, policy_number text, policy_type text NOT NULL DEFAULT 'comprehensive',
 start_date date, renewal_date date NOT NULL, premium numeric(12,2),
 agent_name text, agent_email text, status text NOT NULL DEFAULT 'active',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fleet_policies_owner_renewal_idx ON fleet_policies(owner_id,renewal_date);
CREATE TABLE IF NOT EXISTS fleet_api_key_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), api_key_id uuid NOT NULL REFERENCES fleet_api_keys(id) ON DELETE CASCADE,
 event text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fleet_api_key_usage_rate_idx ON fleet_api_key_usage(api_key_id,created_at DESC);