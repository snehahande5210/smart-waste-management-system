-- Module 4: Collection dispatch routes, recycling handoff batches, and municipal notifications.

CREATE TABLE IF NOT EXISTS dispatch_routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_code TEXT NOT NULL UNIQUE,
  zone TEXT NOT NULL,
  vehicle_code TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  worker_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled'
    CHECK (status IN ('Scheduled', 'En Route', 'Completed', 'Cancelled')),
  stops_count INTEGER NOT NULL DEFAULT 0 CHECK (stops_count >= 0),
  completed_stops INTEGER NOT NULL DEFAULT 0 CHECK (completed_stops >= 0),
  scheduled_date TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_dispatch_routes_status_date
  ON dispatch_routes(status, scheduled_date DESC);

CREATE INDEX IF NOT EXISTS idx_dispatch_routes_zone
  ON dispatch_routes(zone);

CREATE TABLE IF NOT EXISTS dispatch_stops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id INTEGER NOT NULL REFERENCES dispatch_routes(id) ON DELETE CASCADE,
  sequence_no INTEGER NOT NULL CHECK (sequence_no > 0),
  stop_type TEXT NOT NULL
    CHECK (stop_type IN ('Smart Bin', 'Household')),
  bin_id INTEGER REFERENCES smart_bins(id) ON DELETE CASCADE,
  household_id INTEGER REFERENCES households(id) ON DELETE CASCADE,
  location TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Completed', 'Skipped')),
  completed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_dispatch_stops_route_seq
  ON dispatch_stops(route_id, sequence_no);

CREATE INDEX IF NOT EXISTS idx_dispatch_stops_status
  ON dispatch_stops(status);

CREATE TABLE IF NOT EXISTS recycling_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_code TEXT NOT NULL UNIQUE,
  material TEXT NOT NULL
    CHECK (material IN ('Plastic', 'Paper & Card', 'Metal', 'Organic Compost', 'E-Waste')),
  facility TEXT NOT NULL,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  status TEXT NOT NULL DEFAULT 'Pending Weigh-in'
    CHECK (status IN ('Pending Weigh-in', 'Verified', 'Processed')),
  handed_off_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  verified_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handed_off_at TEXT NOT NULL,
  verified_at TEXT,
  processed_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_recycling_batches_status_created
  ON recycling_batches(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_recycling_batches_material
  ON recycling_batches(material);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module TEXT NOT NULL
    CHECK (module IN ('bins', 'complaints', 'collections', 'dispatch', 'recycling', 'system')),
  type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('high', 'medium', 'low')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'staff'
    CHECK (audience IN ('staff', 'citizens', 'all')),
  recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  read_at TEXT,
  read_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_notifications_audience_read_created
  ON notifications(audience, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON notifications(recipient_user_id);
