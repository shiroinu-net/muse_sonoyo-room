// App-DB schema. The Google Spreadsheet is the source of truth for all
// content; these tables hold only the link pointer to that sheet, a cache
// snapshot of its contents, a pending push payload, and sync status.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sheetLink = sqliteTable("sheet_link", {
  id: integer("id").primaryKey(),
  spreadsheetId: text("spreadsheet_id").notNull(),
  url: text("url").notNull(),
  title: text("title").notNull(),
  linkedAt: integer("linked_at", { mode: "timestamp_ms" }).notNull(),
});

export const syncState = sqliteTable("sync_state", {
  id: integer("id").primaryKey(),
  status: text("status", {
    enum: ["idle", "setting_up", "pulling", "pushing", "error"],
  }).notNull(),
  message: text("message").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const cacheSnapshot = sqliteTable("cache_snapshot", {
  id: integer("id").primaryKey(),
  dataJson: text("data_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const pushPayload = sqliteTable("push_payload", {
  id: integer("id").primaryKey(),
  dataJson: text("data_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// The merch data (商品リスト / 販売履歴 tabs) lives in the MAIN
// spreadsheet, so it shares sheet_link above; these tables hold only
// its cache snapshot, pending push payload, and sync status.
export const merchSyncState = sqliteTable("merch_sync_state", {
  id: integer("id").primaryKey(),
  status: text("status", {
    enum: ["idle", "setting_up", "pulling", "pushing", "error"],
  }).notNull(),
  message: text("message").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const merchCache = sqliteTable("merch_cache", {
  id: integer("id").primaryKey(),
  dataJson: text("data_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const merchPushPayload = sqliteTable("merch_push_payload", {
  id: integer("id").primaryKey(),
  dataJson: text("data_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});
