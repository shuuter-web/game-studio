# Dragon Tide 案帳の定時チェック：ときどきしか要らない手順

（2026-12-22 Shooter と合意。[`dragon-tide-board-check.md`](dragon-tide-board-check.md) から、ふだんの回では使わない手順と理由をここへ移した。
作業のある回のたびに司令塔が読む量を減らすため。司令塔は、下の場面になったときだけこのファイルの該当の節を読む）

| 場面 | 読む節 |
|---|---|
| 対象に「実装中」がある（引き継ぎ） | 引き継ぎ |
| 対象に「絵待ち」がある・ChatGPT に絵を頼む | ChatGPT に絵を頼んだチケット |
| 使用量の上限に当たった・札が自分のものでなかった | 札の決まりのくわしいこと／使用量の上限 |
| ⚡ボタンや起動文を直す | ⚡ボタン／起動文 |

## 札の決まりのくわしいこと

- **札が自分のものかを確かめる**（DT-729）：札の `at` を書き直す前・サブエージェントを出す前・チケットを「実装中」にする前に `meta/running` を get し、
  `startedAt` が自分の書いたものと同じかを見る。札が無い・`startedAt` が違うときは、止まっている間に外され、別の回が引き継いでいる
  （使用量の上限から戻った司令塔がこれに当たる）。そのときは新しいサブエージェントを出さず、札もチケットも書き換えずに終わる（`meta/running` も消さない＝今の回の札だから）。
  すでに走っているサブエージェントは止められないので、そのまま終わらせてよい
- なぜ2つの回が重ならないようにするか：12/2 8:01 と 8:08 に2つの回が同時に動き、同じ案帳を別々に見て重さが二重にかかった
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

## 使用量の上限

サブエージェントの結果や自分のエラーに使用量の上限（5時間の上限など）が出たら、司令塔がまだ書けるうちに次を、この順で行う（DT-729）

1. まず `meta/running` に `limitedUntil`（上限が戻る時刻。エラーに出た時刻を UTC の ISO に直す。分からなければ今から5時間後）を update する（1回で書ける一番大事なもの。書けたら、戻った後の最初の回が90分を待たずに札を外せる）
2. その回で「実装中」にしたチケットを「実装待ち」に戻し、thread に「12/9 11:02 使用量の上限で止まりました（12:30 ごろ戻る見込み）。どこまで済んだか：…。次の回が続きから作ります」と書く（次の回が3時間を待たずに拾えるように）
3. `meta/running` を消して終わる。スマホへ日本語で通知する（イレギュラーなので）

書けずに落ちたときは、`at` から90分か、Shooter が案帳で札を外したときに次の回が動ける

## 引き継ぎ

- **別の回が「実装中」にしてから3時間たっていないチケットには触らない**（二重に作らないため。ただし下の札を外した後は別）
- **3時間以上動きの無い「実装中」は引き継ぐ**（2026-11-05 Shooter指示）：`statusAt` と `thread` の最後の書き込みがどちらも3時間以上前なら、
  前の回が途中で止まったとみなす。thread に「引き継ぎます」と書いてから、master とチケットのやり取りで前の回がどこまで進んだかを確かめて続きを作る
- **札を外した後は、3時間を待たずに引き継ぐ**（DT-729）：`statusAt` と `thread` の最後の書き込みがどちらも `meta/lastRelease` の `cutoff` より前の「実装中」は、
  外された（止まった）回が残したものとみなして、すぐ引き継ぐ（やり方は上と同じ）。`cutoff` は Shooter が外したなら押した時刻、自動で外したなら止まった回の最後の合図の時刻。
  外した後に別の回が「実装中」にしたチケットは `statusAt` が `cutoff` より後なので、今までどおり3時間は触らない
- 引き継ぎで分かるのは案帳と master に残ったものだけ（前の会話の中身や push 前の変更は残らない）。済んだ分は作り直さず続きから作る

## ChatGPT に絵を頼んだチケット

