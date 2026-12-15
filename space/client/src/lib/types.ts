// Shared row types, derived from the server action contracts (the
// same derivation the old single-file App used).

import { api, type ApiResponse } from "../api";

export type State = ApiResponse<typeof api, "getState">;
export type Dataset = NonNullable<State["data"]>;
export type EventRow = Dataset["events"][number];
export type SetlistRow = Dataset["setlist"][number];
export type ScheduleRow = Dataset["schedule"][number];
export type SongRow = NonNullable<Dataset["songs"]>[number];
export type IdeaRow = NonNullable<Dataset["ideas"]>[number];
export type MerchState = ApiResponse<typeof api, "getMerchState">;
export type MerchDataset = NonNullable<MerchState["data"]>;
export type MerchProductRow = MerchDataset["products"][number];
export type MerchSaleRow = MerchDataset["sales"][number];
export type MerchSetRow = NonNullable<MerchDataset["sets"]>[number];
export type MerchSetItem = MerchSetRow["items"][number];

export const FEE_STATUSES = ["未定", "確定", "受領済"] as const;

export const EVENT_KINDS = ["ライブ", "本録音", "リハーサル", "その他"];
export const SETLIST_KINDS = ["曲", "MC", "繋ぎ", "インプロ", "休憩", "その他"];
export const SCHEDULE_KINDS = ["入り", "サウンドチェック", "本番", "その他"];

/** Page-level routes of the rebuilt shell. */
export type Page = "home" | "lives" | "songs" | "money";
export type MoneySection = "sales" | "fees";
