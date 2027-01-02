# Dragon Tide の道具とプレビューの落とし穴

（2026-12-02 に CLAUDE.md から移した・案帳 DT-676。CLAUDE.md を短くして、全部の会話・サブエージェントが毎回読む量を減らすため。道具の使い方はここが正本。CLAUDE.md には1行ずつの目次だけを置く）
道具を自前で書く前に、ここに同じことをする道具がないかを見る。

## ファイルの分け方（くわしく）

**Dragon Tide のファイルの分け方**（DT-639〜）: ゲームの本体は、今の JavaScript のまま `prototypes/dragon-tide/js/` のファイルに分けてある（v3.263.6 で分け終えた。index.html に残るのは HTML・CSS と、バージョン定数・デバッグの一括スイッチの小さなスクリプトだけ）。DT-671（v3.273.1）で中身を役割ごとのファイル（約110）に並べ直した。ファイル名の頭が役割：`defs-`（定義の表）・`map-`（地図作り）・`region-`（地域ごとの仕掛けと敵の動き）・`enemy-`（地域によらない敵）・`dragon-`（竜の群れ・攻撃・竜種・竜傑）・`fx`（演出の動き）・`render-`（描画。地域の絵は `render-region-<地域>`）・`ui-`（DOM の画面）・`meta-`（保存・恒常強化・アンロック）・`run-`（ランの流れ）。地域 X を触るときは `map-regions.js`（地形と町の置き方）・`region-X.js`（動き）・`render-region-X.js`（絵）の3つを見る。新しい関数もこの分け方に合わせて置く。直すときは `js/` のファイルを直す。index.html の `<script src="js/…">` の並びが動く順なので並びを変えない。ES モジュール（import/export）にはしない（file:// で開くと読めず、手元で直接開く遊び方とヘッドレスの道具が動かなくなる）。各ファイルの先頭は `"use strict";`。`tools/check.mjs` は index.html が読む `js/` のファイルも検査し、`js/` を直したときもフックで同じプロトの index.html ごと検査する。移した後も、別のファイルのトップレベルの処理から、後のファイルの関数・定数を読み込み時に呼ばないこと（読む前なので落ちる。読み込み時に呼ぶ関数は、呼ぶファイルより前のファイルか同じファイルに置く）。
どのファイルに何があるかは各ファイルの4行目（頭の説明の1行）に書いてある（`head -4 prototypes/dragon-tide/js/*.js` で一覧になる）。

## ヘッドレス・計測の道具

**Playwright**（2026-12-28〜）: ブラウザを使う道具は、`tools/dt-playwright.mjs` が元のフォルダとほかの worktree の `node_modules` まで探すので、新しい worktree でもそのまま動く。`NODE_PATH` の指定は要らない。
git の外（スクラッチなど）に写した道具からは探せない。比べたい版は、道具を写さずに `--file` で渡す。

**オートプレイの数字の限り**：線を一瞬で引いて離すので、「指を置いている間」に働く技は出ない。土竜は一度も潜らず、突き上げが0回になる（2026-12-28 に数えた・案帳 DT-888）。
こういう竜種の強さは `dt-bench.mjs`・`dt-capital-bench.mjs` の `--pattern hold` で測る。数字がおかしいと思ったら、まずその技が何回出たかを数える。

**Dragon Tide のヘッドレス再生**（DT-542〜）: `node tools/dt-headless.mjs --seed 4242 --species random --advance-every 1500 --every 1000`
は時計・タイマーを差し替えてオートプレイを決定的に回し、1000歩ごとに状態の指紋を出す。
リファクタリング・整理の前後で同じ引数の出力が一致すれば挙動は変わっていない（変更前の版は `git worktree add --detach <スクラッチの場所>/dt-base HEAD` で別のフォルダにまるごと出し、`--file <スクラッチの場所>/dt-base/prototypes/dragon-tide/index.html` で渡す。終わったら `git worktree remove --force <スクラッチの場所>/dt-base`。DT-639 から index.html が `js/` のファイルも読むので、index.html 1枚だけを写す前のやり方だと今の `js/` を読んでしまい比べにならない）。

