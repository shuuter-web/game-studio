# Game Studio - Claude Code 運用ルール

このリポジトリは複数のゲームアイディアを試作・本制作するためのスタジオです。
役割ごとのサブエージェント（`.claude/agents/`）が分担して動きます。

この文書は全部の会話・サブエージェントに毎回自動で入る。ここには「消したら間違える」決まりと目次だけを置き、
道具の使い方や一覧は下の手順書に置く（DT-676。CLAUDE.md は自動で入っているので、依頼文で「読む」と頼み直さない）。

## 基本ワークフロー

1. **入口は producer**: 新規要望はまず producer に振る
2. **計画レビュー**: 実装前に Plan Mode で計画を確認
3. **ドキュメント駆動**: 重要判断は ADR、設計は TDD/GDD に残す
4. **小さく区切る**: 1機能 = 1ブランチ = 数コミット

## 作業ごとの手順書（該当する作業の前に必ず読む）

- **企画検討（Seed Sprint・企画書の公開）** → [`docs/process/seed-sprint.md`](docs/process/seed-sprint.md)
  - ユーザーがお題を出して案出しを頼んだら、明示がなくてもこの手順で回す
- **Dragon Tide 案帳（チケットの流れ・時刻・thread の書き方）** → [`docs/process/dragon-tide-board.md`](docs/process/dragon-tide-board.md)
  - 地域・竜種・特殊個体・ラッシュイベント・敵などの案は、チャットに並べず案帳に1案1チケットで出す
  - 案帳：https://claude.ai/artifact/QCAvoU291kLKCVQsKuQahX
  - 案帳のチケットを読む・書く・実装する前に読む
- **案帳の定時チェックの回し方（司令塔だけ）** → [`docs/process/dragon-tide-board-check.md`](docs/process/dragon-tide-board-check.md)（ふだん使わない手順は [`dragon-tide-board-check-rare.md`](docs/process/dragon-tide-board-check-rare.md)）
- **報告ポスト・ゲーム側の「📝」・案帳の本文の折りたたみ** → [`docs/process/dragon-tide-board-post.md`](docs/process/dragon-tide-board-post.md)（それらを触るときだけ）
- **Dragon Tide の道具とプレビューの落とし穴** → [`docs/process/dragon-tide-tools.md`](docs/process/dragon-tide-tools.md)
  - 道具：`dt-headless.mjs`（決定的に回して指紋を比べる＝リファクタの前後の確かめ）・`dt-run-stats.mjs`（ランの記録。`--perf` で重い場面）・
    `dt-perf-replay.mjs`（重い場面の再生と CPU の内訳）・`dt-bench.mjs`（攻撃の強さ）・`dt-capital-bench.mjs`（首都の硬さ）・
    `dt-probe.mjs`（新しい仕掛けの値と絵）・`dt-names.mjs`（名前の表）・`dt-review.mjs`（全画面の押せないボタン・はみ出し・訳し残し・でたらめ操作の試験）・`gen_sprite_cloud.py`（クラウドからの画像生成）・
    `finish_sprite_requests.py`（ChatGPT に依頼票で頼んだ絵の受け取りと仕上げ。ゲームに入れる絵は原則こちら・DT-688）
  - preview_* でプロトを確かめる前に必ず落とし穴の節を読む（screenshot はタイムアウト・canvas が 0 など）
  - 道具を自前で書く前に、ここに同じものがないかを見る
- **全体レビュー（視点を1つ決めて、時間いっぱいゲーム全体を良くする）** → [`docs/process/full-review.md`](docs/process/full-review.md)
  - Shooter が「全体レビュー」と言ったら、この手順で回す。視点の選択肢と過去の記録もここ。最初に最新の master から worktree を作り、その中の手順書を読む
- **エージェント一覧・ディレクトリ構造** → [`docs/process/studio-overview.md`](docs/process/studio-overview.md)

## コーディング規約（共通）
- TypeScript: strict、`any` 禁止
- 命名は省略しない
- コメントは「なぜ」を書く
- マジックナンバー禁止、データは `data/` に切り出し
- すべてのユーザー向け文字列は i18n を通す（ハードコード禁止）。
  ただし `prototypes/` の単一HTMLプロトは免除（インライン辞書可・本制作移行時に `locales/` へ抽出）

## コミットメッセージ
Conventional Commits 形式:
- `feat:` 新機能
- `fix:` バグ修正
- `docs:` ドキュメント
- `refactor:` リファクタリング
- `test:` テスト追加・修正
- `chore:` その他

