CREATE TABLE IF NOT EXISTS households (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_code TEXT NOT NULL UNIQUE,
  bin_code TEXT NOT NULL UNIQUE,
  qr_token TEXT NOT NULL UNIQUE,
  resident_name TEXT NOT NULL,
  address TEXT NOT NULL,
  zone TEXT NOT NULL,
  waste_stream TEXT NOT NULL DEFAULT 'Wet & Dry'
    CHECK (waste_stream IN ('Wet & Dry', 'Wet', 'Dry', 'Recyclable')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS workers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  worker_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  vehicle_code TEXT NOT NULL,
  zone TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS pickup_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT NOT NULL UNIQUE,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  waste_type TEXT NOT NULL DEFAULT 'Wet & Dry'
    CHECK (waste_type IN ('Wet & Dry', 'Wet', 'Dry', 'Mixed', 'Recyclable', 'Bulk')),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'completed', 'cancelled')),
  assigned_worker_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
  tracking_token_hash TEXT NOT NULL,
  location_consent_granted INTEGER NOT NULL DEFAULT 0,
  location_sharing_active INTEGER NOT NULL DEFAULT 0,
  latest_latitude REAL,
  latest_longitude REAL,
  latest_accuracy_m REAL,
  location_updated_at TEXT,
  location_stopped_at TEXT,
  accepted_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_pickup_requests_status
  ON pickup_requests(status);
CREATE INDEX IF NOT EXISTS idx_pickup_requests_household
  ON pickup_requests(household_id);

CREATE TABLE IF NOT EXISTS pickup_location_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pickup_request_id INTEGER NOT NULL REFERENCES pickup_requests(id) ON DELETE CASCADE,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  accuracy_m REAL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_pickup_location_logs_req
  ON pickup_location_logs(pickup_request_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL
);