`--species` は未解放の竜種でもその竜種で回り、報告の行に実際の竜種が出る（DT-841。それより前は未解放の竜種を指定すると別の竜種で回っていた。前の出力とは指紋が違うので、比べるときは両方の版を今の道具で回す）。

画面は既定で描かずに回す（DT-615・描くより10倍以上速い。描いても同じ指紋になる）。描画の中で状態が変わっていないかを見るときは `--compare-render` を付ける。描くランと描かないランを並べて回し、指紋が食い違ったら終了コード 1 で止まる（案帳 DT-905）。
描画の関数（`render-*.js`）から、ゲーム側の表や値を消したり書き換えたりしない。期限切れの片づけもロジック側（`update…`）で行う。v3.509.0 までは、鉄鎖の竜傑の鉄球を描画が片づけていて、描くかどうかで別のランになっていた。
オートプレイの判断（線を引く間・狙い・カード・国選び）は `autoRandom()`（v3.192.0〜。ロジック・見た目とは別の3本目の乱数）を使う。`fxRandom()` を使うと描画の有無で判断がずれ、描かずに回したランが実プレイと違うランになる。

**Dragon Tide の絵の軽い写し**: `python tools/gen_dt_webp.py`（変わった絵だけ作り直す。数秒）

- ゲームは `assets/*.png` ではなく、それを WebP にした写し `assets/webp/*.webp` を読む（45MB → 12MB。10Mbps での起動が約36秒 → 約12秒）。写しが無い・読めない絵は PNG を読む。
- **PNG を差し替えた・足したら、この道具を動かして `assets/webp/` と `js/defs-webp.js` も一緒にコミットする。** 忘れると差し替える前の絵が出るので、`tools/check.mjs` が止める（新しく足した PNG は止めない。写しができるまで PNG のまま読む）。
- 元の絵は PNG のまま。仕上げの道具はこれまでどおり PNG を読み書きする。コードで絵の URL を使うときは `gameImageUrl("assets/….png")` を通す。

**Dragon Tide の全体レビューの試験**（2026-12-26〜）: `node tools/dt-review.mjs <prepare|all|screens|keys|monkey|soak|load>`

- `prepare`：始める前の確かめ。`origin/master` より古くないか・コミットしていない変更・Playwright の場所・計測を同時に回してよい本数を出す。
- `all`：`screens`・`keys`・`monkey`・`soak` を同時に回す（ブラウザ4つ）。
- `screens`：タイトル・オプション・図鑑・チャレンジ・強化ツリー・竜選び・ラン中・レベルアップ・一時停止・敗北・完走・国を滅ぼした後のモノローグの12画面を、4つの大きさ×日英で一巡し、
  押せないボタン（見えないものが上に重なっている）・画面の外に切れたボタン・英語での訳し残し・エラーを探す（約20秒）。`--shots <フォルダ>` で絵も撮る。`--notch` は横向きのノッチ（`--sizes 844x390` などと使う）。
- `keys`：キーボードだけでタイトルから次のステージまで進めるか。`monkey`：ゲームパッドのボタンをでたらめに押し続ける（`--seeds`・`--steps`）。
- `soak`：オートで何ステージも進めてエラーを探し、途中の保存から同じランに戻れるかも見る（`--species`・`--stages`。首都は試験で落とす）。
- `load`：遅い回線（`--mbps 10`）でタイトルが出るまでの秒数と通信量。`--no-webp` は絵の軽い写しが読めないとき。
- 問題があれば一覧を出して終了コード 1。`--file` で変更前の版も調べられる（Esc で窓を閉じられるようになった v3.452.0 より前の master では動かない）。
- CSS の動きを切って調べるので、動きの途中の見た目は分からない。文字だけのはみ出し・重なりも拾わないので、`--shots` の絵を目でも見る。
- 新しい画面を足したら `runScreens` にも足す。

