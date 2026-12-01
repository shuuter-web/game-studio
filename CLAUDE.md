# Game Studio - Claude Code 運用ルール

このリポジトリは複数のゲームアイディアを試作・本制作するためのスタジオです。
14体のサブエージェントが役割分担して動きます。

## エージェント一覧

### 司令塔
- `producer` - タスク分解と委譲、進捗管理

### 発想・選別（GDD前 / PLAYSEED段階）
- `idea-scout` - 種（PLAYSEED）の量産・発散、トレンド収集
- `greenlight-judge` - トライアングル判定による種の客観採点・足切り

### 企画・設計
- `game-designer` - コアメカニクス、ゲームループ
- `narrative-designer` - シナリオ、世界観、キャラクター
- `system-designer` - 数値バランス、経済、進行設計

### 技術
- `tech-lead` - アーキテクチャ、技術選定、レビュー
- `gameplay-engineer` - ゲームロジック実装
- `tools-engineer` - ビルド、CI/CD、開発環境
- `graphics-engineer` - 描画、シェーダー、最適化

### 体験
- `ui-ux-designer` - UI/UX設計
- `audio-director` - サウンドデザイン指示
- `localization-director` - 多言語対応設計

### 品質
- `qa-engineer` - テスト、品質保証

## 基本ワークフロー

1. **入口は producer**: 新規要望はまず producer に振る
2. **計画レビュー**: 実装前に Plan Mode で計画を確認
3. **ドキュメント駆動**: 重要判断は ADR、設計は TDD/GDD に残す
4. **小さく区切る**: 1機能 = 1ブランチ = 数コミット

## 作業ごとの手順書（該当する作業の前に必ず読む）

- **企画検討（Seed Sprint・企画書の公開）** → [`docs/process/seed-sprint.md`](docs/process/seed-sprint.md)
  - ユーザーがお題を出して案出しを頼んだら、明示がなくてもこの手順で回す
- **Dragon Tide 案帳（チケットの流れ・定時チェック）** → [`docs/process/dragon-tide-board.md`](docs/process/dragon-tide-board.md)
  - 地域・竜種・特殊個体・ラッシュイベント・敵などの案は、チャットに並べず案帳に1案1チケットで出す
  - 案帳：https://claude.ai/artifact/QCAvoU291kLKCVQsKuQahX
  - 案帳のチケットを読む・書く・実装する前、定時チェックのときに読む

## ディレクトリ構造

```
.
├── .claude/
│   ├── agents/          # サブエージェント定義
│   ├── commands/        # カスタムスラッシュコマンド
│   └── skills/          # スキル（/seed-sprint 等のワークフロー手順書）
├── docs/
│   ├── gdd/             # Game Design Documents
│   ├── tdd/             # Technical Design Documents
│   ├── decisions/       # ADR (Architecture Decision Records)
│   ├── narrative/       # 世界観・キャラクター・シナリオ
│   ├── system-design/   # 数値設計の意図
│   ├── ui/              # UI/UX設計
│   ├── audio/           # サウンド設計
│   ├── localization/    # 多言語化設計
│   ├── qa/              # テスト計画・バグ管理
│   ├── process/         # 作業ごとの手順書（Seed Sprint・案帳の運用）
│   └── roadmap.md       # マイルストーン
├── ideas/               # アイディア倉庫（GDD化前）
│   └── seeds/           # PLAYSEED 種（_template.md / PS-XXX.md）
├── prototypes/          # 試作（複数同時可）
├── projects/            # 本制作（複数同時可）
│   └── <project-name>/
│       ├── CLAUDE.md    # プロジェクト固有ルール
│       └── src/
├── data/
│   └── balance/         # 数値データ（CSV/JSON）
├── locales/             # 翻訳ファイル
└── tests/               # 自動テスト
```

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

**Dragon Tide のヘッドレス再生**（DT-542〜）: `node tools/dt-headless.mjs --seed 4242 --species random --advance-every 1500 --every 1000`
は時計・タイマーを差し替えてオートプレイを決定的に回し、1000歩ごとに状態の指紋を出す。
リファクタリング・整理の前後で同じ引数の出力が一致すれば挙動は変わっていない（変更前の版は `git worktree add --detach <スクラッチの場所>/dt-base HEAD` で別のフォルダにまるごと出し、`--file <スクラッチの場所>/dt-base/prototypes/dragon-tide/index.html` で渡す。終わったら `git worktree remove --force <スクラッチの場所>/dt-base`。DT-639 から index.html が `js/` のファイルも読むので、index.html 1枚だけを写す前のやり方だと今の `js/` を読んでしまい比べにならない）。

