# DESIGN.md — SONOYO部屋

SONOYO部屋 Space の見た目の正本（このファイルが正本。muse_space-styleguide の examples/sonoyo/ はコピー）。styleguide.md と DESIGN-style02.md より優先する。2026-12-14 に Saori と確認しながら決めた内容。

---
version: alpha
name: SONOYO部屋
description: ライブ・曲・物販・ギャラ・アイディアを扱うSONOYOの管理Space。Style 02、白カードと灰色の地、色は小さな印だけ。
colors:
  primary: "#4F46E5"
  bg: "#f4f4f6"
  surface: "#ffffff"
  surface-warm: "#ececf0"
  gap: "#e9e9ee"
  sheet-hero: "#E2E1F4"
  text: "#1c1c1e"
  dim: "#5c5c58"
  border: "#e3e3e8"
  input-border: "#8e8e93"
  danger: "#B3261E"
  danger-soft: "#fde8e3"
  tag: "#5B3FC0"
  kind-impro-dot: "#9B7BF0"
  kind-impro-ink: "#5B3FC0"
  kind-mc-dot: "#F07A9B"
  kind-mc-ink: "#B23A5E"
  done-ink: "#17694A"
typography:
  body:
    fontFamily: "Noto Sans JP"
    fontSize: 16px
    lineHeight: 24px
  row-title:
    fontFamily: "Noto Sans JP"
    fontSize: 15px
    lineHeight: 22px
    fontWeight: 600
  meta:
    fontFamily: "Noto Sans JP"
    fontSize: 12px
    lineHeight: 18px
  hero-number:
    fontFamily: "Noto Sans JP"
    fontSize: 34px
    fontWeight: 700
    letterSpacing: -0.02em
rounded:
  card: 14px
  inner: 10px
  input: 8px
  sheet: 20px
  full: 9999px
spacing:
  page: 16px
  stack: 12px
---

## Overview

- 対象Space：SONOYO部屋（slug `sonoyo-setutorisuto-jin-xing-biao`）。スタイルは02。
- 見本：`design/screens/*.png`（390px、Museの下部バーの位置を斜線で表示）と、そのソース `design/mock-src/*.dc.html`。数値はソースが正。
- PC版は対象外。スマホ（390px）を先に仕上げる。

## 全画面共通

- Museの枠：独自の下部固定ナビを置かない（N0-1）。セクション切替はヘッダー直下のチップ4つ「ホーム／ライブ／曲／物販・ギャラ」。全部が1行に収まり、横スクロールしない。
- ヘッダー：左に画面名（22px／700）、右にsurface-warmの丸いメニューボタン（見た目36px・当たり44px）。シート連携（開く・読み込む・解除）はメニューシートに入れる。
- FAB：各セクション画面の主操作だけ。右下で `bottom: calc(82px + safe-area)`。ホームにはFABを置かない。
- 面：カードは白＋薄影。空・未登録の表示は灰色（gap）の面。色を地に塗らない。
- 大きな数字は主役だけ。補足の時刻（開場・開演など）は本文の1行で書く。

## 画面

| 画面 | 主役 | 中身 |
|---|---|---|
| ホーム（PhoneHome） | 次のライブ | 次のライブがある時だけ白カード（日付の大きな数字、タイトル、会場・開場・開演の1行、「セットリストを見る」）。無い時は灰色の1行「次のライブは未登録／前回 …」＋「ライブを追加」。下にアイディア。 |
| アイディア（ホーム内） | リスト | 各行：タイトル（太字）、詳細（2行まで）、#タグ（tag色・12px）、右端に「更新 12/14」か「追加 12/11」。上にタグの絞り込みチップ（すべて＋各タグ、単一選択）。見出し横の丸い＋で追加シート、行タップで編集シート。 |
| アイディア追加・編集（シート） | — | タイトル、詳細（任意）、タグ（スペース区切り＋既存タグをチップで付け外し）。編集時は下に追加日時・更新日時と削除。保存で更新日時を今に。 |
| ライブ一覧（PhoneLives） | 一覧 | 上に「次のライブは未登録」。月ごとの小見出しでグループ化（新しい順）。行：日にち＋曜日、タイトル、会場、右に小さくセットリスト項目数・ギャラ額。タップで詳細シート。FAB＝ライブを追加。 |
| ライブ詳細（PhoneEvent、全画面シート） | タイトル | 一覧の上に下から出る全画面シート。ヘッダー：×（元の画面へ戻る）、日付（大きな数字）、前後のライブ、編集。情報カード：出演、時間・料金・会場の定義リスト、地図ボタン。下にセットリスト／進行表の切替。チップは出さない。 |
| セットリスト（詳細内） | 合計分数 | 番号は灰色の丸（24px）。開演からの開始時刻の目安、曲名、分数。インプロ・MCは曲名の下に色の小さな四角＋種別文字。上に「42分・曲4・インプロ3・MC1・16:00〜16:42」。 |
| 進行表（PhoneSchedule） | タイムライン | 時刻・縦軸の点・項目・分数。SONOYOの出番（サウンドチェック含む）は点をprimary、項目を太字、「出番」の印。 |
| 曲リスト（PhoneSongs） | 一覧 | 番号なし。行：曲名＋下に入力済みの項目だけ「5分 ・ Am ・ ♩=92」。演奏回数・直近・合計は出さない。並べ替えボタン。FAB＝曲を追加。 |
| 曲を編集（PhoneSongEdit、シート） | — | 曲名、版（任意）、キー／テンポ／長さ（3列）、音色・機材メモ、メモ。ヘッダー「×／曲を編集／保存」、上の帯はsheet-hero。下に削除（確認あり、セットリストには残る）。 |
| 物販（PhoneSales） | 総売上 | 物販／ギャラの切替。総売上と販売数、商品（単価・個数・小計）、日付ごとの販売履歴。FAB＝販売を記録。 |
| ギャラ（PhoneFees） | 一覧 | 入力済みのものだけ。合計は出さない。行：日付、ライブ名、「受領済」（done-ink＋チェック）、金額。FAB＝ギャラを記録。 |

## データ（Googleシート）

- events／setlist／schedule／songs／販売履歴／商品リストは今の列のまま使う。
- 「River」はインプロ。songsシートの「Session(river)」は曲リストに出さない（シートからの削除はSaoriが判断）。
- 新しく ideas シートが要る：`id, title, detail, tags（スペース区切り）, created_at, updated_at`。
- ギャラは fee_status か fee_recorded が入っているものだけ表示。

## ガイドから外す項目と理由

- なし。