**Dragon Tide のランの記録**（DT-615〜）: `node tools/dt-run-stats.mjs --species all --seeds 1,2,3 --parallel 4 --out runs.json`
は、オートプレイでランを最初から最後まで（デバッグの「▶ 警戒度を上げる」は押さずに）描かずに回し、1ランごとの記録（ステージごとの長さ・警戒度が上がった時刻・首都を落とした時刻・全滅と最後に落とした相手・30秒ごとの群れの数とレベル・竜の覚醒・竜傑の加入・竜傑の進化と合成・王なる卵の力（別々の一覧）・ランの結果）を JSON に書き、竜種ごとの表と、群れが強くなる出来事ごとの「1分あたりの回数」の表を出す。竜の覚醒と竜傑の加入・進化は別々の仕組みなので、まとめて「カード」と数えない（2026-12-28 Shooter）。
1ステージ30分（`--stage-limit-min`）・建物が5分減らない（`--stall-min`）・ラン全体4時間（`--run-limit-min`）で打ち切り、打ち切ったことも記録に残す。数値を変える案は `--file` に写しを渡して同じ `--species`・`--seeds` で比べる。
AI の腕前は人と違うので、数字は前後・竜種どうし・地域どうしの比べに使う（難しさの絶対の高さは Shooter の実プレイで合わせる）。

**地域どうしの難しさを比べる**: `dt-run-stats.mjs` に `--setup "debugStartStage(2, 9)" --max-stages 1`（時代3・光線の高原だけを、何も持たずに始めて1か国で止める）。
1シードでは勝ち負けがひっくり返るので、竜種とシードを複数回して、敗北と全滅の数で比べる。走る首都（軌道）は `dt-capital-bench.mjs --shape 6 --follow 1.2`、AI に線を引かせるなら `--pattern auto`。

**Dragon Tide の重い場面**（DT-638〜）: `dt-run-stats.mjs` に `--perf` を付けると、ゲームの1秒ごとにロジック1歩と描画1枚の本物の時間を測り、
ランごとに重い場面の上位（盤面の竜・建物・敵・弾・火の粉・火の数つき）を記録して、最後に全ランの重い順の一覧と開き直す引数を出す。
`node tools/dt-perf-replay.mjs --species fire --seed 1 --at-ms 126000 --profile --shot heavy.png` は、その場面まで描かずに早送りしてから毎歩描いて測り、
CPU の使い方の上位（描画の命令は呼んだ関数つき・行は index.html の行）と絵を出す。直すときは直す前と後を同じ機械でこれで比べる。
描画のどこが重いかは `--profile` ではなく `--steps`（render の工程ごとの時間）で見る。canvas の描画は溜めてから後でまとめて実行されるので、`--profile` では前のコマの分まで `drawTiledLayer` の drawImage に載って見える。
道具はどれも、file:// でも絵の画素を読める指定でブラウザを開く（`dt-harness.mjs`）。読めないと砕けた建物のかけらの出発位置が公開ページと変わり、同じシードでも別のランになる。この指定を入れる前の指紋・計測とは、途中から数字が合わない。
クラウドの Chromium は GPU を使わない描画なので、描画の時間は実機より重く出る（場面どうし・前後の比べに使う）。
道具は既定で画素比 1 の画面で開く。スマホ（画素比 2〜3。ゲームは 2 までで描く）に近い重さ・見え方で測るときは、環境変数 `DT_DPR=2` を付ける（`dt-harness.mjs` を使う道具すべて。DT-694。竜の絵を焼く大きさと描く画素の数が変わるので、絵の細かさを変える直しはこれで比べる）。

**Dragon Tide の攻撃の強さの計測**（DT-550〜）: `node tools/dt-bench.mjs --all-species` / `--all-specials` は、街を1つだけ残し
（撃ってこない・倒れたら10秒で建て直す）、群れ20匹で決まった線（輪・薙ぎ・真ん中で離す）を60秒引いて、竜1匹・竜傑1体の1秒の傷を表にする。
オートプレイでの計測は群れの増え方や狙いの癖で竜種ごとに大きくずれるので、強さの比較はこちらで行う。
ほかの竜の一撃を強める竜傑（煽る風・穿つ楔など）の組み合わせは `--combos --species crimson,shark --sets "なし=;両方=wake,wedge"` で群れ全体の傷を比べる（DT-607）。数値を変える案は `--file` に書き換えた写しを渡して先に測る。
`--patterns hold` は薙ぎと同じ線を引いて指を2.5秒置いたまま（描いている間）にしてから離す（DT-716。ほかの線は一瞬で引いて離すので、土竜の「描いている間は地中」のような指を置いている間の動きが測れない。既定の表には入れていない）。
`--patterns over,trace` は町の上に線を描き続ける（over＝町の上の輪・trace＝立っている建物を近い順になぞる。DT-852）。鬼火のように線の上だけを焼く竜種は、既定の線では弱く出るのでこちらで比べる（既定の表には入れていない。全竜種の数字は `dragon-tide-species.md` の 3-z8）。

