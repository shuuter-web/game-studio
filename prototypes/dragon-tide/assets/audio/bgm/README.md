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

- `gain`: 曲の大きさ（省略すると 1）
- `loopStart` / `loopEnd`: 繰り返す区間（秒）。省略すると曲全体。Suno の曲は終わりがあるので、区間を指定するとつなぎ目が目立たない
- 場面の名前: `title` と、`music.json` の `songs` の名前（`continent`・`riverline`・`citadel` …）
- 曲ファイルが鳴る間、譜面の出来事の旋律（主題）も聞こえなくなる

## Suno で作るとき

進め方：指示文 → suno.com で試聴（ダウンロードしない）→ リテイク（指示文を直して作り直す）→ 採用した曲だけダウンロード → ここに入れる。

- 曲の利用条件（2026年12月に調べた第三者の解説による。作る前に Suno の規約を確認する）:
  商用で使えるのは有料プランで、ダウンロード枠の中で取得した曲。無料プランの曲は個人・非商用のみ。月のダウンロード数に上限がある（Pro 20曲・Premier 60曲）
- このリポジトリは公開されているので、置いた曲ファイルは誰でも取得できる
- Custom モードで Instrumental（歌なし）にし、Style に下の文を貼る。テンポは指定どおりにならないことがある
- 壊れる音・卵の音が埋もれないように、高音が派手すぎる曲は避ける

| 場面 | ファイル名 | Style |
| --- | --- | --- |
| title | title.mp3 | instrumental, quiet fantasy overture, solo flute and french horn taking turns, ancient civilization meets dragons, D minor, 76 BPM, spacious, game soundtrack, seamless loop |
| continent | continent.mp3 | instrumental, dragon army marching across plains, D dorian, 140 BPM, brass riff, frame drums, lute, driving, heroic, 16-bit RPG flavor, steady energy, seamless loop, no fade out |

ほかの地域は `music.json` の `songs.<名前>` の `_about`（曲の狙いと楽器）と `tempo` をもとに同じ形で書く。
