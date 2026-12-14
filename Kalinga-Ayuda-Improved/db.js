const db = require("./libsql-db");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  email TEXT,
  reset_token_hash TEXT,
  reset_expires_at TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'staff')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id),
  item_type TEXT NOT NULL CHECK (item_type IN ('lost', 'found')),
  item_name TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  item_date TEXT NOT NULL,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'resolved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id),
  parent_comment_id INTEGER REFERENCES comments (id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS approval_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL UNIQUE REFERENCES posts (id) ON DELETE CASCADE,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_posts_status_date ON posts (status, created_at);
CREATE INDEX IF NOT EXISTS idx_posts_item_date ON posts (item_date);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, id);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess TEXT NOT NULL,
  expires INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires);

CREATE TABLE IF NOT EXISTS claim_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users (id),
  owner_id INTEGER NOT NULL REFERENCES users (id),
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (post_id, requester_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_decision_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  admin_id INTEGER NOT NULL REFERENCES users (id),
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  undone_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, is_read, id DESC);
CREATE INDEX IF NOT EXISTS idx_claim_owner ON claim_requests (owner_id, status);

CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_one_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_two_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  post_id INTEGER REFERENCES posts (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_one_id, user_two_id, post_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS barangay_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  barangay_name TEXT NOT NULL DEFAULT 'Barangay',
  address TEXT DEFAULT '',
  facebook_url TEXT DEFAULT '',
  instagram_url TEXT DEFAULT '',
  website_url TEXT DEFAULT '',
  hotline_emergency TEXT DEFAULT '',
  hotline_barangay TEXT DEFAULT '',
  hotline_police TEXT DEFAULT '',
  hotline_health TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO barangay_settings (id, barangay_name) VALUES (1, 'Barangay');

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  event_date TEXT,
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS incident_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users (id),
  other_party_name TEXT NOT NULL,
  incident_date TEXT NOT NULL,
  preferred_date TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scheduled', 'resolved', 'referred')),
  staff_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS service_appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id),
  service_type TEXT NOT NULL,
  full_name TEXT NOT NULL,
  address TEXT NOT NULL,
  contact_number TEXT NOT NULL,
  purpose TEXT NOT NULL,
  appointment_date TEXT NOT NULL,
  appointment_time TEXT NOT NULL,
  release_date TEXT,
  release_time TEXT,
  pickup_location TEXT DEFAULT 'Barangay Hall',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'ready', 'for_release', 'completed', 'released', 'rejected', 'cancelled')),
  staff_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot
ON service_appointments (appointment_date, appointment_time)
WHERE status NOT IN ('rejected', 'released', 'completed', 'cancelled');