**Dragon Tide の町の種類の攻略時間**（DT-741〜）: `node tools/dt-town-bench.mjs --species fire,crimson,gargoyle,cannon --seeds 4242,7,31 [--kinds plain,stone,shield,smoke,cannon,wind,net] [--flock 20]`
は、地図を作るときに地図の真ん中に近い「種類の付いていない格上の街」を1つ選んで測る種類に組み替え（plain＝そのまま・net＝投網塔を1基足す）、ほかの建物・敵を消して、無敵で数を固定した群れに線（sweep＝薙ぎ・ring＝町の上を回る輪）を引かせ、町が陥落する（7割）までの秒数を測る。
竜種×種類の表に、線の速い方の「シード×入る向き（西・北・東・南）」の平均と、素の格上の街に対する倍率を出す。町の種類・その仕掛けの数値を変えるときはこれで前後を比べる（DT-717 の目安：苦手な町 ×1.3〜1.6・得な町 ×0.8〜1.0。**おおまかな目安で、守る数値ではない**。外れているだけで直さず、プレイ感で決める。12/27 Shooter・DT-855）。
`--detail`（DT-855）を付けると、仕掛けが実際にどれだけ働いたかも出す：盾の街＝群れの傷のうち盾の列の兵へ向いた・盾で止まった割合と押し返しの回数、風の街＝風に流されていた割合・どれか1基の扇が群れを向いていた割合・塔が全部倒れたか、煙の街＝煙の中にいた割合。倍率が動かないときに、仕掛けが当たっていないのか、当たっても効かないのかを見分ける。
鯨竜のように指を置いている間にためる竜種は `--patterns hold` で測る（DT-849。既定の線は一瞬で引いて離すので、水流が出ない）。時代3からは、測る町の町壁も残して測る。

**Dragon Tide の首都の硬さの計測**（DT-594〜）: `node tools/dt-capital-bench.mjs --era 0 --flock 150 --overflow 150 [--setup "stageCards.cat_shot=3"]`
は、首都だけを残して（撃たない・HP無限）群れで輪を引き続け、1秒の傷と「首都の最大HP÷1秒の傷」（落とすまでの秒数）を出す。首都の強さを変えるときはこれで測る。
`--pattern hold`（DT-838）は、首都の手前に群れを置き、指を2.5秒置いてから離すのを繰り返す（鯨竜の水流のように、ためて離す攻撃を測る。既定の輪は一瞬で引いて離すので、ためる攻撃は出ない）。
`--pattern over`（DT-852）は、首都の上に小さい輪を描き続ける（鬼火のように、線の上だけを焼く竜種を測る。既定の輪は首都の外側を回る）。

**計測の道具で線を引くとき**（DT-848）: `cam` を動かして `worldToScreen` → `beginDraw`・`inputMove` と自前で書かない。ゲームは指の位置を「画面に最後に映したカメラ」（`shownView`）で地図に直すので、
ランの始めの寄り・群れが散ったときの引きの間は `cam` と別になり、線が狙いから外れる。`dt-harness.mjs` の `__dtStroke(中心, 地図の点の配列, { hold })` を使う（作るのも読むのも `cam` にそろえ、引いた線を狙いと照らし合わせて、0.5px よりずれたらエラーで止まる）。
線を何歩もかけて指で引くように引くとき（映像）は `__dtFingerDown(点)`・`__dtFingerMove(点)`・`__dtFingerUp()`（DT-849。映っているカメラで作って読むので、指の輪が線の先に見える）。
線を引く道具は全部これに直した（`dt-bench`・`dt-capital-bench` は DT-848、`dt-town-bench`・`dt-codex-scenes`・`dt-pv` は DT-849。直す前のずれは最大で順に 約6900px・301px・430px）。
v3.316.0（読み方が変わった版）から DT-848 までに `dt-bench`・`dt-capital-bench` で、DT-849 までに `dt-town-bench` で測った数字は、直した後の数字と比べない。
図鑑の竜傑の絵（`assets/codex/special_*.jpg`）と PV は、直す前の道具で撮ったもののまま（見せたいものは映っている）。次に撮り直すと竜の動きが変わる。使うコマの番号は、直した後の候補から選び直してある。

