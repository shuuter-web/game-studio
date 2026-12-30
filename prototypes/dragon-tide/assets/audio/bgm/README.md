# Suno の曲を BGM にする

このフォルダに曲ファイル（mp3 / ogg / wav）を置き、`bgm.json` の `tracks` に場面を書くと、その場面だけ曲ファイルが繰り返し鳴る。
書いていない場面と、読めなかった曲は、今までどおり `../music.json` の譜面を演奏する。効果音は変わらない。

```json
{
  "tracks": {
    "title":     { "file": "title.mp3" },
    "continent": { "file": "continent.mp3", "gain": 0.8, "loopStart": 12.0, "loopEnd": 108.0 }
  }
}
```

- `gain`: 曲の大きさ（省略すると 1）。Suno の曲はそのままだと譜面の曲より約7.5 dB 大きいので、0.45 前後にする（v3.453.0 で実測）。曲ごとの差は、-15.5 LUFS の曲を 0.45 として LUFS の差のぶん上下させる
- `loopStart` / `loopEnd`: 繰り返す区間（秒）。省略すると曲全体。Suno の曲は終わりがあるので、区間を指定するとつなぎ目が目立たない
- 場面の名前: `title` と、`music.json` の `songs` の名前（`continent`・`riverline`・`citadel` …）
- `title`: タイトル画面と竜選びの間、背景の地域が替わっても鳴り続ける（DT-884）
- `ending`: 最後の国を滅ぼしたランの、締めと結果の画面で鳴る（DT-884）。最後の国ではステージクリアの曲を挟まない。譜面は無い
- `fadeIn`: 入りにかける秒数（省略すると 1 秒）。0 にすると1音目からそのままの大きさで始まる
- `stageclear`: 首都のとどめで戦闘の曲を消し、「首都陥落」の見出しから世界図で次の国を選ぶまで鳴る（DT-865）。譜面は無い
- 曲ファイルが鳴る間、譜面の出来事の旋律（主題）も聞こえなくなる

## Suno で作るとき

進め方：指示文 → suno.com で試聴（ダウンロードしない）→ リテイク（指示文を直して作り直す）→ 採用した曲だけダウンロード → ここに入れる。

- 曲の利用条件（2026年12月に調べた第三者の解説による。作る前に Suno の規約を確認する）:
  商用で使えるのは有料プランで、ダウンロード枠の中で取得した曲。無料プランの曲は個人・非商用のみ。月のダウンロード数に上限がある（Pro 20曲・Premier 60曲）
- このリポジトリは公開されているので、置いた曲ファイルは誰でも取得できる
- Custom モードで Instrumental（歌なし）にし、Style に下の文を貼る。テンポは指定どおりにならないことがある
- 壊れる音・卵の音が埋もれないように、高音が派手すぎる曲は避ける

いま入っている曲（どれも Suno Pro・v6.1・長さの指定 150 秒）:

| 場面 | ファイル名 | Suno の曲 |
| --- | --- | --- |
| continent | continent.mp3 | https://suno.com/song/d979780a-ccc8-4014-8551-605108bfd788 |
| forest | forest.mp3 | https://suno.com/song/471b7247-a2b4-40ce-bfeb-e66000649acf |
| riverline | riverline.mp3 | https://suno.com/song/0d9d403d-6058-49d4-962b-4f19c7ac4a43 |
| citadel | citadel.mp3 | https://suno.com/song/b3262e91-1fd1-4c02-b1b9-76b9ed024569 |
| frontline | frontline.mp3 | https://suno.com/song/f274dd40-f110-4702-8137-0bf3a9a5f59d |
| sanctuary | sanctuary.mp3 | https://suno.com/song/be0a11c0-feab-4411-896e-95792edec8f6 |
| asteroids | asteroids.mp3 | https://suno.com/song/c41a9f48-1f1d-4088-8458-bd18ff2dd145 |
| railway | railway.mp3 | https://suno.com/song/d319c2ab-e7a9-43e9-9cc3-8a4ece4a7e30 |
| swordway | swordway.mp3 | https://suno.com/song/d8a17bd9-1ad1-4c74-88a9-19e3b2d4c8e1 |
| serpent | serpent.mp3 | https://suno.com/song/e5038328-0629-4ef0-b2d9-38cf7e50b378 |
| flowergarden | flowergarden.mp3 | https://suno.com/song/9184dc8f-96a1-48fa-815d-fd2f086fcf6b |
| mine | mine.mp3 | https://suno.com/song/c41bfbc9-85a9-4e19-8fd0-aa26c31459c1 |
| bombland | bombland.mp3 | https://suno.com/song/7dfb8c60-dfa6-44b3-b780-85e9bab8ff25 |
| metro | metro.mp3 | https://suno.com/song/4a0a23bf-9909-4c5c-aa15-07e82bd1088e |
| mushroom | mushroom.mp3 | https://suno.com/song/6ce1155d-e895-4e43-8a57-1dfb9a24f9a9 |
| plateau | plateau.mp3 | https://suno.com/song/c3e20db8-0449-44d1-b6a9-91cd7c0a10bf |
| heroland | heroland.mp3 | https://suno.com/song/d4ad9431-0de6-4172-be35-a617d79236e7 |
| wasteland | wasteland.mp3 | https://suno.com/song/9e165774-410a-43e9-ae65-2f3e6ebc8254 |
| skyland | skyland.mp3 | https://suno.com/song/cab0599f-f77a-41d1-9e07-08a536e93719 |
| beach | beach.mp3 | https://suno.com/song/c1a519db-8bc5-4056-895b-dedd8f7e3713 |
| beacon | beacon.mp3 | https://suno.com/song/39dfd80b-66c1-47e8-8f28-f7ae14546933 |
| title（タイトル画面） | title.mp3 | https://suno.com/song/1d9d4c50-00ea-4bc5-b794-5ef73157b800 |
| ending（完走の締め） | ending.mp3 | https://suno.com/song/6cae1138-63b0-47d2-a88f-ebf5c8690011 |
| stageclear（ステージクリア） | stageclear.mp3 | https://suno.com/song/dc29bdbd-a0db-432c-ab78-9651ed829b12 |

方針（Shooter）: 8bit ゲーム機風の音源、戦闘中の曲は速い BPM。Style にループを意識した指定（seamless loop など）は入れない（単調になる）。

ほかの地域は `music.json` の `songs.<名前>` の `_about`（曲の狙いと楽器）と `tempo` をもとに同じ形で書く。
