-- Transport operations: truck specifications, shipments and auditable tracking events.
CREATE TABLE IF NOT EXISTS fleet_vehicle_specs (
 vehicle_id uuid PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
 owner_id text NOT NULL,
 vehicle_type text NOT NULL DEFAULT 'truck',
 truck_id text,
 dock_label text,
 trailer_id text,
 container_id text,
 capacity_tons numeric(10,2),
 average_efficiency_kmpl numeric(8,2),
 left_load_pct numeric(5,2),
 right_load_pct numeric(5,2),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(capacity_tons IS NULL OR capacity_tons>=0),
 CHECK(average_efficiency_kmpl IS NULL OR average_efficiency_kmpl>=0),
 CHECK(left_load_pct IS NULL OR (left_load_pct>=0 AND left_load_pct<=100)),
 CHECK(right_load_pct IS NULL OR (right_load_pct>=0 AND right_load_pct<=100))
);
CREATE INDEX IF NOT EXISTS fleet_vehicle_specs_owner_idx ON fleet_vehicle_specs(owner_id);
CREATE TABLE IF NOT EXISTS fleet_shipments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL,
 tracking_number text NOT NULL,
 vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
 driver_id uuid REFERENCES fleet_drivers(id) ON DELETE SET NULL,
 cargo_name text,
 cargo_type text,
 cargo_weight_tons numeric(10,2),
 cargo_volume_m3 numeric(10,2),
 origin text NOT NULL,
 destination text NOT NULL,
 origin_latitude numeric(10,7),
 origin_longitude numeric(10,7),
 destination_latitude numeric(10,7),
 destination_longitude numeric(10,7),
 status text NOT NULL DEFAULT 'pending',
 dock_label text,
 started_at timestamptz,
 eta timestamptz,
 delivered_at timestamptz,
 notes text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,tracking_number),
 CHECK(status IN ('pending','in_transit','delivered','delayed','cancelled')),
 CHECK(cargo_weight_tons IS NULL OR cargo_weight_tons>=0),
 CHECK(cargo_volume_m3 IS NULL OR cargo_volume_m3>=0)
);
CREATE INDEX IF NOT EXISTS fleet_shipments_owner_status_idx ON fleet_shipments(owner_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS fleet_shipments_vehicle_idx ON fleet_shipments(vehicle_id,status);
CREATE TABLE IF NOT EXISTS fleet_shipment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL,
 shipment_id uuid NOT NULL REFERENCES fleet_shipments(id) ON DELETE CASCADE,
 event_type text NOT NULL,
 status text,
 location text,
 detail text,
 latitude numeric(10,7),
 longitude numeric(10,7),
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fleet_shipment_events_lookup_idx ON fleet_shipment_events(owner_id,shipment_id,occurred_at DESC);