**竜種選択の実演の確かめ**（DT-813〜）: `node tools/dt-species-demo-check.mjs [--species fire,frog] [--shots 出力フォルダ]`
竜種選択の窓（`js/ui-species-demo.js`）は、ゲームの攻撃の処理と描画をそのまま、グローバルの中身を実演用に差し替えて動かしている。
この道具は全竜種の実演を1回ぶん回し、ゲームのグローバルと乱数が1つも変わっていないこと・落ちないことを見る。
**竜種の攻撃に新しいグローバルの状態（let・配列など）を足したら必ず走らせ**、「変わった」に名前が出たら `ui-species-demo.js` の
`DEMO_LETS`（let のもの）か `demoContainers`（const の配列・Map・まとめの値）に足す。竜種を足したら `SPECIES_DEMO_SCENES` に場面を足す（無ければ火竜と同じ場面になる）。

**Dragon Tide の新しい仕掛けの確かめ**（DT-333〜）: `node tools/dt-probe.mjs --stage 0,16 --ticks 1500 --probe "bombBalls.length" --shot out.png`
は、決まった時代・地域（番号は `STAGE_SHAPES` の順）と竜種（`--species`。DT-691 から解放していない竜種もそのまま使う）でオートプレイを回し、式の値と画面の絵を取る（`--setup`・`--each` で群れを置き直せる）。
指紋を比べる `dt-headless.mjs` と違い、新しい地域・敵が動いているか・どう見えるかを見るための道具。

**Dragon Tide の撮影用の非表示**（DT-772 手直し・12/22 Shooter「デバッグ撮影用の機能として各種非表示を」）: 画面の描画だけを種類ごとに止める（動き・乱数は変えない）。
デバッグパネルの「🙈 撮影用の非表示…」で1つずつ切り替えるか、URL に `?hide=breath,dragons`（`?hide=all` で全部）を付けて開く。
種類（`js/debug-panel.js` の `CAPTURE_HIDE_ITEMS`）：`dragons`（普通の竜。竜傑は残る）・`breath`（竜の攻撃：ブレス・弾・爆弾・爪・突進。竜傑自身のブレスも）・`fire`（燃える建物の火・煙）・`explosions`（爆発の炎）・`particles`（当たりの粒）・`pickups`（経験値の粒・卵）・`eggMarks`（卵の印）・`hpBars`・`enemies`（動く敵）・`enemyShots`（敵の弾）・`trail`（引いた線・指の輪）・`text`（文字・ダメージの数字）・`ui`（HUD。版の表示はパネルの入口なので残る）。
描画の関数から `captureHidden("key")` で見る。新しい描画を足して撮影で邪魔になりそうなら、近い種類の `captureHidden` で囲む（新しい種類は `CAPTURE_HIDE_ITEMS` に1行足す）。

**Dragon Tide の図鑑の竜傑の演出の絵**（DT-697〜）: `DT_DPR=2 node tools/dt-codex-scenes.mjs` は、竜傑ごとにその竜傑を1体だけ（煽る風・癒し手・軍鼓のようにほかの竜に効く竜傑は、効く相手の火竜を3匹だけ連れて。SCENES の `others`）小さな町のまわりを回し、上の撮影用の非表示で竜の攻撃（竜傑自身のブレスも）・火・爆発・粒・拾い物・卵の印・HP の棒・動く敵・敵の弾・線・文字・HUD を隠して（DT-772。その竜傑に要るものだけ SCENES の `show` で残す。例：暴食・凍て霧・結界線は敵の弾、ロケットマンは爆発）、決まったコマでその竜傑のまわりを撮って `prototypes/dragon-tide/assets/codex/special_<key>.jpg`（240px 角）に書く（図鑑の竜傑の行の「ゲーム中の見え方」の絵）。
`--keys heal,aim` で一部だけ、`--candidates <フォルダ>` で全コマを候補として書き出す（演出が変わって撮り直すとき、候補を見てから道具の中の `SCENES` のコマの番号を選び直す）。竜傑を足したら `SCENES` に1行足す。