- ChatGPT に絵を頼んだチケット（DT-688）は「**絵待ち**」で待つ（2026-12-15 Shooter指示「ChatGPT の絵を待っているチケットステータスをちゃんと作って、Claude の番として扱って」。
  前は「返答待ち」で待っていて、Shooter の番の返答待ちと見分けがつかず、毎回の回が返答待ちを全部取って見分けていた）。チケットには依頼票の名前 `imageRequest`（例 `DT-659`）が付いている
- Shooter は何もしなくてよく、絵が届いたら定時チェックが自分で拾う（12/5 DT-659 Shooter「こちらも定期チェックの時に確認して進められるようにしたい」。ChatGPT も定期チェックで動くようになったため）：
  回の始め方の2で一覧に `絵待ち` があれば、作業ディレクトリで `python3 tools/finish_sprite_requests.py` を1回走らせる。
  最後の行「Claude の番の依頼票: …」に `imageRequest` が載っているチケットだけを対象に数える（載っていなければ ChatGPT の番なので数えない。手順書はまだ読まない）
- 絵を組み込んで反映したら「実装済」にし、`imageRequest` を消す。新しいデザインで3通りを頼んで見本ページに並べたときは、選んでもらうので「返答待ち」（Shooter の番）にし、`imageRequest` を消す
- 依頼票の進み具合（status・log）の決まりは `dragon-tide-tools.md` の「ChatGPT に絵を頼む」。仕上げと組み込みは重い仕事なのでサブエージェントに任せる

## ⚡ボタン

- 案帳の「⚡ 今すぐ処理してもらう」ボタンは、見ている人の「Claude Code Remote」でこの定時チェックをその場で1回起動する
  （押した時刻は `meta/runNow`、5分は押せない）。定時チェックを作り直したら、案帳の `RUN_TRIGGER_ID` も書き換える
- ⚡ボタンは札を見ない（押せばいつも起動する）。動いている最中に押されると、起動した会話は1で札を見てすぐ終わるので、重さはほとんどかからない
- 起動できなかったときの知らせは時間で消さず、ボタンの下に理由とエラーコード（`server_not_connected` など）を✕で閉じるまで出す（2026-11-13 Shooter指示「一瞬で消えて読めない」）。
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
4. Otherwise write meta/running {at, startedAt, branch} and meta/lastCheck.at, then read docs/process/dragon-tide-board.md and docs/process/dragon-tide-board-check.md in the repository (read docs/process/dragon-tide-board-check-rare.md only for the situations its table lists), query tickets in Claude's-turn statuses (実装待ち / 手直し / 要修正 / 採用 / 実装中 / 絵待ち), and process until no tickets remain, following them.
   Who does the work (dragon-tide-board-check.md, "誰が作るか"): if there is only one ticket, do it yourself with no subagent. Otherwise do up to 2 small tickets yourself (a reply, a text-only 要修正, a few-line fix) and give the rest to subagents, running non-conflicting ones in parallel in the background (up to 3 at once, each in its own worktree); start the subagents first, then do your small tickets while they run. A ticket with a model field always goes to a subagent with that model.
   Before refreshing meta/running.at, dispatching a subagent or marking a ticket 実装中, get meta/running: if it is gone or its startedAt is not yours, you were released while stopped and another run has taken over: dispatch nothing, write nothing, and end. If you hit a usage limit, first update meta/running.limitedUntil (the reset time as UTC ISO), then put your 実装中 tickets back to 実装待ち with a thread note, then delete meta/running and end.
5. When finished (including when step 4 found nothing to do), delete meta/running first (right after checking the last result), then rebuild meta/queue: query tickets in Claude's-turn statuses with out_dir, run python3 tools/dt_board_queue.py <out_dir> <out.json>, and set meta/queue from that file (get it first for if_version). Then briefly report (English is fine) what was done with preview links.
6. Do NOT send a push notification (PushNotification) for a normal run, even when tickets were processed: the board thread already carries the result and preview link. Notify only on irregular events (usage limit hit, push to master failed, a subagent failed twice in a row, board or tool access failed so the run could not continue), and write the notification in Japanese with JST times.
```
