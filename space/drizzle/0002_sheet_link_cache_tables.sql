DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE sheet_link (
  id INTEGER PRIMARY KEY,
  spreadsheet_id TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  linked_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE cache_snapshot (
  id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE push_payload (
  id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