**Dragon Tide のファイルの分け方**（DT-639〜）: ゲームの本体は、今の JavaScript のまま `prototypes/dragon-tide/js/` のファイルに分けてある（v3.263.6 で分け終えた。index.html に残るのは HTML・CSS と、バージョン定数・デバッグの一括スイッチの小さなスクリプトだけ）。DT-671（v3.273.1）で中身を役割ごとのファイル（約110）に並べ直した。ファイル名の頭が役割：`defs-`（定義の表）・`map-`（地図作り）・`region-`（地域ごとの仕掛けと敵の動き）・`enemy-`（地域によらない敵）・`dragon-`（竜の群れ・攻撃・竜種・特殊個体）・`fx`（演出の動き）・`render-`（描画。地域の絵は `render-region-<地域>`）・`ui-`（DOM の画面）・`meta-`（保存・恒常強化・アンロック）・`run-`（ランの流れ）。地域 X を触るときは `map-regions.js`（地形と町の置き方）・`region-X.js`（動き）・`render-region-X.js`（絵）の3つを見る。新しい関数もこの分け方に合わせて置く。直すときは `js/` のファイルを直す。index.html の `<script src="js/…">` の並びが動く順なので並びを変えない。ES モジュール（import/export）にはしない（file:// で開くと読めず、手元で直接開く遊び方とヘッドレスの道具が動かなくなる）。各ファイルの先頭は `"use strict";`。`tools/check.mjs` は index.html が読む `js/` のファイルも検査し、`js/` を直したときもフックで同じプロトの index.html ごと検査する。移した後も、別のファイルのトップレベルの処理から、後のファイルの関数・定数を読み込み時に呼ばないこと（読む前なので落ちる。読み込み時に呼ぶ関数は、呼ぶファイルより前のファイルか同じファイルに置く）。
どのファイルに何があるかは各ファイルの4行目（頭の説明の1行）に書いてある（`head -4 prototypes/dragon-tide/js/*.js` で一覧になる）。
**版を上げるときは `node tools/dt-set-version.mjs vX.Y.Z`**（DT-639 手直し）：`GAME_VERSION` と `<script src="js/…?v=…">` の `?v=` をまとめて書き換える。公開先（GitHub Pages）はファイルごとに数分キャッシュするので、版ごとに URL を変えないと更新の直後に新しい index.html と古い js/ が混ざって起動で落ちることがある。2つがずれていると `tools/check.mjs` が止める。
`tools/check.mjs` は、別々のファイルのトップレベルに同じ名前（function・const・let・class）を置いていないかも見る（let・const が重なると後のファイルが丸ごと読まれず、function が重なると黙って上書きされる。ファイルごとの構文検査ではすり抜けるため）

画面は既定で描かずに回す（DT-615・描くより10倍以上速い。描いても同じ指紋になる）。描画の中で状態が変わっていないかを見るときは `--render` を付けて比べる。
オートプレイの判断（線を引く間・狙い・カード・国選び）は `autoRandom()`（v3.192.0〜。ロジック・見た目とは別の3本目の乱数）を使う。`fxRandom()` を使うと描画の有無で判断がずれ、描かずに回したランが実プレイと違うランになる。

**Dragon Tide のランの記録**（DT-615〜）: `node tools/dt-run-stats.mjs --species all --seeds 1,2,3 --parallel 4 --out runs.json`
は、オートプレイでランを最初から最後まで（デバッグの「▶ 警戒度を上げる」は押さずに）描かずに回し、1ランごとの記録（ステージごとの長さ・警戒度が上がった時刻・首都を落とした時刻・全滅と最後に落とした相手・30秒ごとの群れの数とレベル・取った強化カードと進化・特殊個体・ランの結果）を JSON に書き、竜種ごとの表を出す。
1ステージ30分（`--stage-limit-min`）・建物が5分減らない（`--stall-min`）・ラン全体4時間（`--run-limit-min`）で打ち切り、打ち切ったことも記録に残す。数値を変える案は `--file` に写しを渡して同じ `--species`・`--seeds` で比べる。
AI の腕前は人と違うので、数字は前後・竜種どうし・地域どうしの比べに使う（難しさの絶対の高さは Shooter の実プレイで合わせる）。

**Dragon Tide の重い場面**（DT-638〜）: `dt-run-stats.mjs` に `--perf` を付けると、ゲームの1秒ごとにロジック1歩と描画1枚の本物の時間を測り、
ランごとに重い場面の上位（盤面の竜・建物・敵・弾・火の粉・火の数つき）を記録して、最後に全ランの重い順の一覧と開き直す引数を出す。
`node tools/dt-perf-replay.mjs --species fire --seed 1 --at-ms 126000 --profile --shot heavy.png` は、その場面まで描かずに早送りしてから毎歩描いて測り、
CPU の使い方の上位（描画の命令は呼んだ関数つき・行は index.html の行）と絵を出す。直すときは直す前と後を同じ機械でこれで比べる。
クラウドの Chromium は GPU を使わない描画なので、描画の時間は実機より重く出る（場面どうし・前後の比べに使う）。

