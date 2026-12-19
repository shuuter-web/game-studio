# Dragon Tide 案帳の定時チェック（司令塔の回し方）

（2026-12-02 DT-676 で `dragon-tide-board.md` から分けた。定時チェックの司令塔（定時チェック・⚡ボタンで立ち上がった会話）だけが読む。
チケットの流れ・時刻・thread の書き方は [`dragon-tide-board.md`](dragon-tide-board.md) が正本。サブエージェントにはこのファイルを読ませない）

- **言葉**（2026-12-05 Shooter指示「定期実行スレッド内は英語で構いません」）：定時チェックの会話の中（考え・司令塔の独り言・サブエージェントへの依頼文・最後の報告）は**英語でよい**。
  Shooter は定時チェックの会話を基本読まないため。**案帳に書くもの（thread・チケットの中身・sketch の説明）は必ず日本語**。
  サブエージェントへの依頼文にも「案帳に書くものは日本語・時刻は日本時間」と必ず書く。リポジトリ（コミット・手順書・コード）は今までどおり

- **定時チェック**（2026-11-01 Shooter と合意）：2時間ごと（2〜6時を除く）に**毎回新しい会話**が立ち上がって案帳を見る。
  起動文は trigger `trig_012Hat6idgbmKW4dvCYFiDpa` に保存されている（定時チェックの会話からは書き換えられない。食い違ったらこのファイルを優先）
  - **回の始め方**（DT-676・2026-12-02。起動文の正本は下の「起動文」の節）：手順書やリポジトリを読む前に、次の順で案帳だけを見る
    0. **最初の1回でまとめて読む**（2026-12-15 Shooter と合意）：ArtifactData を読み込んだら、次の1回の返答で `meta/running`・`meta/lastRelease`・`meta/lastCheck`・`meta/queue` の get と、
       Bash の `date -u +%Y-%m-%dT%H:%M:%S.000Z` を**同時に**出す。1〜3はこの結果だけで決める。
       なぜ：何もない回でも、モデルは道具を1回使うたびに約5万トークンの立ち上がりを読み直す。12/15 6:08 の回は確認を1つずつ出し、チケットを全部取ってその場のスクリプトで見分け（1回は読み違えてやり直し）、
       何もないのに8往復・約46万トークンかかっていた。まとめて読めば、何もない回は「読み込む → まとめて読む → 確認時刻を書く → 終える」の4往復で済む
    1. **動いている回の札**：`meta/running` を見る。**札が無ければ（前の回が終わって消した・Shooter が外した）そのまま2へ進む**。
       札があり、その `at`（最後に書き直した時刻）が今から90分以内で、`limitedUntil` が無いか未来のときだけ、別の回（定時チェックか⚡ボタン）が動いているとみなして、何も書かずにすぐ終わる。
       札の `at` が90分より前か、`limitedUntil`（使用量の上限が戻る時刻）を過ぎていれば、止まった回の残りとみなして**札を外す**：
       `meta/lastRelease` に `{cutoff: 札の at, at: 今の時刻, by: "claude", startedAt: 札の startedAt, lastBeat: 札の at, branch: 札の branch}` を set し、
       **`meta/running` を消して（delete・読んだ version で if_version）**から、2を飛ばして4へ進む（止まった回の残りがあるかもしれないので、一覧に頼らずチケットを調べる）。
       なぜ：12/2 8:01 と 8:08 に2つの回が同時に動き、同じ案帳を別々に見て重さが二重にかかった
       - なぜ古い札をその場で消すか（DT-729 手直し・2026-12-10 Shooter「正常に進んで止まっている状態でも、札を外して引き継ぎます、となっていて正しくない」
         「レアケースのために通常進行に支障を出すようなことは避けて」）：前は「4で書き直す」だけだったので、対象が0件の回（3で終わる）は古い札を残したままにした。
         12/9 22:08 に始めた回が札を消さずに終わり、その後の 0:08・8:08・10:08 の回はどれも0件で、札が12時間残って案帳に「止まっているようです」と出続けた
         （処理は止まっていなかった）。古い札は見つけた回がすぐ消す
       - **札は回が自分で置いて自分で消す目印で、Shooter はふだん触らない**。案帳には、いま動いている回の札（合図が90分以内）だけを「⚙ いま処理しています」と1行で出し、
         古い札・使用量の上限の戻り時刻を過ぎた札は何も出さない（次の回が自分で消すため）
       - 例（DT-676 で Shooter が確かめた場面）：前の回が10分で終わって札を消した → 30分後に⚡ → 札が無いので普通に処理される。
         止まるのは「別の回が今まさに動いている」か「回が途中で落ちて札が残った」ときだけ
       - **止まった回の札は Shooter が案帳で外せる**（DT-729・2026-12-09 Shooter指示「制限を過ぎていても新しいスレッドは古いスレッドが働いている判定でスルーしてしまい作業が止まったままになってしまう」）。
         案帳の⚡の下の「⚙ いま処理しています」の行に、最後の合図が1時間以上前のときだけ小さな「札を外して今すぐ処理」（2回押し）が出る（DT-729 手直し・2026-12-10。
         前は札があればいつも黄色の箱と「札を外す」・⚡の「札を外して今すぐ処理してもらう」を出していて、ふだんの進行中にも止まっているように見えた）。
         ⚡ はいつも「⚡ 今すぐ処理してもらう」のまま押せる（動いている最中に押しても、起動した回は札を見てすぐ終わるだけ）。
         外すと案帳が `meta/lastRelease` に `{cutoff: 押した時刻, at, by: "shooter", startedAt, lastBeat, branch}` を set してから `meta/running` を消す
       - なぜ自動の判定だけにしなかったか：12/9 は 9:42 に始めた回のサブエージェントが 11:00 ごろ使用量の5時間の上限で全部止まり、司令塔も 12:34 まで何も書けなかった。
         上限で止まった回は札に何も書けないので、札だけ見ても「長いサブエージェントを待っている（45分以上合図が無いこともある）」のと見分けられない。
         90分を縮めると動いている回に2つ目が重なる。そこで、自動では今までどおり90分（と、書けたときだけの `limitedUntil`）で外し、待てないときは人が見て外す
    2. **Claude の番の一覧 `meta/queue` で決める**（2026-12-15 Shooter と合意。チケットは取らない）。`items` は `{チケットの id: {status, statusAt, lastAt, imageRequest?}}`。
       処理するものとして数えるのは：
       - `status` が `実装待ち`・`手直し`・`要修正`（古い `採用` も）のもの
       - `実装中` で「`statusAt` と `lastAt` がどちらも3時間以上前」か「どちらも `meta/lastRelease` の `cutoff` より前」のもの（下の「引き継ぎ」）
       - `絵待ち` のもの：1件でもあれば作業ディレクトリで `python3 tools/finish_sprite_requests.py` を1回走らせ、最後の行「Claude の番の依頼票: …」に `imageRequest` が載っているものだけを数える（下の「ChatGPT に絵を頼んだチケット」）
       `meta/queue` が無いときは、一覧に頼らず4へ進む。
       - 一覧は、案帳を開いている端末のページが、チケットが変わるたびに Claude の番のチケット（要修正・実装待ち・手直し・実装中・絵待ち）を書き出す。
         案帳を閉じている間に Claude が動かした分は、処理をした回の終わりに司令塔が作り直す（下の「終わるとき」）。
         一覧に残っていても実際は済んでいたもの（その回の後に Claude が実装済にした、など）は、4でチケットを調べ直すので二重には作らない
    3. **処理するものが無ければ**、`meta/lastCheck` の `at` に始めた時刻を書き（0で読んだ version で if_version）、**何も書かずに**終わる。手順書もリポジトリも読まない。報告も一切しない
    4. 処理するものがあれば、`meta/running` に `{at: 今の時刻, startedAt: 今の時刻, branch: 作業ブランチ名}` を書き、`meta/lastCheck` も書いてから、
       `dragon-tide-board.md` とこのファイルを読み、tickets を Claude の番の状態（実装待ち・手直し・要修正・採用・実装中・絵待ち）で query して、下の決まりで処理する
       （一覧は入口の目安。作業の対象はチケットそのもので決める）
    - 札の `at` は、サブエージェントを呼ぶ前と終わった知らせを受けたときに、今の時刻に書き直す（長い回でも90分で古くならないように）
    - **札が自分のものかを確かめる**（DT-729）：札の `at` を書き直す前・サブエージェントを出す前・チケットを「実装中」にする前に `meta/running` を get し、
      `startedAt` が自分の書いたものと同じかを見る。札が無い・`startedAt` が違うときは、止まっている間に外され、別の回が引き継いでいる
      （使用量の上限から戻った司令塔がこれに当たる）。そのときは新しいサブエージェントを出さず、札もチケットも書き換えずに終わる（`meta/running` も消さない＝今の回の札だから）。
      すでに走っているサブエージェントは止められないので、そのまま終わらせてよい
    - **使用量の上限に当たったら**（DT-729）：サブエージェントの結果や自分のエラーに使用量の上限（5時間の上限など）が出たら、司令塔がまだ書けるうちに次を、この順で行う
      1. まず `meta/running` に `limitedUntil`（上限が戻る時刻。エラーに出た時刻を UTC の ISO に直す。分からなければ今から5時間後）を update する（1回で書ける一番大事なもの。書けたら、戻った後の最初の回が90分を待たずに札を外せる）
      2. その回で「実装中」にしたチケットを「実装待ち」に戻し、thread に「12/9 11:02 使用量の上限で止まりました（12:30 ごろ戻る見込み）。どこまで済んだか：…。次の回が続きから作ります」と書く（次の回が3時間を待たずに拾えるように）
      3. `meta/running` を消して終わる
      書けずに落ちたときは、`at` から90分か、Shooter が案帳で札を外したときに次の回が動ける
    - 終わるとき（0件になった・使用量の制限で続けられない）は**最後の報告より先に** `meta/running` を消す（delete）。サブエージェントの知らせを待っている間に会話が切れても札が残らないよう、
      最後のサブエージェントの結果を確かめたらすぐ消す。回が途中で落ちて札が残っても、`at` から90分たてば次の回（0件の回も）が消して動ける
    - **札を消したら、Claude の番の一覧を作り直す**（2026-12-15）：4へ進んだ回は、何も作らなかったときも含めて、札を消した後・報告の前に
      tickets を Claude の番の状態（実装待ち・手直し・要修正・採用・実装中・絵待ち）で query して out_dir に落とし、
      `python3 tools/dt_board_queue.py <out_dir> <書き出すJSON>` で作った JSON を `meta/queue` に set する（get して version を取り、if_version で）。
      なぜ：案帳を開いていないと一覧はページが直さないので、Claude が実装済・絵待ちなどにした分を回の終わりに合わせておく。合わせないと、済んだチケットが一覧に残って次の回が無駄にチケットを調べに行き、
      Claude が絵待ちにしたチケットが一覧から漏れて、絵が届いても拾えない
    - ⚡ボタンは札を見ない（押せばいつも起動する）。動いている最中に押されると、起動した会話は1で札を見てすぐ終わるので、重さはほとんどかからない
  - **対象は「Claude の番」のチケットだけ**（DT-512）：`status` が `実装待ち`・`手直し`・`要修正`（古い `採用` も含める）のもの、と3時間以上動きの無い `実装中`（札を外した後は `cutoff` より前から動きの無い `実装中`）、と絵の届いた `絵待ち` を query する。
    Shooter の番のチケット（未判定・返答待ち・実装済・保留など）は、コメントが付いても触らない（返事をした返答待ちは、Shooter が実装待ちか要修正に戻したときに拾う）
  - **対象のチケットは、その回でなくなるまで処理する**（2026-11-07 Shooter指示）。数件やって残りを次の回に回さない。
    1件（または数件まとめて）反映して実装済にしたら、もう一度 query して0件になるまで続ける（1件ずつサブエージェントに任せるので、件数が多くても会話は重くならない。ぶつからないものは並べて走らせる。下の節）。次の回に回すのは使用量の制限で続けられないときだけ
    （途中のチケットは thread にどこまで済んだかを書いておく）。迷う判断は質問を書いて返答待ちにし、次のチケットへ進む
  - **ChatGPT に絵を頼んだチケット**（DT-688）は「**絵待ち**」で待つ（2026-12-15 Shooter指示「ChatGPT の絵を待っているチケットステータスをちゃんと作って、Claude の番として扱って」。
    前は「返答待ち」で待っていて、Shooter の番の返答待ちと見分けがつかず、毎回の回が返答待ちを全部取って見分けていた）。チケットには依頼票の名前 `imageRequest`（例 `DT-659`）が付いている。
    Shooter は何もしなくてよく、絵が届いたら定時チェックが自分で拾う（12/5 DT-659 Shooter「こちらも定期チェックの時に確認して進められるようにしたい」。ChatGPT も定期チェックで動くようになったため）：
    回の始め方の2で一覧に `絵待ち` があれば、作業ディレクトリで `python3 tools/finish_sprite_requests.py` を1回走らせる。
    最後の行「Claude の番の依頼票: …」に `imageRequest` が載っているチケットだけを対象に数える（載っていなければ ChatGPT の番なので数えない。手順書はまだ読まない）。
    絵を組み込んで反映したら「実装済」にし、`imageRequest` を消す。新しいデザインで3通りを頼んで見本ページに並べたときは、選んでもらうので「返答待ち」（Shooter の番）にし、`imageRequest` を消す。
    依頼票の進み具合（status・log）の決まりは `dragon-tide-tools.md` の「ChatGPT に絵を頼む」。仕上げと組み込みはサブエージェントに任せる
  - 取りかかるチケットは先に「実装中」にして `thread` に書く。**別の回が「実装中」にしてから3時間たっていないチケットには触らない**（二重に作らないため。ただし下の札を外した後は別）
  - **3時間以上動きの無い「実装中」は引き継ぐ**（2026-11-05 Shooter指示）：`statusAt` と `thread` の最後の書き込みがどちらも3時間以上前なら、
    前の回が途中で止まったとみなす。thread に「引き継ぎます」と書いてから、master とチケットのやり取りで前の回がどこまで進んだかを確かめて続きを作る
  - **札を外した後は、3時間を待たずに引き継ぐ**（DT-729）：`statusAt` と `thread` の最後の書き込みがどちらも `meta/lastRelease` の `cutoff` より前の「実装中」は、
    外された（止まった）回が残したものとみなして、すぐ引き継ぐ（やり方は上と同じ）。`cutoff` は Shooter が外したなら押した時刻、自動で外したなら止まった回の最後の合図の時刻。
    外した後に別の回が「実装中」にしたチケットは `statusAt` が `cutoff` より後なので、今までどおり3時間は触らない
  - master へ push する前に必ず `git pull` で最新を取り込む
  - master へ push できなかったら、チケットを「実装中」のまま放置せず、thread に push できなかった理由を書いて「返答待ち」にする（前の起動文から移した）
  - **報告**：対象が0件の回は、報告を一切しないで終わる（「変化なし」の一言も書かない。定時の知らせが毎回届かないように）。対応したときだけ、何をしたかとプレビューリンクを短く報告する（前の起動文から移した）
    - **スマホへの通知（PushNotification）は、ふだんは送らない**（2026-12-20 Shooter指示「問題がない場合報告はいらない」「何かイレギュラーがない限りそんなことは起きないようにして欲しい」）。
      チケットを実装済・返答待ちなどにしただけの普通の回は、案帳の thread にプレビューリンクを書けば足りるので通知しない（会話の最後の報告は書いてよいが、通知にはしない）。
      通知するのはイレギュラーのときだけ：使用量の上限で止まった・master に push できなかった・サブエージェントが2回続けて失敗した・道具や案帳への読み書きが失敗して回を続けられなかった、など。
      **通知の文は日本語**（会話の中は英語でよいが、通知は Shooter が読むため）。時刻は日本時間。
      なぜ：12/20 0:08 の回が DT-770 を実装済にしただけで英語の通知を送り、「問題がない場合報告はいらない指示になっていませんでしたか」と言われた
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
The repository is shuuter-web/game-studio, attached to this scheduled task (already cloned in the working directory; if not, git clone https://github.com/shuuter-web/game-studio; gh does not work). Do not read the process docs or the repository until you know there is work. Keep round trips to a minimum: every tool call re-reads the whole context.
0. Load ArtifactData with ToolSearch "select:ArtifactData". Then, in ONE response, issue all of these in parallel: ArtifactData get meta/running, get meta/lastRelease, get meta/lastCheck, get meta/queue, and Bash date -u +%Y-%m-%dT%H:%M:%S.000Z (the start time). Decide steps 1-3 from these results only.
1. meta/running: if absent, go to 2. If present, its at is within the last 90 minutes, and it has no limitedUntil or limitedUntil is still in the future, another run is active: end without writing anything. Otherwise (at older than 90 minutes, or limitedUntil has passed) it is left over from a stopped run: set meta/lastRelease {cutoff: the lock's at, at: now, by: "claude", startedAt, lastBeat: the lock's at, branch}, delete meta/running (if_version = the version you read), and go to 4.
2. meta/queue.items is {ticketId: {status, statusAt, lastAt, imageRequest?}} (Claude's-turn tickets, written by the board page). If meta/queue is absent, go to 4. Count as work: status 実装待ち / 手直し / 要修正 / 採用; status 実装中 only if statusAt and lastAt are both 3+ hours before the start time, or both older than meta/lastRelease.cutoff; status 絵待ち only if, after running python3 tools/finish_sprite_requests.py once in the repository (only when some 絵待ち exists), its imageRequest appears on the last line ("Claude の番の依頼票").
3. If nothing counts, update meta/lastCheck.at to the start time (if_version from step 0) and end with no text at all: no report, not even "no change".
4. Otherwise write meta/running {at, startedAt, branch} and meta/lastCheck.at, then read docs/process/dragon-tide-board.md and docs/process/dragon-tide-board-check.md in the repository, query tickets in Claude's-turn statuses (実装待ち / 手直し / 要修正 / 採用 / 実装中 / 絵待ち), and process until no tickets remain, following them. Delegate each ticket to a subagent and run non-conflicting ones in parallel in the background (up to 3 at once, each in its own worktree), as dragon-tide-board-check.md describes; do not wait on them one by one.
   Before refreshing meta/running.at, dispatching a subagent or marking a ticket 実装中, get meta/running: if it is gone or its startedAt is not yours, you were released while stopped and another run has taken over: dispatch nothing, write nothing, and end. If you hit a usage limit, first update meta/running.limitedUntil (the reset time as UTC ISO), then put your 実装中 tickets back to 実装待ち with a thread note, then delete meta/running and end.
5. When finished (including when step 4 found nothing to do), delete meta/running first (right after checking the last subagent's result), then rebuild meta/queue: query tickets in Claude's-turn statuses with out_dir, run python3 tools/dt_board_queue.py <out_dir> <out.json>, and set meta/queue from that file (get it first for if_version). Then briefly report (English is fine) what was done with preview links.
6. Do NOT send a push notification (PushNotification) for a normal run, even when tickets were processed: the board thread already carries the result and preview link. Notify only on irregular events (usage limit hit, push to master failed, a subagent failed twice in a row, board or tool access failed so the run could not continue), and write the notification in Japanese with JST times.
```
