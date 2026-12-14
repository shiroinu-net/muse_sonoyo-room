// SONOYO部屋 shell (rebuilt UI): a sticky header with the screen
// title and the sheet-link menu button, the four section chips
// directly under it, and one screen per section. The event detail is
// a full-height sheet; every add/edit flow is a bottom sheet. All
// data flows through the same server actions and sync lifecycle as
// before — only the presentation layer was rebuilt (DESIGN.md).

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Menu, X } from "lucide-react";
import { api } from "./api";
import { FIXTURE_MODE, FIXTURE_VIEW } from "./fixture";
import type {
  Dataset,
  EventRow,
  IdeaRow,
  MerchDataset,
  MerchProductRow,
  MerchSaleRow,
  MerchSet,
  MoneySection,
  Page,
  ScheduleRow,
  SetlistRow,
  SongRow,
} from "./lib/types";
import { renumber, todayLocalStr, uid } from "./lib/format";
import { groupSetSales, replaceSaleRows, type SetSaleGroup } from "./lib/merchSets";
import { SetForm } from "./sheets/SetForm";
import { renameProductSales } from "./lib/merch";
import { parseTags, sortIdeas } from "./lib/ideas";
import {
  buildPastSongGroups,
  buildSongSeed,
  isSessionRiver,
  normalizeTitleKey,
  songToSetlistRow,
  sortSongs,
} from "./lib/songs";
import { FIELDS } from "./lib/fields";
import { SectionChips } from "./ui/SectionChips";
import { RoundIconButton } from "./ui/RoundIconButton";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { HomeScreen } from "./screens/HomeScreen";
import { LivesScreen } from "./screens/LivesScreen";
import { EventSheet, AddMenuSheet } from "./screens/EventSheet";
import { SongsScreen } from "./screens/SongsScreen";
import { MoneyScreen } from "./screens/MoneyScreen";
import { MenuSheet, SyncStatus } from "./sheets/MenuSheet";
import { IdeaSheet } from "./sheets/IdeaSheet";
import { SongEditSheet } from "./sheets/SongEditSheet";
import { EventForm } from "./sheets/EventForm";
import { ScheduleForm } from "./sheets/ScheduleForm";
import { SetlistForm } from "./sheets/SetlistForm";
import { MasterSongsPicker, PastSongsPicker } from "./sheets/SongPickers";
import { FeeEditForm, FeeEventPicker } from "./sheets/FeeSheets";
import { ProductForm, SaleForm } from "./sheets/SaleForm";

type ModalState =
  | { type: "event-new" }
  | { type: "event-edit"; event: EventRow }
  | { type: "setlist-new"; kind: string; prefill?: SetlistRow; fromPickerNew?: boolean; fromPicker?: boolean; fromMenu?: boolean }
  | { type: "setlist-edit"; row: SetlistRow }
  | { type: "schedule-new" }
  | { type: "schedule-edit"; row: ScheduleRow }
  | { type: "song-new" }
  | { type: "song-edit"; song: SongRow }
  | { type: "fee-edit"; event: EventRow }
  | { type: "fee-picker" }
  | { type: "fee-new"; event: EventRow }
  | { type: "product-new" }
  | { type: "product-edit"; product: MerchProductRow }
  | { type: "set-new" }
  | { type: "set-edit"; set: MerchSet }
  | { type: "sale-set"; group: SetSaleGroup }
  | { type: "sale-new" }
  | { type: "sale-edit"; sale: MerchSaleRow }
  | { type: "idea-new" }
  | { type: "idea-edit"; idea: IdeaRow }
  | null;

const CONTAINER = "mx-auto w-full max-w-[720px] px-4 lg:max-w-[1040px]";

const PAGE_TITLES: Record<Page, string> = {
  home: "SONOYO部屋",
  lives: "ライブ",
  songs: "曲",
  money: "物販・ギャラ",
};

function pageFromHash(): Page {
  if (typeof window === "undefined") return "home";
  const h = window.location.hash;
  if (h === "#lives" || h === "#events") return "lives";
  if (h === "#songs") return "songs";
  if (h === "#money" || h === "#merch" || h === "#fees") return "money";
  return "home"; // no hash, #home, #ideas (ideas live on home)
}

function sectionFromHash(): MoneySection | null {
  if (typeof window === "undefined") return null;
  const h = window.location.hash;
  if (h === "#fees") return "fees";
  if (h === "#money" || h === "#merch") return "sales";
  return null;
}