## 大事な原則
- **エンジン非依存**: コアロジックはエンジンに依存しない層に置く
- **ローカライズ前提**: 全UIは多言語対応を最初から想定
- **データ駆動**: バランス調整がコード変更を伴わないようにする

## 検証（AIは自己申告で完了としない）

`prototypes/` を編集したら、機械が採点したうえで報告する。目視だけで「できました」と言わない。

```bash
node tools/check.mjs                              # 全プロト
node tools/check.mjs prototypes/dragon-tide/index.html
```

検査内容: 構文（`<script>` 抽出 → `node --check`、行番号はHTML基準に読み替え）/
`Math.random()` の直接呼び出し / 参照アセットの実在 / `GAME_VERSION` の形式 /
関数と同じ名前の局所変数がその関数を隠したまま呼んでいないか（呼ぶと実行時に落ちるが構文検査はすり抜ける）。
`Edit`・`Write`・`MultiEdit` の後に PostToolUse フックで自動実行され、失敗すると差し戻される
（`.claude/settings.json`）。検査を足したいときは `tools/check.mjs` の `CHECKS` に関数を追加する。

**Dragon Tide のファイルの分け方**（DT-639〜・くわしくは [`docs/process/dragon-tide-tools.md`](docs/process/dragon-tide-tools.md)）: 本体は `prototypes/dragon-tide/js/` の役割ごとのファイル（約110）。直すときは `js/` を直す。
ファイル名の頭が役割（`defs-` `map-` `region-` `enemy-` `dragon-` `fx` `render-` `ui-` `meta-` `run-`）で、新しい関数もこの分け方で置く。各ファイルの4行目が中身の説明（`head -4 prototypes/dragon-tide/js/*.js`）。
index.html の `<script src="js/…">` の並びが動く順なので変えない。ES モジュール（import/export）にしない（file:// とヘッドレスの道具が動かなくなる）。各ファイルの先頭は `"use strict";`。
別のファイルのトップレベルの処理から、後のファイルの関数・定数を読み込み時に呼ばない（読む前なので落ちる）。
**版を上げるときは `node tools/dt-set-version.mjs vX.Y.Z`**（DT-639 手直し）：`GAME_VERSION` と `<script src="js/…?v=…">` の `?v=` をまとめて書き換える。公開先（GitHub Pages）はファイルごとに数分キャッシュするので、版ごとに URL を変えないと更新の直後に新しい index.html と古い js/ が混ざって起動で落ちることがある。2つがずれていると `tools/check.mjs` が止める。
`tools/check.mjs` は、別々のファイルのトップレベルに同じ名前（function・const・let・class）を置いていないかも見る（let・const が重なると後のファイルが丸ごと読まれず、function が重なると黙って上書きされる。ファイルごとの構文検査ではすり抜けるため）

**乱数は決定性を壊さないこと**（Dragon Tide v0.38.0〜）:
ゲーム状態に影響する乱数は `random()`、見た目だけの乱数は `fxRandom()`、オートプレイの判断は `autoRandom()` を使う。
`Math.random()` の直接呼び出しは禁止（どうしても必要な行には `// allow-math-random`）。
分けている理由は、描画を間引いてもロジック側の乱数列がずれず、
**ヘッドレス実行と実プレイで同じランを再現できる**ようにするため。
`?seed=12345` でランを固定でき、現在のシードはHUDに出る。**不具合は再現シードとセットで報告する。**

関連コマンド: デプロイ一式は `/deploy-dragon-tide`、画像アセット生成は `/gen-game-asset`（`.claude/commands/`）。

**反映先の原則（Shooter指示）**: プロトタイプの変更は、検証（`tools/check.mjs` ＋ 必要な実測）が通ったら
**そのまま master に反映する**（ブランチで止めて確認を待たない）。ブランチに留めて確認リンクを渡すのは、
ステージ構成や進行の作り替えのような**よほど大きな更新のときだけ**。

**反映先の合言葉とプレビューリンク（Shooter指示）**:
- 反映先は Shooter の一言で決める。**「ブランチ」**＝作業ブランチにコミットして push し、そこで止める。
  **「マスター」**＝master にマージ（`--no-ff`）して push し、作業ブランチも master にそろえる。
  指定がなければ上の原則（検証が通れば master、よほど大きな更新だけブランチ）に従う。
- **反映先がどちらでも、報告には毎回プレビューリンクを付ける**。プレビューリンク＝push したコミットの
  githack 固定URL `https://raw.githack.com/shuuter-web/game-studio/<sha>/<パス>`
  （ブランチなら最新コミット、master ならマージコミットの sha）。
  ブランチ名や `master` で書いたURLはキャッシュで古い版が出ることがあるので使わない（sha 固定なら push 直後から確実に映る）。
