CREATE TABLE IF NOT EXISTS smart_bins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bin_code TEXT NOT NULL UNIQUE,
  location TEXT NOT NULL,
  zone TEXT NOT NULL,
  stream TEXT NOT NULL DEFAULT 'Mixed'
    CHECK (stream IN ('Dry', 'Wet', 'Mixed', 'Recyclable')),
  capacity_liters INTEGER NOT NULL DEFAULT 240
    CHECK (capacity_liters > 0),
  latitude REAL,
  longitude REAL,
  status TEXT NOT NULL DEFAULT 'Normal'
    CHECK (status IN ('Normal', 'Attention', 'Critical', 'Offline', 'Maintenance')),
  fill_percent REAL NOT NULL DEFAULT 0
    CHECK (fill_percent >= 0 AND fill_percent <= 100),
  battery_percent REAL NOT NULL DEFAULT 100
    CHECK (battery_percent >= 0 AND battery_percent <= 100),
  temperature_c REAL,
  sensor_key_hash TEXT NOT NULL,
  last_telemetry_at TEXT,
  last_emptied_at TEXT,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_smart_bins_status_zone
  ON smart_bins(status, zone);

CREATE TABLE IF NOT EXISTS bin_telemetry_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bin_id INTEGER NOT NULL REFERENCES smart_bins(id) ON DELETE CASCADE,
  fill_percent REAL NOT NULL CHECK (fill_percent >= 0 AND fill_percent <= 100),
  battery_percent REAL NOT NULL CHECK (battery_percent >= 0 AND battery_percent <= 100),
  temperature_c REAL,
  source TEXT NOT NULL DEFAULT 'device'
    CHECK (source IN ('device', 'operator', 'emptied')),
  recorded_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_bin_telemetry_logs_bin_time
  ON bin_telemetry_logs(bin_id, id DESC);

CREATE TABLE IF NOT EXISTS bin_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bin_id INTEGER NOT NULL REFERENCES smart_bins(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL
    CHECK (alert_type IN ('OVERFLOW_CRITICAL', 'FILL_ATTENTION', 'LOW_BATTERY', 'HIGH_TEMP', 'SENSOR_OFFLINE')),
  severity TEXT NOT NULL
    CHECK (severity IN ('high', 'medium', 'low')),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'resolved')),
  acknowledged_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_bin_alerts_status_bin
  ON bin_alerts(status, bin_id);