**Dragon Tide の PV**（DT-711〜）: `node tools/dt-pv.mjs capture --work <作業> [--clean]` → `music --work <作業>` → `compose --work <作業>` で、
`prototypes/dragon-tide/pv/` のゲームプレイ映像（HUD つき・字幕なし）とプロモーション映像（`--clean` で撮った HUD なしの画面・タイトルと字幕入り）を作り直す（見るページは同じ場所の `index.html`）。
場面（竜種・時代・地域・群れの数・撮る秒）は `dt-pv.mjs` の `SCENES`、切り方・字幕・楽団の段は `dt-pv-edit.mjs` の `EDITS`。1280×720（CSS 960×540 を画素比 4/3）で、時計を手で進めて2歩ごとに1枚撮る（同じ版なら同じ絵）。
音はゲームの BGM を OfflineAudioContext で書き出し、撮ったときに記録した効果音を同じ時刻に鳴らす。字幕の名前・文はゲームの正式な名前と一文を使う。撮るのに5分ほど・組むのに3分ほど。

**Dragon Tide の名前の表**（DT-635〜）: `node tools/dt-names.mjs` は、ゲームを開いて竜種・竜傑・敵・強化カード・アーティファクト・地域の内部の名前・画面の名前・図鑑に載っているかを `docs/narrative/dragon-tide-names.md` に書き出し、図鑑の抜けとデバッグの名札のずれを一覧にする。名前を足す・変えたら作り直す。2回目（v3.280.0）から、改名した名前の古い呼び名（道具の中の `OLD_NAMES`）が画面の文・図鑑・js/ のコメントに残っていないかと、英語の名前も並べる。**名前を変えたら `OLD_NAMES` に1行足す**。

**Dragon Tide の音の自動検査**（DT-891）: `node tools/dt-audio-check.mjs`（約50秒）は、実際の音の回路で全曲の譜面と `bgm.json` の曲ファイルを書き出し、読み込めるか・無音・音割れ・ミュート・効果音の独立を調べる。`js/audio.js`・`music.json`・曲ファイルを変えたら回す。1曲だけなら `--song metro`。好みの良し悪しは分からない。「… is not defined」で止まったら、その変数を道具の中の代わりの値に足す。

**クラウド（定時チェック）からの画像生成**（DT-579〜）: `python3 tools/gen_sprite_cloud.py <out.png> "<描写>" [長辺px]`
（生成→緑抜き→余白詰め→縮小。`pip` が要るときは `python3 -m pip install numpy pillow`）。`tools/gen_*_sprite.sh` は手元の Windows 用でクラウドでは動かない。

**ChatGPT に絵を頼む（依頼票）**（DT-688・2026-12-03 Shooter と合意「月額課金の枠でやりたいので、A の方向で」）:
ChatGPT は案帳に届かず、クラウドに OpenAI の鍵も無いので、リポジトリの依頼票でやり取りする。ChatGPT 向けの手順書は
`prototypes/dragon-tide/assets/requests/README.md`（英語。ChatGPT がそのまま読んで動く）、書式は同じ場所の `TEMPLATE.md`。
- **使い分け**：ゲームに入れる絵は、原則 ChatGPT に依頼票で頼む（Shooter の希望。Gemini の API ではなく ChatGPT の月額の枠を使うため）。
  Gemini（`gen_sprite_cloud.py`）を使うのは、ChatGPT に2回頼んでも使える絵が届かないとき・Shooter が Gemini を指定したときだけ。
  **見本の A・B・C も ChatGPT の依頼票で頼む**（「見本は Gemini、仕上げは ChatGPT」にしない）。判定前の案に絵が要るときは、絵を生成せず SVG の簡易図（`sketch`）で済ませ、採用後に依頼票で3通りを頼む。
  Shooter が Gemini を許したとき（例：ChatGPT の制限が近い）は、Gemini で描いた絵をそのまま本採用できる仕上がりで描き、ChatGPT で描き直さない。
  なぜ：DT-755 で「判定前なので見本は Gemini、採用後に ChatGPT で仕上げ」と書き、「Gemini の従量課金を避けるために ChatGPT にしたのに、なぜ先に Gemini を使うという判断に…？」
  「現在は ChatGPT の方の制限が近いので Gemini でいいです。その場合 Gemini 本採用できるようにして下さい。ChatGPT をわざわざ使う必要はありません」と言われた（2026-12-15 Shooter）
