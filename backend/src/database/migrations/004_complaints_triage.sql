CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_no TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL
    CHECK (category IN ('Overflowing Bin', 'Missed Pickup', 'Illegal Dumping', 'Broken Lid / Sensor', 'Unsegregated Waste', 'Other')),
  severity TEXT NOT NULL DEFAULT 'Medium'
    CHECK (severity IN ('High', 'Medium', 'Low')),
  status TEXT NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'Triaged', 'Dispatched', 'Resolved', 'Rejected')),
  location TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT 'Zone A',
  summary TEXT NOT NULL,
  bin_id INTEGER REFERENCES smart_bins(id) ON DELETE SET NULL,
  reported_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reported_via TEXT NOT NULL DEFAULT 'Citizen Portal'
    CHECK (reported_via IN ('Citizen Portal', 'QR Scan', 'Ward Helpline', 'Field Supervisor')),
  reporter_contact TEXT,
  assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  triaged_at TEXT,
  dispatched_at TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_complaints_status_severity
  ON complaints(status, severity);

CREATE INDEX IF NOT EXISTS idx_complaints_bin
  ON complaints(bin_id);

CREATE INDEX IF NOT EXISTS idx_complaints_reporter
  ON complaints(reported_by_user_id);

CREATE TABLE IF NOT EXISTS complaint_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL
    CHECK (event_type IN ('CREATED', 'STATUS_CHANGED', 'ASSIGNED', 'SEVERITY_CHANGED', 'NOTE_ADDED')),
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_complaint_events_complaint
  ON complaint_events(complaint_id, id DESC);
