-- AutoIntel performance indexes, queued fleet tasks and privacy-limited browser performance samples.
CREATE INDEX IF NOT EXISTS vehicles_owner_created_id_idx ON vehicles(owner_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS vehicle_logs_owner_vehicle_date_idx ON vehicle_logs(owner_id,vehicle_id,log_date DESC,id DESC);
CREATE INDEX IF NOT EXISTS documents_owner_created_idx ON documents(owner_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS challans_owner_status_issued_idx ON challans(owner_id,status,issued_on DESC);
CREATE INDEX IF NOT EXISTS fleet_work_orders_owner_status_due_idx ON fleet_work_orders(owner_id,status,due_date);
CREATE INDEX IF NOT EXISTS fleet_inspections_owner_result_date_idx ON fleet_inspections(owner_id,result,inspected_at DESC);
CREATE INDEX IF NOT EXISTS fleet_expenses_owner_date_category_idx ON fleet_expenses(owner_id,occurred_on DESC,category);
CREATE INDEX IF NOT EXISTS fleet_shipments_owner_created_idx ON fleet_shipments(owner_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS fleet_notifications_user_created_idx ON fleet_notifications(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS fleet_telemetry_owner_vehicle_event_idx ON fleet_telemetry(owner_id,vehicle_id,event_at DESC);

CREATE TABLE IF NOT EXISTS fleet_background_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL,
 job_type text NOT NULL,
 payload jsonb NOT NULL DEFAULT '{}'::jsonb,
 status text NOT NULL DEFAULT 'queued',
 attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(),
 locked_at timestamptz,
 completed_at timestamptz,
 result jsonb,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(status IN ('queued','running','completed','failed'))
);
CREATE INDEX IF NOT EXISTS fleet_jobs_claim_idx ON fleet_background_jobs(status,available_at,created_at);
CREATE INDEX IF NOT EXISTS fleet_jobs_owner_created_idx ON fleet_background_jobs(owner_id,created_at DESC);

CREATE TABLE IF NOT EXISTS fleet_performance_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL,
 route text NOT NULL,
 trace_id text NOT NULL,
 load_ms integer,
 dom_interactive_ms integer,
 lcp_ms integer,
 cls numeric(8,4),
 interaction_ms integer,
 viewport_width integer,
 viewport_height integer,
 network_type text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fleet_perf_owner_created_idx ON fleet_performance_events(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS fleet_perf_route_created_idx ON fleet_performance_events(route,created_at DESC);