- **返答待ちで止まるのを避けるために、画像生成をやめてプログラム描きに逃げない**。絵が要る所（新しい絵・進化の段階の絵など）では、上の使い分けどおり依頼票か Gemini で画像生成する。
  依頼票を置いて返答待ちにするのは正しい手順で、逃げではない（なぜ：DT-656 で依頼票の返答待ちを避けて進化の絵をプログラムで塗り、報告にも書かなかった。2026-12-04 Shooter指示「本来使うべきところで使わないのは意図したところではない。無駄作業に逃げずに、ちゃんと使ってください」）
- **頼む**：`TEMPLATE.md` を写して `requests/DT-xxx.md`（同じチケットで2回目は `DT-xxx-2.md`）を書く。見出し `## <ファイル名>` が1枚で、
  ファイル名は仕上げた絵を置く名前（`assets/` からの相対）。欄は `prompt`（英語の描写。「真上から・前が上」は `view: top` で ChatGPT が足すので書かない）・
  `size`（仕上げの長辺px）・`background`（`green`＝透過か緑地／`black`＝光の絵／`full`＝繰り返して敷く地面の模様。抜かず・詰めずに正方形のまま縮める・DT-886）・`view`（`top`／`raw`）・`reference`（似せたい今の絵・任意）。
  依頼票の頭に `- status: open` と `- log: <日本時間> claude open: requested N images` を書く（`TEMPLATE.md`）。
  コミットして master に push（ゲーム本体は変えないので版上げは要らない）。チケットは **絵待ち**（2026-12-15〜。Claude の番。前は返答待ち）にし、チケットに `imageRequest: "DT-xxx"`（依頼票のファイル名から .md を除いたもの）を足して、thread に
  「依頼票を置きました（DT-xxx.md）。ChatGPT の定期チェックか、ChatGPT に「game-studio の prototypes/dragon-tide/assets/requests/README.md を読んで、依頼を処理して」と言うと描かれます。
  絵が届けば定時チェックが自分で拾って進めます（実装待ちに戻さなくても大丈夫です）」と書く。絵の要らない部分は先に作って反映してよい
- **新しいデザインは3通りを頼む**（12/5 DT-678／DT-679。決まりは `dragon-tide-board.md` の「新しいデザイン」）：1枚につき見出しを `dragon_xxx_body_A.png`・`_B`・`_C` のように通りごとに分け、
  `prompt` に通りごとの違い（形・色・印の載せ方など）をはっきり書く（同じ描写を3回頼むと似た絵が3枚届くため）。届いたら3通りを `compose_design_preview.py` で組んで見本ページに並べ、返答待ちにする。
  選ばれたら、その通りの絵をゲームの名前（`_A` などを取った名前）に写して組み込み、選ばれなかった通りの絵は消す