CREATE TABLE IF NOT EXISTS community_concerns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  image_url TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_progress', 'resolved', 'referred', 'closed')),
  staff_response TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS community_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL REFERENCES community_groups (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES community_groups (id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS toda_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  toda_name TEXT NOT NULL UNIQUE,
  available_units INTEGER NOT NULL DEFAULT 0 CHECK (available_units >= 0),
  total_units INTEGER NOT NULL DEFAULT 0 CHECK (total_units >= available_units),
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  position TEXT NOT NULL DEFAULT 'Barangay Staff',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  request_note TEXT DEFAULT '',
  reviewed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_availability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'unavailable', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  clock_in TEXT NOT NULL DEFAULT (datetime('now')),
  clock_out TEXT,
  note TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS assistance_beneficiaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  household_reference TEXT DEFAULT '',
  reference_code TEXT NOT NULL UNIQUE,
  claim_requested_at TEXT,
  claim_status TEXT NOT NULL DEFAULT 'eligible' CHECK (claim_status IN ('eligible', 'pending_verification', 'claimed')),
  claimed_at TEXT,
  claimed_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  verified_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_announcements_published ON announcements (published, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incident_reports (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_concerns_date ON community_concerns (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_availability_date ON staff_availability (work_date);
CREATE INDEX IF NOT EXISTS idx_assistance_ref ON assistance_beneficiaries (reference_code);
CREATE TABLE IF NOT EXISTS assistance_programs (id INTEGER PRIMARY KEY AUTOINCREMENT, program_name TEXT NOT NULL UNIQUE COLLATE NOCASE, category TEXT NOT NULL DEFAULT 'General', description TEXT DEFAULT '', distribution_date TEXT, distribution_time TEXT, distribution_location TEXT, budget REAL DEFAULT 0, auto_announce INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS assistance_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, beneficiary_id INTEGER REFERENCES assistance_beneficiaries(id) ON DELETE SET NULL, action TEXT NOT NULL, details TEXT DEFAULT '', staff_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_assistance_name ON assistance_beneficiaries(full_name);
CREATE INDEX IF NOT EXISTS idx_assistance_program ON assistance_beneficiaries(program_name);
`);

const assistanceColumns = db.prepare("PRAGMA table_info(assistance_beneficiaries)").all().map(c => c.name);
if (!assistanceColumns.includes("eligibility_status")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN eligibility_status TEXT NOT NULL DEFAULT 'eligible'");
if (!assistanceColumns.includes("distribution_note")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN distribution_note TEXT DEFAULT ''");
const assistanceExtraColumns = db.prepare("PRAGMA table_info(assistance_beneficiaries)").all().map(c => c.name);
if (!assistanceExtraColumns.includes("stub_status")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN stub_status TEXT NOT NULL DEFAULT 'not_issued'");
if (!assistanceExtraColumns.includes("stub_release_method")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN stub_release_method TEXT DEFAULT ''");
if (!assistanceExtraColumns.includes("stub_issued_at")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN stub_issued_at TEXT");
if (!assistanceExtraColumns.includes("stub_issued_by")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN stub_issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL");
if (!assistanceExtraColumns.includes("approved_at")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN approved_at TEXT");
if (!assistanceExtraColumns.includes("distributed_at")) db.exec("ALTER TABLE assistance_beneficiaries ADD COLUMN distributed_at TEXT");
db.exec("UPDATE assistance_beneficiaries SET approved_at=created_at WHERE eligibility_status='eligible' AND approved_at IS NULL");


function migrateUsersRoleConstraint() {
  const usersSqlRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (!usersSqlRow || !usersSqlRow.sql || usersSqlRow.sql.includes("'staff'")) {
    return;
  }

  db.pragma("foreign_keys = OFF");
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          full_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
          password_hash TEXT NOT NULL,
          email TEXT,
          reset_token_hash TEXT,
          reset_expires_at TEXT,
          role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'staff')),
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_new (id, full_name, password_hash, email, reset_token_hash, reset_expires_at, role, created_at)
        SELECT id, full_name, password_hash, email, reset_token_hash, reset_expires_at, role, created_at
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
    })();
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

function ensureColumn(tableName, columnDef, columnName) {
  const cols = new Set(
    db
      .prepare(`PRAGMA table_info(${tableName})`)
      .all()
      .map((row) => row.name)
  );
  if (!cols.has(columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnDef}`);
  }
}

migrateUsersRoleConstraint();
ensureColumn("posts", "deleted_at TEXT", "deleted_at");
ensureColumn("comments", "parent_comment_id INTEGER REFERENCES comments (id) ON DELETE CASCADE", "parent_comment_id");
ensureColumn("users", "email TEXT", "email");
ensureColumn("users", "reset_token_hash TEXT", "reset_token_hash");
ensureColumn("users", "reset_expires_at TEXT", "reset_expires_at");
ensureColumn("incident_reports", "updated_at TEXT NOT NULL DEFAULT (datetime('now'))", "updated_at");
ensureColumn("community_concerns", "updated_at TEXT NOT NULL DEFAULT (datetime('now'))", "updated_at");
ensureColumn("staff_profiles", "approval_status TEXT NOT NULL DEFAULT 'approved'", "approval_status");
ensureColumn("staff_profiles", "request_note TEXT DEFAULT ''", "request_note");
ensureColumn("staff_profiles", "reviewed_by INTEGER REFERENCES users (id) ON DELETE SET NULL", "reviewed_by");
ensureColumn("staff_profiles", "reviewed_at TEXT", "reviewed_at");
ensureColumn("staff_profiles", "updated_at TEXT NOT NULL DEFAULT (datetime('now'))", "updated_at");
ensureColumn("staff_availability", "created_at TEXT NOT NULL DEFAULT (datetime('now'))", "created_at");
ensureColumn("staff_availability", "updated_at TEXT NOT NULL DEFAULT (datetime('now'))", "updated_at");
ensureColumn("service_appointments", "release_date TEXT", "release_date");
ensureColumn("service_appointments", "release_time TEXT", "release_time");
ensureColumn("service_appointments", "pickup_location TEXT DEFAULT 'Barangay Hall'", "pickup_location");
ensureColumn("announcements", "image_url TEXT", "image_url");
ensureColumn("announcements", "attachment_url TEXT", "attachment_url");
ensureColumn("announcements", "advisory_url TEXT", "advisory_url");
ensureColumn("announcements", "emergency_type TEXT DEFAULT ''", "emergency_type");
ensureColumn("announcements", "severity TEXT NOT NULL DEFAULT 'Low'", "severity");
ensureColumn("announcements", "expires_at TEXT", "expires_at");
ensureColumn("announcements", "pinned INTEGER NOT NULL DEFAULT 0", "pinned");
ensureColumn("toda_status", "contact_name TEXT DEFAULT ''", "contact_name");
ensureColumn("toda_status", "contact_phone TEXT DEFAULT ''", "contact_phone");
ensureColumn("toda_status", "routes TEXT DEFAULT ''", "routes");
ensureColumn("toda_status", "wait_minutes INTEGER NOT NULL DEFAULT 0", "wait_minutes");
ensureColumn("toda_status", "terminal_address TEXT DEFAULT ''", "terminal_address");
ensureColumn("toda_status", "latitude REAL", "latitude");
ensureColumn("toda_status", "longitude REAL", "longitude");
ensureColumn("toda_status", "owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL", "owner_user_id");
ensureColumn("community_groups", "image_url TEXT", "image_url");
ensureColumn("community_groups", "approval_status TEXT NOT NULL DEFAULT 'approved'", "approval_status");
ensureColumn("community_groups", "reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL", "reviewed_by");
ensureColumn("community_groups", "reviewed_at TEXT", "reviewed_at");
ensureColumn("group_posts", "image_url TEXT", "image_url");
ensureColumn("group_posts", "document_url TEXT", "document_url");
ensureColumn("group_posts", "post_type TEXT NOT NULL DEFAULT 'discussion'", "post_type");


db.exec(`
CREATE TABLE IF NOT EXISTS toda_availability_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 toda_id INTEGER NOT NULL REFERENCES toda_status(id) ON DELETE CASCADE,
 available_units INTEGER NOT NULL,
 total_units INTEGER NOT NULL,
 wait_minutes INTEGER NOT NULL DEFAULT 0,
 updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_join_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 UNIQUE(group_id,user_id)
);
CREATE TABLE IF NOT EXISTS group_moderators (
 group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(group_id,user_id)
);
CREATE TABLE IF NOT EXISTS group_post_reactions (
 post_id INTEGER NOT NULL REFERENCES group_posts(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL DEFAULT 'like',
 PRIMARY KEY(post_id,user_id,reaction)
);
CREATE TABLE IF NOT EXISTS group_post_reports (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 post_id INTEGER NOT NULL REFERENCES group_posts(id) ON DELETE CASCADE,
 reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open',
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 group_id INTEGER NOT NULL REFERENCES community_groups(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 details TEXT DEFAULT '',
 event_at TEXT NOT NULL,
 created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_comments (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 post_id INTEGER NOT NULL REFERENCES group_posts(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS group_comment_reactions (
 comment_id INTEGER NOT NULL REFERENCES group_comments(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction TEXT NOT NULL DEFAULT 'like',
 PRIMARY KEY(comment_id,user_id,reaction)
);
CREATE TABLE IF NOT EXISTS assistance_verification_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 beneficiary_id INTEGER NOT NULL REFERENCES assistance_beneficiaries(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 submitted_name TEXT NOT NULL,
 id_type TEXT NOT NULL,
 id_image_path TEXT NOT NULL,
 ocr_text TEXT DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','rejected')),
 reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(beneficiary_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_assistance_verification_status ON assistance_verification_requests(status,created_at);
`);

module.exports = db;