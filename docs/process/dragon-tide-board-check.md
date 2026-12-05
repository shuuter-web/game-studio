# Dragon Tide 案帳の定時チェック（司令塔の回し方）

（2026-12-02 DT-676 で `dragon-tide-board.md` から分けた。定時チェックの司令塔（定時チェック・⚡ボタンで立ち上がった会話）だけが読む。
チケットの流れ・時刻・thread の書き方は [`dragon-tide-board.md`](dragon-tide-board.md) が正本。サブエージェントにはこのファイルを読ませない）

- **言葉**（2026-12-05 Shooter指示「定期実行スレッド内は英語で構いません」）：定時チェックの会話の中（考え・司令塔の独り言・サブエージェントへの依頼文・最後の報告）は**英語でよい**。
  Shooter は定時チェックの会話を基本読まないため。**案帳に書くもの（thread・チケットの中身・sketch の説明）は必ず日本語**。
  サブエージェントへの依頼文にも「案帳に書くものは日本語・時刻は日本時間」と必ず書く。リポジトリ（コミット・手順書・コード）は今までどおり

- **定時チェック**（2026-11-01 Shooter と合意）：2時間ごと（2〜6時を除く）に**毎回新しい会話**が立ち上がって案帳を見る。
  起動文は trigger `trig_012Hat6idgbmKW4dvCYFiDpa` に保存されている（定時チェックの会話からは書き換えられない。食い違ったらこのファイルを優先）
  - **回の始め方**（DT-676・2026-12-02。起動文の正本は下の「起動文」の節）：手順書やリポジトリを読む前に、次の順で案帳だけを見る
    1. **動いている回の札**：`meta/running` を get する。**札が無ければ（前の回が終わって消した）そのまま2へ進む**。
       札があり、その `at`（最後に書き直した時刻）が今から90分以内のときだけ、別の回（定時チェックか⚡ボタン）が動いているとみなして、何も書かずにすぐ終わる。
       札があっても `at` が90分より前なら、落ちた回の残りとみなして2へ進む（札はその回が4で書き直す）。
       なぜ：12/2 8:01 と 8:08 に2つの回が同時に動き、同じ案帳を別々に見て重さが二重にかかった
       - 例（DT-676 で Shooter が確かめた場面）：前の回が10分で終わって札を消した → 30分後に⚡ → 札が無いので普通に処理される。
         止まるのは「別の回が今まさに動いている」か「回が途中で落ちて札が残った」ときだけ。後者は最長90分、⚡を押しても何もせず終わるのが弱点
    2. 対象（下の「Claude の番」）を query する（絵の届いた返答待ちも含む。下の「ChatGPT に絵を頼んだチケット」）
    3. **0件なら**、`meta/lastCheck` の `at` に始めた時刻を書いてすぐ終わる。手順書もリポジトリも読まない（1日8回ぶんの立ち上がりを軽くするため）
    4. 1件以上なら、`meta/running` に `{at: 今の時刻, startedAt: 今の時刻, branch: 作業ブランチ名}` を書き、`meta/lastCheck` も書いてから、
       `dragon-tide-board.md` とこのファイルを読んで処理する
    - 札の `at` は、サブエージェントを呼ぶ前に毎回今の時刻に書き直す（長い回でも90分で古くならないように）
    - 終わるとき（0件になった・使用量の制限で続けられない）は `meta/running` を消す（delete）。回が途中で落ちて札が残っても、`at` から90分たてば次の回が動ける
    - ⚡ボタンは札を見ない（押せば起動する）。動いている最中に押されると、起動した会話は1で札を見てすぐ終わるので、重さはほとんどかからない
  - **対象は「Claude の番」のチケットだけ**（DT-512）：`status` が `実装待ち`・`手直し`・`要修正`（古い `採用` も含める）のもの、と3時間以上動きの無い `実装中` を query する。
    Shooter の番のチケット（未判定・返答待ち・実装済・保留など）は、コメントが付いても触らない（返事をした返答待ちは、Shooter が実装待ちか要修正に戻したときに拾う）
  - **対象のチケットは、その回でなくなるまで処理する**（2026-11-07 Shooter指示）。数件やって残りを次の回に回さない。
    1件（または数件まとめて）反映して実装済にしたら、もう一度 query して0件になるまで続ける（1件ずつサブエージェントに任せるので、件数が多くても会話は重くならない。ぶつからないものは並べて走らせる。下の節）。次の回に回すのは使用量の制限で続けられないときだけ
    （途中のチケットは thread にどこまで済んだかを書いておく）。迷う判断は質問を書いて返答待ちにし、次のチケットへ進む
  - **ChatGPT に絵を頼んだチケット**（DT-688）は「返答待ち」で待つ。チケットには依頼票の名前 `imageRequest`（例 `DT-659`）が付いている。
    Shooter が「実装待ち」に戻さなくても、絵が届いたら定時チェックが自分で拾う（12/5 DT-659 Shooter「こちらも定期チェックの時に確認して進められるようにしたい」。ChatGPT も定期チェックで動くようになったため）：
    回の始め方の2で「返答待ちで `imageRequest` のあるチケット」も query し、1件でもあれば作業ディレクトリで `python3 tools/finish_sprite_requests.py` を1回走らせる。
    最後の行「Claude の番の依頼票: …」に `imageRequest` が載っているチケットだけを対象に数える（載っていなければ ChatGPT の番なので数えない。手順書はまだ読まない）。
    依頼票の進み具合（status・log）の決まりは `dragon-tide-tools.md` の「ChatGPT に絵を頼む」。仕上げと組み込みはサブエージェントに任せる
  - 取りかかるチケットは先に「実装中」にして `thread` に書く。**別の回が「実装中」にしてから3時間たっていないチケットには触らない**（二重に作らないため）
  - **3時間以上動きの無い「実装中」は引き継ぐ**（2026-11-05 Shooter指示）：`statusAt` と `thread` の最後の書き込みがどちらも3時間以上前なら、
    前の回が途中で止まったとみなす。thread に「引き継ぎます」と書いてから、master とチケットのやり取りで前の回がどこまで進んだかを確かめて続きを作る
  - master へ push する前に必ず `git pull` で最新を取り込む
  - master へ push できなかったら、チケットを「実装中」のまま放置せず、thread に push できなかった理由を書いて「返答待ち」にする（前の起動文から移した）
  - **報告**：対象が0件の回は、報告を一切しないで終わる（「変化なし」の一言も書かない。定時の知らせが毎回届かないように）。対応したときだけ、何をしたかとプレビューリンクを短く報告する（前の起動文から移した）
  - **チケットの作業は1件ずつサブエージェントに任せる**（2026-12-01 Shooter と合意）：定時チェックの会話は司令塔の仕事
    （query・「実装中」にして thread に書く・サブエージェントを呼ぶ・反映を確かめる・次の query）だけをし、
    ファイルを読む・実装・検証・反映・チケットの更新は **Agent ツールの `general-purpose` サブエージェント**にやらせる（担当AIの有無にかかわらず全チケット）。
    なぜ：なくなるまで処理するので、司令塔が自分で作ると作業の中身が会話にたまり、後のチケットほど1件が重くなる（自動の要約で決めごとが抜ける心配もある）。
    サブエージェントの中身は終われば捨てられ、司令塔に戻るのは短い報告だけなので、何件こなしても会話がほとんど伸びない
    - 1件に1体。前の件のサブエージェントに続きを頼まない（中身がたまるため）
    - 関係の深い数件をまとめて1回で反映するときは、その数件を1体に任せてよい
    - **ぶつからないものは並べて走らせる**（2026-12-05 Shooter指示「一個ずつ待つと極めて時間がかかるので、可能なものはどんどん進めて」）：
      - Agent ツールを `run_in_background: true`・`isolation: "worktree"`（サブエージェントごとに別の作業フォルダ）で呼び、**同時に最大3体**まで走らせる。
        1体終わるたびに知らせが来るので、確かめて thread に量を書き、待っているチケットがあれば次の1体を出す。全部終わってから次の query をする
      - 並べてよい：別々の地域・竜・敵・UI など触る所が違うもの、要修正（案だけ直してゲームを作らない）、絵の依頼票の仕上げ
      - 並べない：同じ仕掛け・同じ絵・同じ数値の表を直すもの、片方の結果を前提にするもの（「DT-xxx の続き」など）。これらは1体にまとめるか、前のが終わってから出す。
        判断はチケットの文面だけでする（司令塔でリポジトリを読まない）。迷ったら並べてよい（ぶつかっても下の取り込み直しで直せる）
      - 並べて走らせるので、依頼文には次の反映の仕方を書く（作業ブランチに merge せず、各自が master に直接積む）：
        「渡された作業フォルダで origin/master から作る。反映の直前に `git fetch origin master && git rebase origin/master` で取り込み直す。
        `GAME_VERSION`・`?v=` がぶつかったら master 側を取り、`node tools/dt-set-version.mjs` で master の版より上の版を付け直す。
        ほかの所がぶつかったら両方の意図を残して直し、`node tools/check.mjs` とヘッドレスをやり直す。
        `git push origin HEAD:master`。拒まれたら取り込み直してからやり直す（何度でも）。プレビューリンクは push したコミットの sha で書く」
      - 札（`meta/running`）の `at` は、サブエージェントを出すときと終わった知らせを受けたときに書き直す。全部の終わりを待つあいだに別の仕事が無ければ、そのまま知らせを待つ（`sleep` で待たない）
    - `fork` は使わない（司令塔の会話をまるごと引き継ぐので軽くならず、モデルも変えられない）
    - サブエージェントへの依頼文には、チケットの中身とやり取り（ファイルに落としたもの）・`docs/process/dragon-tide-board.md` の場所・作業ブランチ名・
      「検証→ master へ反映→プレビューリンク付きで実装済（要修正なら未判定）にし、thread に書くところまで」・
      「迷う判断はチケットに質問を書いて返答待ちにして終える」・「最後に、変えたこと・プレビューリンク・チケットの状態を数行で返す（作業の経過は返さない）」をそのまま書く（新しいエージェントはこの会話を知らない）
    - **依頼文で「CLAUDE.md を読む」と頼まない**（DT-676）。CLAUDE.md はサブエージェントにも自動で入っているので、頼むと同じものをもう一度読んで重さが二重にかかる。
      このファイル（定時チェックの回し方）も読ませない。報告ポスト・ゲーム側の「📝」のチケットのときだけ `dragon-tide-board-post.md` の場所を足す
    - 見た目の手直し・見え方の案のチケットには「Shooter の指示が具体的ならその通りに1通りで作る。おおまか・好みで分かれる・迷うときだけ2〜3通りを見本ページに並べて返す（`dragon-tide-board.md` の見比べの決まり）」を書き添える（DT-651・2026-12-02 Shooter指示。具体的な指示に3案を出して不要と言われたため）
    - 1体終わるたびに master とチケットを見て本当に反映・更新されたかを確かめる（確かめるのは git log とチケットの status・thread の最後くらいにとどめ、司令塔で中身を読み込まない）
    - **使った量を thread に残す**（DT-676）：サブエージェントが終わったら、Agent ツールの結果に出る使ったトークン数と時間を、司令塔がそのチケットの thread に
      `{by: "claude", text: "12/2 13:40 作業の量：約17万トークン・22分（担当：定時チェックのモデル）"}` のように1行書く（1体ごとに1行。続きを頼んだら2行になる）。
      なぜ：どのチケット・どの種類の作業が重いかを Shooter が見て、担当AIや頼み方を決める材料にするため。結果に数が出なかったときは「量は分かりませんでした」と書く
    - サブエージェントが途中で止まった・失敗したときは、thread にどこまで済んだかを書き、もう1体に「続きから」と頼む。2回続けて失敗したら返答待ちにして次へ
  - **担当AI**（DT-582・2026-11-17）：チケットに `model`（`fable`・`opus`・`sonnet`）があるときは、上のサブエージェントの `model` にその値を渡す。
    空なら `model` を渡さない（定時チェックと同じモデルで作る）。
    案帳の各カードの「担当AI」と「＋ チケットを足す」の欄で Shooter が選ぶ（カードの見出しに「🤖 Fable」のように出る）。
    - `model` があるときは、thread に「担当AI（Fable）に任せます」と書く
    - 指定したモデルが使えなかったときは、定時チェックのモデルで作り、thread に「Fable が使えなかったので定時チェックのモデルで作りました」と書く
  - 確認した記録として、始めた時刻を `meta/lastCheck` の `at` に書く
  - 案帳の「⚡ 今すぐ処理してもらう」ボタンは、見ている人の「Claude Code Remote」でこの定時チェックをその場で1回起動する
    （押した時刻は `meta/runNow`、5分は押せない）。定時チェックを作り直したら、案帳の `RUN_TRIGGER_ID` も書き換える
    起動できなかったときの知らせは時間で消さず、ボタンの下に理由とエラーコード（`server_not_connected` など）を✕で閉じるまで出す（2026-11-13 Shooter指示「一瞬で消えて読めない」）。
    `server_not_connected`・`needs_reauth` は claude.ai の 設定 → コネクタ で「Claude Code Remote」をつなぎ直す

