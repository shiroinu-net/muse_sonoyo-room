# Space 改修 brief — SONOYO部屋（スマホUI作り直し）

## 要件・範囲・担当・受け入れ条件

- 要件：SONOYO部屋のスマホ画面を、`examples/sonoyo/screens/` の見本どおりに作り直す。見本は Saori と確認済み。
- 範囲：ホーム（アイディア含む）、ライブ一覧、ライブ詳細シート（セットリスト／進行表）、曲リスト、曲の編集シート、物販、ギャラ、アイディアの追加・編集シート、メニューシート（シート連携）。PC幅は崩れなければよく、作り込みは対象外。
- 担当：あんこ（実装・検証）。見た目の判断で迷ったら fig に質問する。
- 受け入れ条件：
  - 各画面が見本と同じ構成・項目・順番になっている
  - 独自の下部ナビがなく、FAB・シート下端・最後の内容がMuseの下部バーに隠れない
  - アイディアの追加・編集・削除・タグ絞り込みが動き、ideas シートに保存される
  - 下の「完了条件」を満たす

## Space UI 必須材料

- 対象スタイル：02
- 主役：`design/DESIGN.md` の「画面」の表のとおり
- 色面の意味：インプロ＝lilac、MC＝rose、出番＝lilac、受領済＝mint-ink。地には塗らない
- ナビ：ヘッダー直下のチップ4つ。独自の下部固定ナビは置かない（N0-1）
- ガイド：shiroinu-net/muse_space-styleguide の `styleguide.md`（ブランチ `style02-character-and-muse-frame`、PR #2。N0・V-FRAME・Style 02「表情」・V-02X が入っている）
- スタイル別DESIGN：`DESIGN-style02.md`（同じブランチ）
- 対象SpaceのDESIGN.md：このリポジトリの `design/DESIGN.md`（正本）
- 見本キャプチャ：`design/screens/*.png`（390px、2026-12-14）。ソースは `design/mock-src/*.dc.html`
- データ：共有用Googleシート（events／setlist／schedule／songs／販売履歴／商品リスト）。ideas シートを新しく足す
- コードはこのリポジトリ（shiroinu-net/muse_sonoyo-room）に移す（実データ・認証情報は含めない）

## 注意

- シートへのシート追加（ideas）はしてよい。既存の列やシート、行の削除・名前変更は Saori の確認を取ってから。
- 「Session(river)」はシートに残したまま、曲リストには出さない。
- 見本のアイディア3件はレイアウト用のサンプル。実データには入れない。
- 見本キャプチャはWebフォントが読めない環境で撮ったため、書体はNoto Sans JPの代替表示。実装はNoto Sans JPを使う。

完了条件：phone_width_space_check→space_style_check。FAIL／目視未確認を残さない。
完了報告に `スタイル確認：Style 02／機械 FAIL x・WARN y・SKIP z／目視 OK|NG|未確認` を1行記載。
