-- Who can use the admin pages at /admin (src/admin.js, docs/admin.md#the-admin-pages). One row per email.
-- One level only: everyone on the list can see and change everything, and add or remove other people.
-- They get in with the same account as the rest of the site, but only once their email is proven (an emailed
-- link, Google or Apple), since anyone can type an email.
-- The admin MCP keys (admin_keys, 0003) are separate; everyone who already has an active key starts on the list.
-- Apply to aijan-db by hand before the PR merges.

CREATE TABLE IF NOT EXISTS admins (
  email TEXT PRIMARY KEY NOT NULL, -- lowercase
  name TEXT NOT NULL DEFAULT '',
  added_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  removed_at TEXT
);

INSERT OR IGNORE INTO admins (email, name, added_by)
  SELECT lower(email), name, 'admin key' FROM admin_keys WHERE revoked_at IS NULL;