## 起動文（trigger `trig_012Hat6idgbmKW4dvCYFiDpa` に入れる文の正本）

起動文は英語（定時チェックの会話の中は英語でよいため。2026-12-05）。定時チェックの会話からは trigger を書き換えられない。この節を直したら、Shooter に「起動文の書き換えが要る」ことと新しい文を案帳の thread で伝え、Shooter が書き換える。

```
Dragon Tide idea-board scheduled check (a fresh conversation each time). Board: https://claude.ai/artifact/QCAvoU291kLKCVQsKuQahX
Work in English inside this conversation (Shooter does not read it). Everything written to the board (thread, ticket fields, sketch captions) must be in Japanese, with times in JST like "11/3 6:09".
Load ArtifactData with ToolSearch "select:ArtifactData" before using it. The repository is shuuter-web/game-studio, attached to this scheduled task (already cloned in the working directory; if not, git clone https://github.com/shuuter-web/game-studio; gh does not work). Do not read the process docs until you know there is work.
1. ArtifactData get meta/running. If absent, go to 2. If present and its at is within the last 90 minutes, another run is active: end without writing anything (if older than 90 minutes it is left over from a crashed run: go to 2).
2. Query tickets: status 実装待ち / 手直し / 要修正 / 採用; status 実装中 (count only those whose statusAt and last thread at are both 3+ hours old); status 返答待ち with an imageRequest (waiting on ChatGPT art). If any of the latter exist, run python3 tools/finish_sprite_requests.py once in the repository and count only those whose imageRequest appears on the last line ("Claude の番の依頼票").
3. If nothing to do, write the start time (date -u +%Y-%m-%dT%H:%M:%S.000Z) to meta/lastCheck.at and end. Do not read the repository or docs. Do not report anything at all (not even "no change").
4. Otherwise write meta/running {at, startedAt, branch} and meta/lastCheck.at, then read docs/process/dragon-tide-board.md and docs/process/dragon-tide-board-check.md in the repository and process until no tickets remain, following them. Delegate each ticket to a subagent and run non-conflicting ones in parallel in the background (up to 3 at once, each in its own worktree), as dragon-tide-board-check.md describes; do not wait on them one by one.
5. When finished, delete meta/running and briefly report (English is fine) what was done with preview links.
```
