CREATE TABLE merch_link (
  id INTEGER PRIMARY KEY,
  spreadsheet_id TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  linked_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE merch_sync_state (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE merch_cache (
  id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE merch_push_payload (
  id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