**Dragon Tide の攻撃の強さの計測**（DT-550〜）: `node tools/dt-bench.mjs --all-species` / `--all-specials` は、街を1つだけ残し
（撃ってこない・倒れたら10秒で建て直す）、群れ20匹で決まった線（輪・薙ぎ・真ん中で離す）を60秒引いて、竜1匹・特殊個体1体の1秒の傷を表にする。
オートプレイでの計測は群れの増え方や狙いの癖で竜種ごとに大きくずれるので、強さの比較はこちらで行う。
ほかの竜の一撃を強める特殊個体（煽る風・穿つ楔など）の組み合わせは `--combos --species crimson,shark --sets "なし=;両方=wake,wedge"` で群れ全体の傷を比べる（DT-607）。数値を変える案は `--file` に書き換えた写しを渡して先に測る。

**Dragon Tide の首都の硬さの計測**（DT-594〜）: `node tools/dt-capital-bench.mjs --era 0 --flock 150 --overflow 150 [--setup "stageCards.cat_shot=3"]`
は、首都だけを残して（撃たない・HP無限）群れで輪を引き続け、1秒の傷と「首都の最大HP÷1秒の傷」（落とすまでの秒数）を出す。首都の強さを変えるときはこれで測る。

**Dragon Tide の新しい仕掛けの確かめ**（DT-333〜）: `node tools/dt-probe.mjs --stage 0,16 --ticks 1500 --probe "bombBalls.length" --shot out.png`
は、決まった時代・地域（番号は `STAGE_SHAPES` の順）でオートプレイを回し、式の値と画面の絵を取る（`--setup`・`--each` で群れを置き直せる）。
指紋を比べる `dt-headless.mjs` と違い、新しい地域・敵が動いているか・どう見えるかを見るための道具。

**Dragon Tide の名前の表**（DT-635〜）: `node tools/dt-names.mjs` は、ゲームを開いて竜種・特殊個体・敵・強化カード・アーティファクト・地域の内部の名前・画面の名前・図鑑に載っているかを `docs/narrative/dragon-tide-names.md` に書き出し、図鑑の抜けとデバッグの名札のずれを一覧にする。名前を足す・変えたら作り直す。

**クラウド（定時チェック）からの画像生成**（DT-579〜）: `python3 tools/gen_sprite_cloud.py <out.png> "<描写>" [長辺px]`
（生成→緑抜き→余白詰め→縮小。`pip` が要るときは `python3 -m pip install numpy pillow`）。`tools/gen_*_sprite.sh` は手元の Windows 用でクラウドでは動かない。

**乱数は決定性を壊さないこと**（Dragon Tide v0.38.0〜）:
ゲーム状態に影響する乱数は `random()`、見た目だけの乱数は `fxRandom()` を使う。
`Math.random()` の直接呼び出しは禁止（どうしても必要な行には `// allow-math-random`）。
分けている理由は、描画を間引いてもロジック側の乱数列がずれず、
**ヘッドレス実行と実プレイで同じランを再現できる**ようにするため。
`?seed=12345` でランを固定でき、現在のシードはHUDに出る。**不具合は再現シードとセットで報告する。**

## プロトタイプ検証の既知の落とし穴（preview_* ツール）

`prototypes/` の単一HTMLゲームを Claude Code のプレビューで検証するときの実証済みの罠。
時間を溶かした実績があるので必ず先に読むこと。

- **`preview_screenshot` は必ずタイムアウトする**。見た目検証は `preview_eval` でのピクセル解析
  （オフスクリーンcanvasの `getImageData`）や状態検査で代替する
- **プレビューでは canvas サイズが 0（viewH=0）** になり、画面座標に依存する入力ハンドラ
  （UIゾーン判定など）が早期returnする。入力テストは `viewW/viewH` を実機相当（390/844）に
  設定してから行うか、入力フラグ（`isDrawing` 等）を直接立ててロジックだけ検証する
- **実行時FPSは計測不能**（バックグラウンドスロットリングで `fpsEma` 等が0〜数fpsに張り付く）。
  性能judgeはコード構造（per-frameの計算量・描画呼び出し数）で行い、実測はユーザーの実機に委ねる
- **`window.location.reload()` 直後の `preview_eval` はレースで旧コードを掴む**ことがある
  （"Inspected target navigated or closed" エラー、または古い関数定義）。リロード後は
  関数ソース（`fn.toString()`）に新コードの目印が含まれるか確認してから検証を始める
- **構文チェックは手で書かない**: `node tools/check.mjs <path>` を使う（BOMなしUTF-8での抽出も
  行番号の読み替えも中でやっている）。PowerShell の `Out-File` はUTF-16になり文字化けで誤判定するため、
  自前で抽出しようとしないこと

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