- **進み具合**（12/5 DT-659・Shooter「双方で状況を判断できる仕組みにしてください」）：依頼票ごとの `- status:` の1行と、状態を変えた側が足す `- log:` の行で、ChatGPT と Claude の両方が次の番を判断する。
  `open`（依頼中・ChatGPT の番）→ `partial`（一部届いた・ChatGPT の番）→ `delivered`（全部届いた・Claude の番）→ `received`（Claude が仕上げて assets/ に置いた・組み込みは Claude の番）→ `done`（ゲームに組み込んで master に反映した）。
  ChatGPT が書くのは partial・delivered だけで、ほかは Claude が書く（finish が received、done が done と log を自動で書く）。
  ChatGPT がブランチ（`chore/dt-xxx-images`）に置くと master の依頼票は open のままなので、`finish_sprite_requests.py` の一覧はブランチ側の依頼票の status と、絵が実際に届いているかの両方から「次の番」を出し、
  最後の行に「Claude の番の依頼票: DT-xxx, …」を出す（定時チェックはこの行で拾う。`dragon-tide-board-check-rare.md` の「ChatGPT に絵を頼んだチケット」）。
  なぜ：12/5 まで進み具合は ChatGPT が書く `delivered` だけで、ブランチに置かれると master からは open のまま見え、Claude が受け取っても組み込んだかどうかは依頼票に残らなかった。ChatGPT も定期チェックで動くようになったので、同じ絵を二度描かないよう両方が同じ欄で判断する
- **受け取る**：`python3 tools/finish_sprite_requests.py` で一覧（origin を fetch して master と全ブランチの `assets/incoming/DT-xxx/` を見る。
  ChatGPT がブランチやプルリクエストで置いても拾える）。`python3 tools/finish_sprite_requests.py finish [DT-xxx]` で、
  届いた絵を `gen_sprite_cloud.py` と同じ仕上げ（透過ならそのまま・緑地は緑抜き・黒地は明るさ抜き → 余白詰め → 長辺px）にして `assets/<ファイル名>` に置き、
  incoming の元の絵を消し、依頼票の見出しの下に `- done: yes`、全部そろえば `- status: received` と log を書く。仕上げた絵は Read で見てから組み込む。
  ゲームに組み込んで master に反映したら `python3 tools/finish_sprite_requests.py done DT-xxx vX.Y.Z`（`- status: done` と log）を同じ反映に入れ、チケットの `imageRequest` を消す。
  **新しいデザインで3通り（A・B・C）を頼んだときは**、仕上げて見本ページに並べ、チケットを返答待ちにする時点で `imageRequest` を消す（依頼票は `received` のまま）。
  Shooter が選んで実装待ちに戻したら、ふつうの実装待ちとして拾って選ばれた通りを組み込み、`done` を書く。
  なぜ：`received` は「Claude の番」に数えられるので、`imageRequest` を残すと選んでもらうのを待つあいだ毎回の定時チェックが同じチケットを拾い直してしまう（12/6 DT-681・DT-682 で気づいた）
  白地・模様の背景などで仕上げられない絵は止めて知らせるので、thread に何を頼み直すかを書いて返答待ちに戻す（ChatGPT への一言も添える）
- **描き直し**：新しい依頼票 `DT-xxx-2.md` に、描き直す絵の見出しだけを、直してほしい点を `prompt` に足して書き、頭に `- redo-of: DT-xxx` を入れる（`status: open`・log も）。チケットの `imageRequest` を `DT-xxx-2` にする。
  前の依頼票は開け直さない（なぜ：ChatGPT がブランチに置いた前の絵は incoming に残ったままなので、同じ依頼票を開け直すと古い絵を届いたと読んでしまう。依頼票を分ければ incoming のフォルダも分かれる）
- ChatGPT がブランチに置いた絵は、仕上げた絵を master に入れれば足りる（そのブランチはマージしない。元の大きな絵を master に入れないため）


**Dragon Tide の覚醒の分岐の一覧**（DT-773〜）: `node tools/dt-awaken-preview.mjs` は、ゲームを開いて竜種ごとの覚醒1の2つの分岐と覚醒2の型を、ゲームのカードの文・正式な名前・図鑑の絵から作り、見本ページ（`design-preview.html#dt773`）の印の間を書き換える（絵は `assets/design_candidates/dt773/`）。覚醒の中身（`SPECIES_EVO_SPEC`・倍率・`evoEffectText`・形の表 `WYVERN_FIRE_FORMS` などと文の `EVO_FORM_TEXT`）を変えたら流し直す（手で写すと見本だけ古くなるため）。遊び方の目安の札（DT-795。`AWAKEN_PLAY_STYLE_OF`）もゲームから読み、札が無い・札の裏づけになる強化がカードの文に無い候補があれば止まる。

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