export function App() {
  const queryClient = useQueryClient();
  // Fixture mode uses its own query namespace so the production cache
  // is never read or written while verifying.
  const stateQueryKey = FIXTURE_MODE ? ["state", "fixture"] : ["state"];
  const stateQuery = useQuery({
    queryKey: stateQueryKey,
    queryFn: () => api.getState({}),
    refetchInterval: (q) => {
      const s = q.state.data?.syncStatus;
      return s === "setting_up" || s === "pulling" || s === "pushing" ? 4000 : false;
    },
  });
  const state = stateQuery.data;
  const data: Dataset = state?.data ?? { events: [], setlist: [], schedule: [] };

  const [page, setPage] = useState<Page>(() => pageFromHash());
  const [moneySection, setMoneySection] = useState<MoneySection>(
    () => sectionFromHash() ?? "sales",
  );
  const [eventSheetId, setEventSheetId] = useState<string | null>(null);
  const [eventSheetTab, setEventSheetTab] = useState<"setlist" | "schedule">("setlist");
  const [sheetOpenKey, setSheetOpenKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState("");
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [showUnlink, setShowUnlink] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pastPickerOpen, setPastPickerOpen] = useState(false);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash());
      const s = sectionFromHash();
      if (s) setMoneySection(s);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const openPage = (p: Page) => {
    if (p === "home") {
      window.history.pushState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      setPage("home");
      return;
    }
    const hash =
      p === "lives" ? "lives" : p === "songs" ? "songs" : "money";
    window.location.hash = hash;
    setPage(p);
  };

  const sortedEvents = useMemo(
    () =>
      [...data.events].sort((a, b) =>
        (a.date || "9999") < (b.date || "9999") ? -1 : 1,
      ),
    [data.events],
  );

  const sheetEvent = eventSheetId
    ? (data.events.find((e) => e.id === eventSheetId) ?? null)
    : null;
  useEffect(() => {
    if (eventSheetId && !sheetEvent) setEventSheetId(null);
  }, [eventSheetId, sheetEvent]);

  const openEvent = (ev: EventRow, tab: "setlist" | "schedule" = "setlist") => {
    setEventSheetTab(tab);
    setEventSheetId(ev.id);
    setSheetOpenKey((k) => k + 1);
  };

  const sheetSetlist = useMemo(
    () =>
      sheetEvent
        ? data.setlist
            .filter((r) => r.eventId === sheetEvent.id)
            .sort((a, b) => a.position - b.position)
        : [],
    [data.setlist, sheetEvent],
  );
  const sheetSchedule = useMemo(
    () =>
      sheetEvent
        ? data.schedule
            .filter((r) => r.eventId === sheetEvent.id)
            .sort((a, b) => a.position - b.position)
        : [],
    [data.schedule, sheetEvent],
  );

  const pastSongGroups = useMemo(() => buildPastSongGroups(data), [data]);
  const currentSongKeys = useMemo(
    () =>
      new Set(
        sheetSetlist
          .filter((r) => r.kind === "曲")
          .map((r) => normalizeTitleKey(r.title))
          .filter((k) => k.length > 0),
      ),
    [sheetSetlist],
  );

  // Fixture mode: mark the tab title so captures are unmistakably fake data.
  useEffect(() => {
    if (!FIXTURE_MODE) return;
    const prev = document.title;
    document.title = `[検証] ${prev}`;
    return () => {
      document.title = prev;
    };
  }, []);

  // Fixture mode: `&screen=` selects the exact screen/sheet for a
  // capture (home / lives / event / schedule / songs / song-edit /
  // sales / fees / idea-new / idea-edit / menu). Production rendering
  // never reads it.
  const screenApplied = useRef(false);
  useEffect(() => {
    if (!FIXTURE_MODE || screenApplied.current) return;
    if (!state?.data) return;
    const screen = FIXTURE_VIEW.screen;
    if (!screen) return;
    screenApplied.current = true;
    const todayStr = todayLocalStr();
    const next =
      sortedEvents.find((e) => (e.date || "9999") >= todayStr) ??
      sortedEvents[sortedEvents.length - 1];
    switch (screen) {
      case "lives":
        setPage("lives");
        break;
      case "event":
        if (next) openEvent(next, "setlist");
        break;
      case "schedule":
        if (next) openEvent(next, "schedule");
        break;
      case "songs":
        setPage("songs");
        break;
      case "song-edit": {
        setPage("songs");
        const first = [...(data.songs ?? [])]
          .sort((a, b) => a.position - b.position)
          .find((s) => !isSessionRiver(s.title));
        if (first) setModal({ type: "song-edit", song: first });
        break;
      }
      case "sales":
        setPage("money");
        setMoneySection("sales");
        break;
      case "fees":
        setPage("money");
        setMoneySection("fees");
        break;
      case "idea-new":
        setModal({ type: "idea-new" });
        break;
      case "idea-edit": {
        const first = sortIdeas(data.ideas ?? [])[0];
        if (first) setModal({ type: "idea-edit", idea: first });
        break;
      }
      case "menu":
        setMenuOpen(true);
        break;
      default:
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.data]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: stateQueryKey });
  const onErr = (e: Error) => setNotice(e.message);

  const saveMut = useMutation({
    mutationFn: async (next: Dataset) => await api.saveData({ data: next }),
    onSuccess: invalidate,
    onError: onErr,
    onSettled: invalidate,
  });
  const pushMut = useMutation({
    mutationFn: async () => await api.requestPush({}),
    onSuccess: invalidate,
    onError: onErr,
    onSettled: invalidate,
  });
  const pullMut = useMutation({
    mutationFn: async () => await api.requestPull({}),
    onSuccess: invalidate,
    onError: onErr,
  });
  const setupMut = useMutation({
    mutationFn: async () => await api.requestSetup({}),
    onSuccess: invalidate,
    onError: onErr,
  });
  const linkMut = useMutation({
    mutationFn: async (v: string) =>
      await api.linkSheet({ spreadsheetIdOrUrl: v }),
    onSuccess: () => {
      setLinkInput("");
      setShowLinkForm(false);
      invalidate();
    },
    onError: onErr,
  });
  const unlinkMut = useMutation({
    mutationFn: async () => await api.unlinkSheet({}),
    onSuccess: () => {
      setShowUnlink(false);
      setMenuOpen(false);
      setEventSheetId(null);
      invalidate();
    },
    onError: onErr,
  });

  // Merch tabs （商品リスト / 販売履歴 in the main sheet): their own
  // query namespace + sync lifecycle, mirroring the main dataset's.
  const merchQueryKey = FIXTURE_MODE
    ? ["merch-state", "fixture"]
    : ["merch-state"];
  const merchQuery = useQuery({
    queryKey: merchQueryKey,
    queryFn: () => api.getMerchState({}),
    refetchInterval: (q) => {
      const s = q.state.data?.syncStatus;
      return s === "setting_up" || s === "pulling" || s === "pushing"
        ? 4000
        : false;
    },
  });
  const setsQueryKey = FIXTURE_MODE ? ["merch-sets", "fixture"] : ["merch-sets"];
  const setsQuery = useQuery({ queryKey: setsQueryKey, queryFn: () => api.getMerchSets({}) });
  const merchSets = setsQuery.data?.sets ?? [];
  const setsSaveMut = useMutation({
    mutationFn: (sets: MerchSet[]) => api.saveMerchSets({ sets }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: setsQueryKey }),
    onError: onErr,
  });
  const merchState = merchQuery.data;
  const merchData: MerchDataset = merchState?.data ?? { products: [], sales: [] };
  const merchFixtureApplied = useRef(false);
  useEffect(() => {
    if (!FIXTURE_MODE || merchFixtureApplied.current || !merchState?.data) return;
    merchFixtureApplied.current = true;
    const modalName = FIXTURE_VIEW.modal;
    if (modalName === "sale-new" || FIXTURE_VIEW.sale === "new") {
      setPage("money");
      setModal({ type: "sale-new" });
    } else if (modalName === "set-new") {
      setPage("money"); setModal({ type: "set-new" });
    } else if (modalName?.startsWith("sale-set:")) {
      const group = groupSetSales(merchState.data.sales).find((g) => g.kind === "set" && g.groupId === modalName.slice(9));
      if (group?.kind === "set") { setPage("money"); setModal({ type: "sale-set", group }); }
    } else if (modalName?.startsWith("product-edit:")) {
      const position = Number(modalName.slice("product-edit:".length));
      const product = merchState.data.products.find((p) => p.position === position);
      if (product) {
        setPage("money");
        setModal({ type: "product-edit", product });
      }
    }
  }, [merchState?.data]);
  const invalidateMerch = () =>
    queryClient.invalidateQueries({ queryKey: merchQueryKey });
  const merchSaveMut = useMutation({
    mutationFn: async (next: MerchDataset & { sets?: MerchSet[] }) =>
      await api.saveMerchData({ data: { products: next.products, sales: next.sales }, sets: next.sets }),
    onSuccess: () => {
      invalidateMerch();
      queryClient.invalidateQueries({ queryKey: setsQueryKey });
    },
    onError: onErr,
    onSettled: invalidateMerch,
  });
  const merchPullMut = useMutation({
    mutationFn: async () => await api.requestMerchPull({}),
    onSuccess: invalidateMerch,
    onError: onErr,
  });
  const merchPushMut = useMutation({
    mutationFn: async () => await api.requestMerchPush({}),
    onSuccess: invalidateMerch,
    onError: onErr,
    onSettled: invalidateMerch,
  });
  const saveMerch = (next: MerchDataset) => {
    merchSaveMut.mutate({
      products: renumber(
        [...next.products].sort((a, b) => a.position - b.position),
      ),
      sales: renumber(next.sales),
    });
  };

  // First open with a linked sheet but no cache yet: pull once.
  const autoPulledFor = useRef<string | null>(null);
  useEffect(() => {
    if (
      state?.linked &&
      state.data == null &&
      state.spreadsheetId &&
      (state.syncStatus === "idle" || state.syncStatus === "error") &&
      autoPulledFor.current !== state.spreadsheetId
    ) {
      autoPulledFor.current = state.spreadsheetId;
      pullMut.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.linked, state?.data, state?.spreadsheetId, state?.syncStatus]);

  // Same first-open pull for the merch sheet.
  const merchAutoPulledFor = useRef<string | null>(null);
  useEffect(() => {
    if (
      merchState?.linked &&
      merchState.data == null &&
      merchState.spreadsheetId &&
      (merchState.syncStatus === "idle" || merchState.syncStatus === "error") &&
      merchAutoPulledFor.current !== merchState.spreadsheetId
    ) {
      merchAutoPulledFor.current = merchState.spreadsheetId;
      merchPullMut.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    merchState?.linked,
    merchState?.data,
    merchState?.spreadsheetId,
    merchState?.syncStatus,
  ]);

  const saveSetlist = (rows: SetlistRow[]) => {
    if (!sheetEvent) return;
    const others = data.setlist.filter((r) => r.eventId !== sheetEvent.id);
    saveMut.mutate({ ...data, setlist: [...others, ...renumber(rows)] });
  };
  const saveSchedule = (rows: ScheduleRow[]) => {
    if (!sheetEvent) return;
    const others = data.schedule.filter((r) => r.eventId !== sheetEvent.id);
    saveMut.mutate({ ...data, schedule: [...others, ...renumber(rows)] });
  };
  const saveSongs = (rows: SongRow[]) => {
    saveMut.mutate({ ...data, songs: sortSongs(rows) });
  };
  // Manual reorder from the song list: the visible order is written
  // back into the visible slots of the full master, so hidden
  // records (Session(river)) keep their place and their data.
  const saveSongsOrdered = (visibleInOrder: SongRow[]) => {
    const all = [...(data.songs ?? [])].sort((a, b) => a.position - b.position);
    const queue = [...visibleInOrder];
    const merged = all.map((s) =>
      isSessionRiver(s.title) ? s : (queue.shift() ?? s),
    );
    saveMut.mutate({ ...data, songs: renumber(merged) });
  };
  const saveIdeas = (rows: IdeaRow[]) => {
    // Stored order = display order: most recently updated first.
    saveMut.mutate({ ...data, ideas: sortIdeas(rows) });
  };

  const busy =
    state?.syncStatus === "setting_up" ||
    state?.syncStatus === "pulling" ||
    state?.syncStatus === "pushing";

  const linked = state?.linked ?? false;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[15px] text-[var(--text)]">
      <header className="sticky top-0 z-20 bg-[var(--bg)] pt-safe">
        {FIXTURE_MODE && (
          <div className="bg-amber-300 px-4 py-1.5 text-center text-[13px] font-bold text-amber-950">
            検証用データ（保存されません）
          </div>
        )}
        <div className={CONTAINER}>
          <div className="flex items-start gap-2 pt-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-[22px] font-bold leading-[30px]">
                {linked ? PAGE_TITLES[page] : "SONOYO部屋"}
              </h1>
              {linked && page === "home" && (
                <div className="mt-0.5">
                  <SyncStatus state={state} />
                </div>
              )}
            </div>
            {linked && (
              <RoundIconButton label="メニュー" onClick={() => setMenuOpen(true)}>
                <Menu size={18} aria-hidden />
              </RoundIconButton>
            )}
          </div>
          {linked && (
            <div className="pb-3 pt-2">
              <SectionChips current={page} onSelect={openPage} />
            </div>
          )}
          {state?.linked && state.syncStatus === "error" && state.syncMessage && (
            <p className="pb-2 text-[13px] text-[var(--danger)]">
              {state.syncMessage}
            </p>
          )}
          {notice && (
            <p className="flex items-center gap-2 pb-2 text-sm text-[var(--danger)]">
              <span className="min-w-0 flex-1">{notice}</span>
              <button
                type="button"
                aria-label="通知を閉じる"
                className="-my-2 flex h-11 w-11 shrink-0 items-center justify-center"
                onClick={() => setNotice(null)}
              >
                <X size={16} aria-hidden />
              </button>
            </p>
          )}
        </div>
      </header>

      <main
        className={CONTAINER}
        style={{
          paddingBottom: "calc(168px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        {stateQuery.isPending && (
          <p className="py-16 text-center text-sm text-[var(--dim)]">読み込み中…</p>
        )}
        {stateQuery.error && (
          <div className="py-16 text-center">
            <p className="text-sm text-[var(--danger)]">
              読み込めませんでした。時間をおいて開き直してください。
            </p>
            <button
              type="button"
              onClick={() => stateQuery.refetch()}
              disabled={stateQuery.isFetching}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary)] px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              再試行
            </button>
          </div>
        )}

        {state && !state.linked && (
          <section className="py-10">
            <h2 className="text-[22px] font-bold leading-snug">
              SONOYOのセットリストと
              <br />
              当日の進行を、1枚のシートで。
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
              データはGoogleスプレッドシートに保存されます。シートを蔵本孔介さんと共有すれば、2人で同じセットリスト・進行表を見て編集できます。
            </p>
            <div className="mt-8 border-t border-[var(--border)] pt-6">
              <h3 className="text-base font-bold">はじめる</h3>
              <button
                type="button"
                disabled={setupMut.isPending || busy}
                onClick={() => setupMut.mutate()}
                className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 font-bold text-white disabled:opacity-50"
              >
                {state.syncStatus === "setting_up"
                  ? "作成しています…"
                  : "スプレッドシートを新規作成"}
              </button>
              {state.syncStatus === "error" && (
                <p className="mt-3 text-sm text-[var(--danger)]">{state.syncMessage}</p>
              )}
              <div className="mt-6">
                {!showLinkForm ? (
                  <button
                    type="button"
                    onClick={() => setShowLinkForm(true)}
                    className="flex min-h-11 items-center gap-1 text-[15px] font-medium text-[var(--dim)]"
                  >
                    既存のスプレッドシートを連携する
                    <ChevronDown size={16} aria-hidden />
                  </button>
                ) : (
                  <div>
                    <label htmlFor="link-input" className="text-sm font-medium">
                      スプレッドシートのURLまたはID
                    </label>
                    <input
                      id="link-input"
                      aria-label="スプレッドシートのURLまたはID"
                      {...FIELDS.linkSheet.spreadsheetIdOrUrl}
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/…"
                      className="mt-2 h-12 w-full rounded-lg border border-[var(--input-border)] bg-white px-3 text-base outline-none focus:border-[var(--primary)]"
                    />
                    <button
                      type="button"
                      disabled={!linkInput.trim() || linkMut.isPending}
                      onClick={() => linkMut.mutate(linkInput)}
                      className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--primary)] px-4 font-bold text-white disabled:opacity-50"
                    >
                      連携して読み込む
                    </button>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                      events / setlist / schedule / songs / ideas
                      のタブを持つシートが対象です（新規作成したシートと同じ構成）。
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {state?.linked && state.data == null && (
          <p className="py-16 text-center text-sm text-[var(--dim)]">
            シートから読み込んでいます…
          </p>
        )}

        {state?.linked && state.data != null && page === "home" && (
          <HomeScreen
            data={data}
            onOpenEvent={(ev) => openEvent(ev, "setlist")}
            onAddEvent={() => setModal({ type: "event-new" })}
            onNewIdea={() => setModal({ type: "idea-new" })}
            onEditIdea={(idea) => setModal({ type: "idea-edit", idea })}
            initialTagFilter={FIXTURE_MODE ? FIXTURE_VIEW.tag : null}
          />
        )}
        {state?.linked && state.data != null && page === "lives" && (
          <LivesScreen
            data={data}
            onOpenEvent={(ev) => openEvent(ev, "setlist")}
            onAddEvent={() => setModal({ type: "event-new" })}
          />
        )}
        {state?.linked && state.data != null && page === "songs" && (
          <SongsScreen
            songs={data.songs}
            setlist={data.setlist}
            onNew={() => setModal({ type: "song-new" })}
            onEdit={(song) => setModal({ type: "song-edit", song })}
            onImport={() =>
              saveMut.mutate({
                ...data,
                songs: buildSongSeed(data.setlist, data.songs ?? []),
              })
            }
            onReorder={saveSongsOrdered}
            initialReorder={FIXTURE_MODE && FIXTURE_VIEW.sort}
          />
        )}
        {linked && page === "money" && (
          <MoneyScreen
            section={moneySection}
            onSectionChange={setMoneySection}
            merch={merchState}
            sets={merchSets}
            onNewSet={() => { if (setsQuery.isSuccess && !setsSaveMut.isPending) setModal({ type: "set-new" }); }}
            onEditSet={(set) => { if (!setsSaveMut.isPending) setModal({ type: "set-edit", set }); }}
            onEditSetSale={(group) => setModal({ type: "sale-set", group })}
            events={data.events}
            onNewSale={() => setModal({ type: "sale-new" })}
            onEditSale={(sale) => setModal({ type: "sale-edit", sale })}
            onNewProduct={() => setModal({ type: "product-new" })}
            onEditProduct={(product) => setModal({ type: "product-edit", product })}
            onEditFee={(event) => setModal({ type: "fee-edit", event })}
            onAddFee={() => setModal({ type: "fee-picker" })}
            onPull={() => merchPullMut.mutate()}
            onPushRetry={() => merchPushMut.mutate()}
            pullPending={merchPullMut.isPending}
          />
        )}
      </main>

      {/* Event detail sheet */}
      {sheetEvent && (
        <EventSheet
          key={sheetOpenKey}
          event={sheetEvent}
          events={sortedEvents}
          setlistRows={sheetSetlist}
          scheduleRows={sheetSchedule}
          initialTab={eventSheetTab}
          onClose={() => setEventSheetId(null)}
          onSelectEvent={(ev) => setEventSheetId(ev.id)}
          onEditEvent={() =>
            setModal({ type: "event-edit", event: sheetEvent })
          }
          onEditSetlistRow={(row) => setModal({ type: "setlist-edit", row })}
          onOpenAddMenu={() => setAddMenuOpen(true)}
          onEditScheduleRow={(row) => setModal({ type: "schedule-edit", row })}
          onAddSchedule={() => setModal({ type: "schedule-new" })}
          onSaveSetlist={saveSetlist}
          onSaveSchedule={saveSchedule}
        />
      )}

      {/* Add menu sheet: an overlay, so the list behind it never shifts */}
      {addMenuOpen && sheetEvent && (
        <AddMenuSheet
          onClose={() => setAddMenuOpen(false)}
          onPickSong={() => {
            setAddMenuOpen(false);
            setPastPickerOpen(true);
          }}
          onPickKind={(kind) => {
            setAddMenuOpen(false);
            setModal({ type: "setlist-new", kind, fromMenu: true });
          }}
        />
      )}

      {pastPickerOpen && sheetEvent && data.songs !== undefined && (
        <MasterSongsPicker
          songs={data.songs}
          currentKeys={currentSongKeys}
          onClose={() => setPastPickerOpen(false)}
          onBack={() => {
            setPastPickerOpen(false);
            setAddMenuOpen(true);
          }}
          onPick={(song) => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              prefill: songToSetlistRow(song),
              fromPicker: true,
            });
          }}
          onNewSong={() => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              fromPickerNew: true,
              fromPicker: true,
            });
          }}
        />
      )}
      {pastPickerOpen && sheetEvent && data.songs === undefined && (
        <PastSongsPicker
          groups={pastSongGroups}
          currentKeys={currentSongKeys}
          onClose={() => setPastPickerOpen(false)}
          onBack={() => {
            setPastPickerOpen(false);
            setAddMenuOpen(true);
          }}
          onPick={(row) => {
            setPastPickerOpen(false);
            setModal({
              type: "setlist-new",
              kind: "曲",
              prefill: row,
              fromPicker: true,
            });
          }}
          onNewSong={() => {
            setPastPickerOpen(false);
            setModal({ type: "setlist-new", kind: "曲", fromPicker: true });
          }}
        />
      )}

      {menuOpen && (
        <MenuSheet
          state={state}
          busy={busy}
          pullPending={pullMut.isPending}
          onClose={() => setMenuOpen(false)}
          onPull={() => pullMut.mutate()}
          onPushRetry={() => pushMut.mutate()}
          onUnlink={() => setShowUnlink(true)}
        />
      )}
      {showUnlink && (
        <ConfirmDialog
          title="シート連携を解除しますか？"
          body="連携を解除してもスプレッドシート自体は残ります。このアプリのキャッシュだけが消えます。"
          confirmLabel="解除する"
          onCancel={() => setShowUnlink(false)}
          onConfirm={() => unlinkMut.mutate()}
        />
      )}

      {(modal?.type === "event-new" || modal?.type === "event-edit") && (
        <EventForm
          initial={modal.type === "event-edit" ? modal.event : null}
          onClose={() => setModal(null)}
          onSave={(ev) => {
            if (modal.type === "event-edit") {
              saveMut.mutate({
                ...data,
                events: data.events.map((e) => (e.id === ev.id ? ev : e)),
              });
            } else {
              saveMut.mutate({ ...data, events: [...data.events, ev] });
              openEvent(ev, "setlist");
            }
            setModal(null);
          }}
          onDelete={
            modal.type === "event-edit"
              ? () => {
                  const id = modal.event.id;
                  saveMut.mutate({
                    events: data.events.filter((e) => e.id !== id),
                    setlist: data.setlist.filter((r) => r.eventId !== id),
                    schedule: data.schedule.filter((r) => r.eventId !== id),
                  });
                  setModal(null);
                  setEventSheetId(null);
                }
              : undefined
          }
          deletePending={saveMut.isPending}
        />
      )}

      {(modal?.type === "setlist-new" || modal?.type === "setlist-edit") &&
        sheetEvent && (
          <SetlistForm
            eventId={sheetEvent.id}
            initial={modal.type === "setlist-edit" ? modal.row : null}
            prefill={modal.type === "setlist-new" ? (modal.prefill ?? null) : null}
            defaultKind={modal.type === "setlist-new" ? modal.kind : "曲"}
            masterToggle={
              modal.type === "setlist-new" &&
              modal.fromPickerNew === true &&
              data.songs !== undefined
            }
            songPicker={
              modal.type === "setlist-edit"
                ? {
                    songs: data.songs,
                    groups: pastSongGroups,
                    currentKeys: currentSongKeys,
                  }
                : undefined
            }
            onClose={() => setModal(null)}
            onBack={
              modal.type === "setlist-new" && modal.fromPicker
                ? () => {
                    setModal(null);
                    setPastPickerOpen(true);
                  }
                : modal.type === "setlist-new" && modal.fromMenu
                  ? () => {
                      setModal(null);
                      setAddMenuOpen(true);
                    }
                  : undefined
            }
            onSave={(row, opts) => {
              if (modal.type === "setlist-edit") {
                saveSetlist(sheetSetlist.map((r) => (r.id === row.id ? row : r)));
              } else if (
                opts.addToMaster &&
                row.kind === "曲" &&
                data.songs !== undefined
              ) {
                // One save writes both the setlist copy and the new
                // master record.
                const others = data.setlist.filter(
                  (r) => r.eventId !== sheetEvent.id,
                );
                saveMut.mutate({
                  ...data,
                  setlist: [...others, ...renumber([...sheetSetlist, row])],
                  songs: sortSongs([
                    ...data.songs,
                    {
                      id: uid("sg"),
                      position: 0,
                      title: row.title,
                      version: "",
                      key: row.key,
                      tempo: row.tempo,
                      durationMin: row.durationMin,
                      gearNotes: row.gearNotes,
                      notes: row.notes,
                    },
                  ]),
                });
              } else {
                saveSetlist([...sheetSetlist, row]);
              }
              setModal(null);
            }}
            onDelete={
              modal.type === "setlist-edit"
                ? () => {
                    saveSetlist(
                      sheetSetlist.filter((r) => r.id !== modal.row.id),
                    );
                    setModal(null);
                  }
                : undefined
            }
            deletePending={saveMut.isPending}
          />
        )}

      {(modal?.type === "schedule-new" || modal?.type === "schedule-edit") &&
        sheetEvent && (
          <ScheduleForm
            eventId={sheetEvent.id}
            initial={modal.type === "schedule-edit" ? modal.row : null}
            onClose={() => setModal(null)}
            onSave={(row) => {
              if (modal.type === "schedule-edit") {
                saveSchedule(
                  sheetSchedule.map((r) => (r.id === row.id ? row : r)),
                );
              } else {
                saveSchedule([...sheetSchedule, row]);
              }
              setModal(null);
            }}
            onDelete={
              modal.type === "schedule-edit"
                ? () => {
                    saveSchedule(
                      sheetSchedule.filter((r) => r.id !== modal.row.id),
                    );
                    setModal(null);
                  }
                : undefined
            }
            deletePending={saveMut.isPending}
          />
        )}

      {(modal?.type === "song-new" || modal?.type === "song-edit") && (
        <SongEditSheet
          initial={modal.type === "song-edit" ? modal.song : null}
          onClose={() => setModal(null)}
          onSave={(song) => {
            const current = data.songs ?? [];
            saveSongs(
              modal.type === "song-edit"
                ? current.map((s) => (s.id === song.id ? song : s))
                : [...current, song],
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "song-edit"
              ? () => {
                  saveSongs(
                    (data.songs ?? []).filter((s) => s.id !== modal.song.id),
                  );
                  setModal(null);
                }
              : undefined
          }
          deletePending={saveMut.isPending}
        />
      )}

      {modal?.type === "fee-picker" && (
        <FeeEventPicker
          events={data.events}
          onClose={() => setModal(null)}
          onPick={(event) => setModal({ type: "fee-new", event })}
        />
      )}
      {(modal?.type === "fee-edit" || modal?.type === "fee-new") && (
        <FeeEditForm
          event={modal.event}
          onClose={() => setModal(null)}
          onBack={
            modal.type === "fee-new"
              ? () => setModal({ type: "fee-picker" })
              : undefined
          }
          onSave={(ev) => {
            saveMut.mutate({
              ...data,
              events: data.events.map((e) => (e.id === ev.id ? ev : e)),
            });
            setModal(null);
          }}
          onDelete={
            modal.type === "fee-edit"
              ? () => {
                  saveMut.mutate({
                    ...data,
                    events: data.events.map((e) =>
                      e.id === modal.event.id
                        ? { ...e, feeAmount: 0, feeStatus: "", feeRecorded: false }
                        : e,
                    ),
                  });
                  setModal(null);
                }
              : undefined
          }
          deletePending={saveMut.isPending}
        />
      )}

      {(modal?.type === "idea-new" || modal?.type === "idea-edit") && (
        <IdeaSheet
          initial={modal.type === "idea-edit" ? modal.idea : null}
          existingTags={[...new Set((data.ideas ?? []).flatMap((i) => parseTags(i.tags)))]}
          onClose={() => setModal(null)}
          onSave={(idea) => {
            const current = data.ideas ?? [];
            saveIdeas(
              modal.type === "idea-edit"
                ? current.map((i) => (i.id === idea.id ? idea : i))
                : [...current, idea],
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "idea-edit"
              ? () => {
                  saveIdeas(
                    (data.ideas ?? []).filter((i) => i.id !== modal.idea.id),
                  );
                  setModal(null);
                }
              : undefined
          }
          deletePending={saveMut.isPending}
        />
      )}

      {(modal?.type === "product-new" || modal?.type === "product-edit") && (
        <ProductForm
          initial={modal.type === "product-edit" ? modal.product : null}
          products={merchData.products}
          sales={merchData.sales}
          usedBySets={modal.type === "product-edit" ? merchSets.filter((set) => set.items.some((i) => i.productName === modal.product.name)).map((s) => s.name) : []}
          onClose={() => setModal(null)}
          onSave={async (product, options) => {
            if (!setsQuery.isSuccess || setsSaveMut.isPending || merchSaveMut.isPending) {
              setNotice("セットを読み込み・保存中です。しばらくしてから保存してください");
              return;
            }
            const sets = options.renameSalesFrom ? merchSets.map((set) => ({
              ...set,
              items: set.items.map((item) => item.productName === options.renameSalesFrom
                ? { ...item, productName: product.name } : item),
            })) : undefined;
            const next = {
              products: renumber(merchData.products.some((p) => p.id === product.id)
                ? merchData.products.map((p) => p.id === product.id ? product : p)
                : [...merchData.products, product]),
              sales: renumber(renameProductSales(merchData.sales, options.renameSalesFrom, product.name)),
              sets,
            };
            try {
              await merchSaveMut.mutateAsync(next);
              setModal(null);
            } catch { /* Mutation displays the error and preserves the form. */ }
          }}
          onDelete={
            modal.type === "product-edit"
              ? () => {
                  saveMerch({
                    ...merchData,
                    products: merchData.products.filter(
                      (p) => p.id !== modal.product.id,
                    ),
                  });
                  setModal(null);
                }
              : undefined
          }
          deletePending={merchSaveMut.isPending}
        />
      )}

      {(modal?.type === "set-new" || modal?.type === "set-edit") && (
        <SetForm
          initial={modal.type === "set-edit" ? modal.set : null}
          sets={merchSets}
          products={merchData.products}
          pending={setsSaveMut.isPending}
          onClose={() => setModal(null)}
          onSave={(set) => {
            if (setsSaveMut.isPending) return;
            const next = merchSets.some((s) => s.id === set.id)
              ? merchSets.map((s) => s.id === set.id ? set : s)
              : [...merchSets, set];
            setsSaveMut.mutate(next, { onSuccess: () => setModal(null) });
          }}
          onDelete={modal.type === "set-edit" ? () => {
            if (setsSaveMut.isPending) return;
            setsSaveMut.mutate(merchSets.filter((s) => s.id !== modal.set.id), {
              onSuccess: () => setModal(null),
            });
          } : undefined}
        />
      )}

      {(modal?.type === "sale-new" || modal?.type === "sale-edit" || modal?.type === "sale-set") && (
        <SaleForm
          initial={modal.type === "sale-edit" ? modal.sale : modal.type === "sale-set" ? modal.group.rows[0]! : null}
          sets={merchSets}
          existingGroupIds={groupSetSales(merchData.sales).flatMap((g) => g.kind === "set" ? [g.groupId] : [])}
          initialGroup={modal.type === "sale-set" ? modal.group : undefined}
          products={merchData.products}
          placeSuggestions={[
            ...new Set([
              ...data.events.map((e) => e.title).filter(Boolean),
              ...merchData.sales.map((s) => s.place).filter(Boolean),
            ]),
          ]}
          onClose={() => setModal(null)}
          onSave={(sale) => {
            if ("setRows" in sale) {
              const ids = modal.type === "sale-set" ? modal.group.rows.map((r) => r.id)
                : modal.type === "sale-edit" ? [modal.sale.id] : [];
              saveMerch({ ...merchData, sales: replaceSaleRows(merchData.sales, ids, sale.setRows) });
              setModal(null);
              return;
            }
            saveMerch(
              modal.type === "sale-edit"
                ? {
                    ...merchData,
                    sales: merchData.sales.map((s) => (s.id === sale.id ? sale : s)),
                  }
                : { ...merchData, sales: [...merchData.sales, sale] },
            );
            setModal(null);
          }}
          onDelete={
            modal.type === "sale-set" ? () => {
              saveMerch({ ...merchData, sales: replaceSaleRows(merchData.sales, modal.group.rows.map((r) => r.id), []) });
              setModal(null);
            } : modal.type === "sale-edit"
              ? () => {
                  saveMerch({
                    ...merchData,
                    sales: merchData.sales.filter((s) => s.id !== modal.sale.id),
                  });
                  setModal(null);
                }
              : undefined
          }
          deletePending={merchSaveMut.isPending}
        />
      )}
    </div>
  );
}
