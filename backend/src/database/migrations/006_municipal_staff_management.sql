CREATE TABLE IF NOT EXISTS municipal_department (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  department_name TEXT NOT NULL,
  council_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  office_address TEXT NOT NULL,
  updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS municipal_wards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ward_code TEXT NOT NULL UNIQUE,
  ward_name TEXT NOT NULL,
  zone_label TEXT NOT NULL UNIQUE,
  department_id INTEGER NOT NULL REFERENCES municipal_department(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS municipal_admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_code TEXT NOT NULL UNIQUE,
  user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  department_id INTEGER NOT NULL REFERENCES municipal_department(id) ON DELETE CASCADE,
  admin_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  contact_number TEXT,
  role_title TEXT NOT NULL,
  responsibilities TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS municipal_supervisors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supervisor_code TEXT NOT NULL UNIQUE,
  department_id INTEGER NOT NULL REFERENCES municipal_department(id) ON DELETE CASCADE,
  admin_id INTEGER REFERENCES municipal_admins(id) ON DELETE SET NULL,
  ward_id INTEGER NOT NULL REFERENCES municipal_wards(id) ON DELETE RESTRICT,
  supervisor_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_municipal_supervisors_ward
  ON municipal_supervisors(ward_id);

CREATE INDEX IF NOT EXISTS idx_municipal_supervisors_admin
  ON municipal_supervisors(admin_id);

CREATE TABLE IF NOT EXISTS municipal_staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_code TEXT NOT NULL UNIQUE,
  department_id INTEGER NOT NULL REFERENCES municipal_department(id) ON DELETE CASCADE,
  ward_id INTEGER NOT NULL REFERENCES municipal_wards(id) ON DELETE RESTRICT,
  supervisor_id INTEGER REFERENCES municipal_supervisors(id) ON DELETE SET NULL,
  staff_name TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  assigned_role TEXT NOT NULL DEFAULT 'Collection Worker',
  work_status TEXT NOT NULL DEFAULT 'Active'
    CHECK (work_status IN ('Active', 'Inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_municipal_staff_ward_status
  ON municipal_staff(ward_id, work_status);

CREATE INDEX IF NOT EXISTS idx_municipal_staff_supervisor
  ON municipal_staff(supervisor_id);
