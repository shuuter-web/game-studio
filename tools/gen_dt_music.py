"""Dragon Tide（DT-624 手直し8・11/27）: 地域ごとの曲を組み立てて prototypes/dragon-tide/assets/audio/music.json の songs を書き出す。

  python3 tools/gen_dt_music.py          # music.json の songs・band・tug・destroy を書き直す（instruments・sfx・voiceLimit は残す）

なぜ生成するか：21地域＋タイトルの曲を1曲ずつ手で JSON に書くと、和音の音・旋律の高さを MIDI の番号で書くことになり、
直すときに読めない。ここでは曲を「調・旋法・和音の進み（度数）・主題（度数と長さ）・楽団の顔ぶれ・刻みの型」で書き、
MIDI の番号と伴奏の譜面に展開する。ゲームは music.json だけを読む（数値を直すだけなら music.json を直接いじってもよいが、
作り直すときはここを直して書き出す）。

曲の作り（11/27 Shooter「BGM は地域ごとを基本に」「ゼロベースで作り直す」「攻略を進めると楽団が充実していく、に注力」
「地域の一曲の中に、二つの主題を入れて綱引き」「破壊音は SE で、破壊している間は鳴るパートがあると良い」）:
  ・1地域1曲。同じ調・同じ速さの中に「文明の主題」（その地域の人々の曲）と「竜の主題」（攻め込む竜の側の曲）を持つ。
    4小節（phraseBars）ごとにどちらか一方の主題を弾く。竜の側に回す割合は攻略の進み具合で tug.start → tug.end（ゲーム側）。
    主題はそれぞれ8小節で、そちらの側が弾く2回に1回ずつ前半・後半を弾く。
  ・楽団（band）：攻略の進み具合（壊した街の割合）で段が上がり、鳴る楽器が増える（0＝和音の線と主題だけ → 1＝低音 →
    2＝刻み（打楽器）→ 3＝対旋律（分散和音）→ 4＝主題の重ね（別の楽器で）・節目のシンバル・フィル）。段はフレーズの頭でだけ変わる。
  ・壊している間のパート（destroy）：建物が続けて崩れている間だけ、刻みの弦（drive）と太鼓（driveDrum）がふくらむ。
  ・曲調：能天気にしない。文明の側も「攻め込まれる国の誇りと不安」を、その地域の楽器と旋法で。竜の側は同じ調で低く重く。

案帳 DT-766（12/17）: 地域の曲（フィールドBGM）は「フィールドBGMの共通要素」8つで作り直した（下の FIELD と build_field_song）。
上の文明と竜の綱引き（SONGS・build_song）はタイトルの曲だけに残っている。テンポ・旋法の決まりは tools/check.mjs でも見る。
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MUSIC = os.path.normpath(os.path.join(HERE, "..", "prototypes", "dragon-tide", "assets", "audio", "music.json"))

MODES = {
    "aeolian": [0, 2, 3, 5, 7, 8, 10], "dorian": [0, 2, 3, 5, 7, 9, 10], "phrygian": [0, 1, 3, 5, 7, 8, 10],
    "harmonic": [0, 2, 3, 5, 7, 8, 11], "phrygdom": [0, 1, 4, 5, 7, 8, 10], "lydian": [0, 2, 4, 6, 7, 9, 11],
    "in": [0, 1, 5, 7, 8],   # 都節（陰音階）
}
QUALITY = {"m": [0, 3, 7], "M": [0, 4, 7], "d": [0, 3, 6], "p": [0, 7, 12], "s": [0, 5, 7],
           "7": [0, 4, 7, 10], "m7": [0, 3, 7, 10], "M7": [0, 4, 7, 11]}
STEPS = 16

# 楽器ごとの大きさの目安（かけらの鳴りの強さが違うので、主題・重ねの大きさをここでそろえる）
LEAD_GAIN = {"flute": 0.12, "horn": 0.13, "brass": 0.10, "organ": 0.075, "choir": 0.11, "theremin": 0.09, "lead": 0.075,
             "clav": 0.10, "epiano": 0.12, "fmbell": 0.10, "musicbox": 0.11, "accordion": 0.09, "strings": 0.07}
# 主題の高さの真ん中の目安（楽器の鳴りのよい音域。主題はここに近い高さへオクターブ単位でずらす。spec の octave は使わない）
LEAD_CENTER = {"flute": 76, "musicbox": 79, "fmbell": 76, "theremin": 74, "horn": 60, "brass": 60, "choir": 62, "organ": 69,
               "strings": 57, "lead": 64, "clav": 69, "epiano": 69, "accordion": 67}
COUNTER_GAIN = {"flute": 0.06, "harp": 0.06, "lute": 0.08, "marimba": 0.08, "pluck": 0.06, "fmbell": 0.05, "musicbox": 0.06, "bell": 0.04, "clav": 0.06}
BASS_GAIN = {"bass": 0.12, "upright": 0.12, "subbass": 0.12}

# 刻みの型（band 2 から。band 4 で足す節目は FULL）。[楽器, 鳴らす step, 強さ, 大きさ, 何小節ごと（無し＝毎小節）, 鳴らす小節]
GROOVES = {
    "folk":     [["skindrum", [0, 6, 8], [1, 0.6, 0.8], 0.13], ["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.9, 0.4, 0.7, 0.4] * 2, 0.09]],
    "river":    [["shaker", list(range(16)), [0.8, 0.3, 0.5, 0.3] * 4, 0.06], ["rim", [4, 12], [1, 0.8], 0.07], ["tom", [0], [1], 0.08]],
    "court":    [["timpani", [0, 8], [1, 0.7], 0.12, None, None, True], ["snare", [12], [0.6], 0.06]],
    "march":    [["snare", [4, 12, 14], [1, 0.9, 0.5], 0.10], ["kick", [0, 8], [1, 0.8], 0.13], ["hat", [0, 2, 4, 6, 8, 10, 12, 14], [0.8, 0.4] * 4, 0.05]],
    "ritual":   [["taiko", [0, 10], [1, 0.7], 0.14], ["rim", [4, 12], [0.8, 1], 0.06], ["bell", [0], [1], 0.05, 4, 0]],
    "space":    [["kick808", [0, 10], [1, 0.7], 0.13], ["ehat", [0, 2, 4, 6, 8, 10, 12, 14], [0.6, 0.3] * 4, 0.05], ["clap", [12], [0.8], 0.07]],
    "train":    [["shaker", list(range(16)), [1, 0.35, 0.6, 0.35] * 4, 0.08], ["brush", [4, 12], [1, 0.9], 0.08], ["kick", [0, 8, 10], [1, 0.7, 0.5], 0.12]],
    "forest":   [["skindrum", [0, 6, 10], [1, 0.6, 0.7], 0.12], ["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.8, 0.4] * 4, 0.07], ["rim", [3, 11], [0.6, 0.6], 0.05]],
    "electro":  [["kick808", [0, 4, 8, 12], [1, 0.8, 0.9, 0.8], 0.13], ["clap", [4, 12], [1, 1], 0.08], ["ehat", list(range(16)), [0.7, 0.3, 0.5, 0.3] * 4, 0.05]],
    "pulse":    [["kick", [0, 8], [1, 0.8], 0.12], ["ehat", [0, 2, 4, 6, 8, 10, 12, 14], [0.6, 0.3] * 4, 0.05], ["clap", [12], [0.8], 0.06], ["tom", [14], [0.6], 0.07]],
    "heavy":    [["taiko", [0, 7, 8], [1, 0.5, 0.8], 0.15], ["anvil", [4, 12], [0.5, 0.6], 0.04], ["gong", [0], [1], 0.06, 8, 0]],
    "airy":     [["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.6, 0.3] * 4, 0.05], ["rim", [12], [0.7], 0.05], ["tom", [0], [0.8], 0.07]],
    "jungle":   [["skindrum", [0, 3, 6, 10, 12], [1, 0.6, 0.8, 0.7, 0.6], 0.12], ["shaker", list(range(16)), [0.7, 0.3, 0.5, 0.3] * 4, 0.05]],
    "taiko":    [["taiko", [0, 6, 8], [1, 0.6, 0.9], 0.15], ["rim", [4, 12, 14], [0.9, 1, 0.5], 0.07]],
    "hop":      [["rim", [0, 3, 6, 10, 12], [1, 0.6, 0.8, 0.7, 0.6], 0.07], ["tom", [8], [0.8], 0.08], ["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.6, 0.3] * 4, 0.05]],
    "oompah":   [["kick", [0, 8], [1, 0.9], 0.13], ["snare", [4, 12], [0.8, 0.9], 0.08], ["hat", [0, 2, 4, 6, 8, 10, 12, 14], [0.7, 0.4] * 4, 0.04]],
    "gentle":   [["rim", [0], [0.8], 0.05], ["shaker", [8], [0.7], 0.05], ["tom", [0], [0.7], 0.07, 4, 0]],
    "tide":     [["rim", [0, 3, 6, 10, 12], [1, 0.5, 0.7, 0.6, 0.5], 0.06], ["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.7, 0.3] * 4, 0.05], ["tom", [8], [0.7], 0.08]],
    "beacon":   [["skindrum", [0, 8, 11], [1, 0.8, 0.6], 0.13], ["shaker", [0, 2, 4, 6, 8, 10, 12, 14], [0.6, 0.3] * 4, 0.05], ["bell", [0], [1], 0.05, 4, 0]],
    "baroque":  [["timpani", [0, 8], [1, 0.7], 0.12, None, None, True], ["snare", [12], [0.5], 0.05]],
}
# band 4 の節目：8小節ごとのシンバル・4小節ごとのタムのフィル
FULL = [["crash", [0], [1], 0.07, 8, 0], ["tom", [12, 13, 14, 15], [0.6, 0.7, 0.8, 1], 0.08, 4, 3, True]]

BASS = {   # [step, 根音からの半音, 長さ]
    "rootfifth": [[0, 0, 6], [8, 7, 6]],
    "root4": [[0, 0, 3], [4, 0, 3], [8, 0, 3], [12, 7, 3]],
    "root8": [[s, 0 if s % 8 else 0, 2] for s in range(0, 16, 2)],
    "drone": [[0, 0, 16]],
    "synco": [[0, 0, 5], [6, 0, 3], [10, 7, 5]],
    "oompah": [[0, 0, 3], [8, 7, 3]],
    "pulse": [[0, 0, 2], [3, 0, 2], [8, 0, 2], [11, 7, 2], [14, 0, 2]],
}
COUNTER = {   # [step, 和音の何番目の音]（3＝1番目の1オクターブ上）
    "up8": [[0, 0], [2, 1], [4, 2], [6, 3], [8, 2], [10, 1], [12, 0], [14, 1]],
    "flow16": [[s, [0, 1, 2, 3, 4, 3, 2, 1][s % 8]] for s in range(16)],
    "sparse": [[0, 0], [6, 2], [8, 1], [14, 3]],
    "roll": [[0, 0], [3, 1], [6, 2], [8, 3], [11, 2], [14, 1]],
    "bells": [[0, 3], [4, 2], [8, 4], [12, 2]],
}
LINE = {   # 和音の線 [step, 和音の根音から数えた何番目の音（3＝根音の1オクターブ上）, 長さ]。根音は 48〜57 のあたり
    "walk": [[0, 0, 4], [4, 2, 4], [8, 1, 4], [12, 2, 4]],
}
LINE_GAIN = 0.07
DRIVE = [[0, 0, 2], [2, 0, 2], [4, 7, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 7, 2], [14, 12, 2]]   # 壊している間の弦の刻み（8分）

#  曲の書き方：
#   mode・tonic（主題の0度の MIDI）・tempo・groove・bass・counter
#   civ / dragon: chords＝8小節の和音（"度数（0から）＋性質"。度数の前の b/# で半音下げ・上げ。性質 m M d p s 7 m7 M7）、
#                 theme＝8小節の主題（"度数:長さ" を空白で、小節を | で。度数は旋法の音の番号（0から・7で1オクターブ上・負は下）、
#                 + / - で半音上げ・下げ、r は休み。長さは16分音符の数で、1小節で16）、lead（楽器）・octave（主題をずらす半音）
#   pal: counter（対旋律）・double（band 4 で主題を重ねる楽器）・doubleOctave・bassInst・drive（壊している間の刻み）・driveDrum
SONGS = {
    "title": dict(name="タイトル", mood="静かな序曲。笛の文明の主題と、角笛の竜の主題がゆっくり交互に", mode="aeolian", tonic=62, tempo=76,
        groove=None, bass="drone", counter="sparse", fixedBand=1,
        pal=dict(counter="harp", double="choir", bassInst="bass", drive="strings", driveDrum="timpani"),
        civ=dict(lead="flute", octave=12, chords="0m 5M 2M 6M 0m 5M 6M 4M",
                 theme="4:8 2:8 | 2:8 0:8 | 4:6 6:2 9:8 | 8:16 | 7:6 4:2 2:8 | 5:8 2:8 | 6:8 3:8 | 4:16"),
        dragon=dict(lead="horn", octave=-12, chords="0m 0m 5M 4M 0m 0m 5M 4M",
                    theme="0:8 4:8 | 2:8 0:8 | 5:8 2:8 | 1:8 4:8 | 0:4 2:4 4:8 | 7:16 | 5:6 4:2 2:8 | 4:16")),
}


# =================================================================
# 案帳 DT-766（12/17 Shooter 了承「フィールドBGMの共通要素」8つ）: 地域の曲（フィールドBGM）はここで作る
# =================================================================
#  1. 竜の側の曲。曲の性格は全地域で共通にし、地域らしさは楽器1〜2種・旋法・リズムのなまりだけで出す
#  2. テンポ 132〜150（FIELD_TEMPO_MIN〜MAX。下で確かめて外れたら止める）
#  3. 最初の段（band 0）からドラムと8分のベースが走る
#  4. 旋法は短調系だけ（FIELD_MODES。のどかな長調・牧歌的な五音音階は使わない）
#  5. 曲の顔は2小節のリフ（低音〜中低音・RIFF_CENTER）。主旋律（theme）は出来事のフレーズだけ（melody.eventsOnly）
#  6. 1〜4kHz を空ける：リフ・対旋律・線は中低音に置き、高い所はハイハットだけ。BGM の出口に bgmEq（2kHz を下げる山）
#  7. 楽団の段（攻略の進み具合）＋警戒度の層（alert）。首都の区画に入ったら capital.tempoMul 倍で全部の層（js/audio.js）
#  8. 8小節の A・B を交互に（sections。1回り16小節＝132で29秒・150で26秒）
FIELD_TEMPO_MIN, FIELD_TEMPO_MAX = 132, 150
FIELD_MODES = ("aeolian", "dorian", "phrygian", "harmonic")   # どれも短3度を持つ（長3度は持たない）
FIELD_LOOP_SEC = (16, 30)
CAPITAL_TEMPO_MUL = 1.05
BGM_EQ = {"hz": 2000, "q": 0.7, "gainDb": -7}

# 音の役割ごとに空間を分ける。低音と打撃の輪郭を残し、旋律だけを奥へ置く。
AUDIO_MIX = {
    "seReverb": 0.07, "bgmReverb": 0.14, "bgmEcho": 0.08,
    "reverbSeconds": 0.85, "reverbDecay": 3, "echoFeedback": 0.2,
    "duckDepth": 0.3, "duckSeconds": 0.55, "seLowpassHz": 10000,
    "transitionSeconds": 0.18,
}
TRACK_SPACE = {
    "bass": (0, 0, 0), "drive": (0, 0, 0),
    "riff": (-0.10, 0.08, 0.02), "riff2": (0.18, 0.07, 0.02),
    "line": (-0.24, 0.10, 0.035), "counter": (0.24, 0.10, 0.035),
    "theme": (0, 0.12, 0.045), "double": (-0.16, 0.10, 0.025),
}
DRUM_PAN = {"hat": 0.18, "ehat": 0.18, "shaker": -0.22, "rim": -0.12,
            "brush": -0.12, "tom": 0.12, "skindrum": -0.16, "crash": 0.20}


def apply_track_mix(song):
    """譜面の音数は保ちつつ、節目の主旋律とフィルに場所を空ける。"""
    for track in song["tracks"]:
        name, instrument = track["name"], track.get("inst", "")
        space = TRACK_SPACE.get(name)
        if space is None:
            if instrument in ("kick", "kick808", "bass", "subbass", "upright"):
                space = (0, 0, 0)
            elif track["type"] == "drum":
                space = (DRUM_PAN.get(instrument, 0), 0.035, 0)
            else:
                space = (0.10, 0.08, 0.02)
        track["pan"], track["reverbSend"], track["echoSend"] = space
        if name in ("riff2", "counter"):
            track["melodyGain"] = 0.55 if name == "riff2" else 0.6
        if name == "full_tom" and "sections" in song:
            # 警戒度2からのタムと通常の節目フィルを同時に叩かない。
            track["excludeAlertAt"] = 2
    return song

# リフの楽器：大きさと、リフの高さの真ん中の目安（MIDI。48＝ド3＝約130Hz。中低音に置く）
RIFF_GAIN = {"brass": 0.10, "horn": 0.11, "pluck": 0.10, "organ": 0.07, "lute": 0.11, "lead": 0.07, "clav": 0.10,
             "marimba": 0.12, "epiano": 0.11, "accordion": 0.08, "bass": 0.11}
RIFF_CENTER = {"brass": 50, "horn": 52, "pluck": 55, "organ": 52, "lute": 55, "lead": 52, "clav": 55, "marimba": 55,
               "epiano": 55, "accordion": 55, "bass": 47}
FIELD_LEAD_CENTER = {"horn": 62, "brass": 62, "choir": 62, "organ": 64, "flute": 72, "theremin": 69, "lead": 64,
                     "accordion": 64, "clav": 64, "epiano": 64}
FIELD_COUNTER_GAIN = {"lute": 0.07, "harp": 0.07, "marimba": 0.08, "pluck": 0.06, "fmbell": 0.05, "clav": 0.06, "epiano": 0.07}

# 刻みの土台（band 0。どの地域も最初から鳴る）。[楽器, step, 強さ, 大きさ, 何小節ごと, 鳴らす小節, 高さを和音に合わせる]
HAT8 = ["hat", [0, 2, 4, 6, 8, 10, 12, 14], [0.8, 0.45] * 4, 0.045]
FIELD_BEATS = {
    "rock":   [["kick", [0, 6, 8], [1, 0.6, 0.9], 0.14], ["snare", [4, 12], [1, 0.95], 0.09], HAT8],
    "march":  [["kick", [0, 8], [1, 0.85], 0.13], ["snare", [4, 12, 14, 15], [1, 0.9, 0.45, 0.6], 0.09], HAT8],
    "gallop": [["kick", [0, 3, 8, 11], [1, 0.55, 0.9, 0.55], 0.13], ["snare", [4, 12], [1, 0.95], 0.085], HAT8],
    "four":   [["kick808", [0, 4, 8, 12], [1, 0.85, 0.95, 0.85], 0.14], ["clap", [4, 12], [1, 1], 0.07],
               ["ehat", [2, 6, 10, 14], [1, 1, 1, 1], 0.05]],
    "taiko":  [["taiko", [0, 8, 11], [1, 0.85, 0.6], 0.15], ["kick", [0, 8], [0.7, 0.6], 0.08], ["rim", [4, 12], [1, 0.9], 0.07],
               ["hat", [0, 2, 4, 6, 8, 10, 12, 14], [0.7, 0.35] * 4, 0.035]],
    "train":  [["kick", [0, 8, 10], [1, 0.8, 0.5], 0.13], ["brush", [4, 12], [1, 0.9], 0.09],
               ["shaker", list(range(16)), [1, 0.35, 0.6, 0.35] * 4, 0.06]],
}
# 地域のリズムのなまり（band 1 から）
FIELD_ACCENTS = {
    "skindrum": [["skindrum", [3, 6, 10, 14], [0.7, 0.9, 0.7, 0.8], 0.09]],
    "timpani":  [["timpani", [0, 8], [1, 0.75], 0.11, None, None, True]],
    "taiko":    [["taiko", [0, 10], [1, 0.75], 0.12]],
    "tomroll":  [["tom", [10, 11, 14], [0.6, 0.7, 0.9], 0.07, None, None, True]],
    "snareroll": [["snare", [2, 7, 10, 15], [0.35, 0.4, 0.35, 0.45], 0.05]],
    "rim":      [["rim", [3, 7, 11, 15], [0.7, 0.5, 0.7, 0.6], 0.06]],
    "shaker":   [["shaker", list(range(16)), [0.8, 0.3, 0.5, 0.3] * 4, 0.05]],
    "ride":     [["ride", [0, 4, 8, 12], [0.8, 0.6, 0.8, 0.6], 0.035]],
    "gong":     [["gong", [0], [1], 0.06, 4, 0]],
    "clap":     [["clap", [7, 15], [0.5, 0.7], 0.05]],
}
# 刻みの足し（band 2：16分の刻み）・節目（band 4：8小節の頭のシンバルと、部の終わりのタムのフィル）
FIELD_PUSH16 = [["hat", [1, 3, 5, 7, 9, 11, 13, 15], [0.5, 0.35] * 4, 0.03]]
FIELD_FULL = [["crash", [0], [1], 0.07, 8, 0], ["tom", [8, 10, 12, 13, 14, 15], [0.6, 0.6, 0.7, 0.75, 0.85, 1], 0.08, 8, 7, True]]
# 警戒度の層（alert＝その警戒度から鳴る）：1＝蹴りの食い込み、2＝2小節ごとのタムの連打、3＝低い金管の刻み
FIELD_ALERT_DRUMS = {1: [["kick", [3, 11, 14], [0.55, 0.55, 0.7], 0.1]],
                     2: [["tom", [12, 13, 14, 15], [0.6, 0.7, 0.8, 1], 0.08, 2, 1, True]]}
FIELD_ALERT_STAB = {"inst": "brass", "gain": 0.07, "notes": [[0, 12, 3, 1], [6, 12, 2, 0.6], [10, 12, 3, 0.9]]}

# 8分で走るベース（band 0）。[step, 根音からの半音, 長さ, 強さ]
FIELD_BASS = {
    "drive":  [[s, 12 if s in (6, 14) else 0, 2, 1 if s % 4 == 0 else 0.8] for s in range(0, 16, 2)],
    "octave": [[s, 12 if (s // 2) % 2 else 0, 2, 1 if s % 4 == 0 else 0.85] for s in range(0, 16, 2)],
    "fifth":  [[0, 0, 2, 1], [2, 0, 2, 0.8], [4, 7, 2, 0.9], [6, 0, 2, 0.8], [8, 0, 2, 1], [10, 0, 2, 0.8], [12, 7, 2, 0.9], [14, 10, 2, 0.8]],
    "gallop": [[0, 0, 2, 1], [2, 0, 1, 0.7], [3, 0, 1, 0.7], [4, 0, 2, 0.9], [6, 0, 1, 0.7], [7, 0, 1, 0.7], [8, 0, 2, 1],
               [10, 0, 1, 0.7], [11, 0, 1, 0.7], [12, 0, 2, 0.9], [14, 7, 2, 0.8]],
    "pump":   [[s, 0, 2, 1 if s % 4 == 2 else 0.7] for s in range(0, 16, 2)],
}
# 対旋律（band 3）：和音の音を中低音（和音の音の1オクターブ下）で
FIELD_COUNTER = {"up8": [[0, 0], [2, 1], [4, 2], [6, 3], [8, 2], [10, 1], [12, 0], [14, 1]],
                 "roll": [[0, 0], [3, 1], [6, 2], [8, 3], [11, 2], [14, 1]],
                 "sparse": [[0, 0], [6, 2], [8, 1], [14, 3]]}

# 主旋律（出来事のときだけ）の形。和音の根音から数えた旋法の度数（0・2・4＝和音の音、7＝根音の1オクターブ上）。
# （A の形, B の形, 部の終わり）の2小節ずつ。部の1〜6小節は A／B の形を和音ごとに置き、7〜8小節は終わりの形
MELODY_CELLS = {
    "fanfare": ("0:2 0:2 4:4 4:2 2:2 4:4 | 7:8 4:4 2:4", "4:4 7:4 4:4 6:2 4:2 | 2:6 4:2 0:8", "4:4 2:4 4:2 2:2 1:4 | 0:16"),
    "march":   ("0:4 2:2 4:2 7:4 4:4 | 4:4 6:4 7:8", "7:6 6:2 4:4 2:4 | 4:12 r:4", "2:4 4:4 2:8 | 0:12 r:4"),
    "chant":   ("0:6 1:2 0:8 | 2:6 1:2 0:8", "4:6 3:2 2:8 | 2:4 1:4 0:8", "2:8 4:8 | 0:16"),
    "surge":   ("0:2 2:2 4:2 7:10 | 6:2 7:2 6:2 4:10", "4:2 7:2 9:2 7:10 | 4:4 2:4 0:8", "7:4 4:4 2:8 | 0:16"),
    "call":    ("0:4 4:4 r:2 4:2 7:4 | 4:8 r:8", "7:4 4:4 r:2 4:2 2:4 | 0:8 r:8", "4:4 2:4 0:8 | 0:16"),
}

#  地域の曲の書き方：
#   mode（FIELD_MODES）・tonic（主音の MIDI）・tempo・beat（刻みの土台）・accent（地域のリズムのなまり）・bass（8分のベース）
#   riff＝2小節のリフ（"度数:長さ"。度数はその2小節の和音の根音から数えた旋法の度数、負は下、r は休み）と楽器 riffInst、
#   riff2（band 2 でリフを重ねる楽器）・riff2Octave、counter（band 3 の対旋律の楽器）・counterPat、lead（出来事の主旋律の楽器）、
#   cells（MELODY_CELLS の名前）、A・B＝2小節ずつの和音の度数4つ（和音は旋法の音で三和音にする。減三和音・増三和音の度数は使わない）
FIELD = {
    "continent": dict(mood="平原を進む竜の行軍（ドリア）。金管のリフ、味付けは皮の太鼓とリュート", mode="dorian", tonic=50, tempo=140,
        beat="rock", accent="skindrum", bass="drive", riffInst="brass", riff2="horn", counter="lute", counterPat="up8", lead="horn", cells="fanfare",
        riff="0:2 0:1 0:1 r:2 0:2 2:2 3:2 2:2 0:2 | -1:2 -1:1 -1:1 r:2 -1:2 0:4 4:2 3:2", A="0 0 6 3", B="2 6 3 4"),
    "riverline": dict(mood="大河を下る速い流れ（エオリア）。はじく音のリフが転がり、味付けはタムと竪琴", mode="aeolian", tonic=57, tempo=136,
        beat="gallop", accent="tomroll", bass="gallop", riffInst="pluck", riff2="lute", counter="harp", counterPat="roll", lead="choir", cells="surge",
        riff="0:3 0:1 4:2 0:2 3:3 3:1 2:2 0:2 | 0:3 0:1 4:2 0:2 5:4 4:2 2:2", A="0 0 5 6", B="3 3 5 4"),
    "citadel": dict(mood="城門を打ち破る行進（和声的短音階）。オルガンのリフ、味付けはティンパニ", mode="harmonic", tonic=48, tempo=138,
        beat="march", accent="timpani", bass="octave", riffInst="organ", riff2="brass", counter="harp", counterPat="up8", lead="organ", cells="march",
        riff="0:2 0:2 -1:2 0:2 2:4 1:2 -1:2 | 0:2 0:2 -1:2 0:2 4:4 2:2 1:2", A="0 0 5 4", B="3 3 5 4"),
    "frontline": dict(mood="長城へ押し寄せる軍勢（エオリア）。金管のリフ、味付けは小太鼓の装飾", mode="aeolian", tonic=50, tempo=144,
        beat="march", accent="snareroll", bass="drive", riffInst="brass", riff2="horn", counter="pluck", counterPat="up8", lead="horn", cells="march",
        riff="0:1 0:1 0:2 3:2 0:2 4:2 0:2 5:2 4:2 | 0:1 0:1 0:2 3:2 0:2 2:4 -1:4", A="0 0 6 6", B="5 5 3 4"),
    "sanctuary": dict(mood="祠を踏み越える祭りの勢い（フリギアを都節の音で）。リュートのリフ、味付けは和太鼓と拍子木", mode="phrygian", tonic=52, tempo=136,
        beat="taiko", accent="rim", bass="fifth", riffInst="lute", riff2="pluck", counter="harp", counterPat="sparse", lead="flute", cells="chant",
        riff="0:2 0:2 1:2 0:2 r:2 3:2 4:4 | 5:2 4:2 3:2 1:2 0:4 -3:4", A="0 0 1 0", B="5 5 6 1"),
    "asteroids": dict(mood="岩塊を渡る冷たい疾走（エオリア）。シンセのリフと4つ打ち、味付けはFMの鐘とテルミン", mode="aeolian", tonic=47, tempo=140,
        beat="four", accent="tomroll", bass="pump", bassInst="subbass", riffInst="lead", riff2="pluck", counter="fmbell", counterPat="roll", lead="theremin", cells="surge",
        riff="0:3 0:3 4:2 0:3 0:3 6:2 | 0:3 0:3 4:2 0:2 2:2 3:2 2:2", A="0 0 5 5", B="3 3 6 4", muffleHz=7000),
    "railway": dict(mood="軌道を走る機械の追走（ドリア）。クラビネットのリフ、味付けはブラシとシェイカーの16分", mode="dorian", tonic=55, tempo=148,
        beat="train", accent="rim", bass="drive", riffInst="clav", riff2="brass", counter="marimba", counterPat="up8", lead="brass", cells="call",
        riff="0:2 2:2 0:2 2:2 3:2 2:2 0:2 -1:2 | 0:2 2:2 0:2 2:2 4:2 5:2 4:2 2:2", A="0 0 3 3", B="6 6 4 4"),
    "forest": dict(mood="樹海を揺らして進む群れ（ドリア）。低いマリンバのリフ、味付けは皮の太鼓", mode="dorian", tonic=52, tempo=136,
        beat="rock", accent="skindrum", bass="fifth", bassInst="upright", riffInst="marimba", riff2="horn", counter="lute", counterPat="roll", lead="choir", cells="chant",
        riff="0:2 r:1 0:1 2:2 r:1 3:1 4:2 3:2 2:2 0:2 | -2:2 r:1 -2:1 -1:2 r:1 0:1 2:4 0:4", A="0 0 6 6", B="3 3 4 0"),
    "metro": dict(mood="夜の大都会を焼き払う疾走（エオリア）。シンセのリフとサブベース、4つ打ち", mode="aeolian", tonic=53, tempo=150,
        beat="four", accent="clap", bass="pump", bassInst="subbass", riffInst="lead", riff2="pluck", counter="epiano", counterPat="roll", lead="lead", cells="surge",
        riff="0:1 0:1 r:2 0:1 0:1 r:2 7:2 0:2 6:2 4:2 | 0:1 0:1 r:2 0:1 0:1 r:2 3:2 4:2 2:2 1:2", A="0 0 5 6", B="3 3 5 4", muffleHz=9000),
    "plateau": dict(mood="光線の塔をかいくぐる突進（ドリア）。金管のリフ、味付けはFMの鐘とタム", mode="dorian", tonic=57, tempo=142,
        beat="gallop", accent="tomroll", bass="gallop", riffInst="brass", riff2="lead", counter="fmbell", counterPat="up8", lead="brass", cells="call",
        riff="0:4 4:2 0:2 5:4 4:2 3:2 | 0:4 4:2 0:2 7:2 6:2 5:2 4:2", A="0 0 3 6", B="2 2 4 4"),
    "heroland": dict(mood="英雄の国へ挑む勇ましい進軍（エオリア）。角笛のリフ、味付けはティンパニ", mode="aeolian", tonic=50, tempo=140,
        beat="march", accent="timpani", bass="octave", riffInst="horn", riff2="brass", counter="harp", counterPat="up8", lead="horn", cells="fanfare",
        riff="0:2 0:1 0:1 4:4 0:2 0:1 0:1 5:4 | 0:2 0:1 0:1 6:2 5:2 4:2 2:2 3:4", A="0 5 2 6", B="3 5 6 6"),
    "wasteland": dict(mood="巨岩を砕く重い前進（フリギア）。低いベースのリフと和太鼓、味付けは銅鑼", mode="phrygian", tonic=48, tempo=134,
        beat="taiko", accent="gong", bass="drive", riffInst="bass", riff2="brass", counter="marimba", counterPat="sparse", lead="choir", cells="chant",
        riff="0:4 1:2 0:2 r:2 0:2 -2:4 | 0:4 1:2 3:2 r:2 1:2 0:4", A="0 0 1 0", B="5 5 6 1"),
    "skyland": dict(mood="雲海を翔ける群れ（ドリア）。オルガンの回るリフ、味付けはライドシンバルと竪琴", mode="dorian", tonic=53, tempo=138,
        beat="rock", accent="ride", bass="octave", riffInst="organ", riff2="horn", counter="harp", counterPat="roll", lead="choir", cells="surge",
        riff="0:2 4:2 7:2 4:2 0:2 4:2 8:2 4:2 | 0:2 4:2 7:2 4:2 9:2 8:2 7:2 4:2", A="0 0 6 3", B="2 2 6 4"),
    "serpent": dict(mood="蛇神の密林へ絡みつく進軍（フリギア）。リュートのリフ、味付けは皮の太鼓と笛", mode="phrygian", tonic=52, tempo=140,
        beat="rock", accent="skindrum", bass="fifth", riffInst="lute", riff2="pluck", counter="marimba", counterPat="roll", lead="flute", cells="chant",
        riff="0:2 1:2 0:2 -1:2 0:4 r:2 1:2 | 2:2 1:2 0:2 -1:2 -2:4 -1:4", A="0 0 1 1", B="6 6 5 1"),
    "swordway": dict(mood="剣の道を斬り進む（フリギアを都節の音で）。低い金管のリフ、味付けは和太鼓と拍子木と笛", mode="phrygian", tonic=45, tempo=146,
        beat="taiko", accent="rim", bass="drive", riffInst="brass", riff2="lute", counter="pluck", counterPat="sparse", lead="flute", cells="call",
        riff="0:2 0:2 r:2 1:2 0:2 r:2 -2:4 | 0:2 0:2 r:2 3:2 4:2 3:2 1:4", A="0 0 1 0", B="5 5 1 0"),
    "mushroom": dict(mood="増え続けるキノコを踏み荒らす（ドリア）。跳ねるエレピのリフ、味付けはタム", mode="dorian", tonic=47, tempo=138,
        beat="gallop", accent="tomroll", bass="fifth", bassInst="upright", riffInst="epiano", riff2="clav", counter="marimba", counterPat="roll", lead="lead", cells="call",
        riff="0:3 2:1 r:2 0:2 4:3 3:1 r:2 2:2 | 0:3 2:1 r:2 0:2 5:3 4:1 3:2 2:2", A="0 0 3 3", B="6 6 1 4"),
    "bombland": dict(mood="火薬の国を吹き飛ばす速い行進（和声的短音階）。アコーディオンのリフ、味付けは小太鼓の装飾", mode="harmonic", tonic=50, tempo=146,
        beat="march", accent="snareroll", bass="octave", riffInst="accordion", riff2="brass", counter="marimba", counterPat="up8", lead="accordion", cells="march",
        riff="0:2 4:2 -1:2 4:2 0:2 4:2 1:2 4:2 | 2:2 4:2 1:2 4:2 0:2 -1:2 0:4", A="0 0 4 4", B="3 3 0 4"),
    "flowergarden": dict(mood="竜食い花の罠を薙ぎ払う（和声的短音階）。はじく音のリフ、味付けはシェイカーと竪琴", mode="harmonic", tonic=45, tempo=134,
        beat="rock", accent="shaker", bass="drive", riffInst="pluck", riff2="organ", counter="harp", counterPat="roll", lead="choir", cells="fanfare",
        riff="0:4 2:2 4:2 5:4 4:2 2:2 | 0:4 2:2 4:2 6:4 5:2 4:2", A="0 0 3 4", B="5 5 3 4"),
    "beach": dict(mood="浜を打つ波のように寄せる群れ（ドリア）。低いマリンバのリフ、味付けは拍子木とFMの鐘", mode="dorian", tonic=54, tempo=140,
        beat="gallop", accent="rim", bass="gallop", bassInst="upright", riffInst="marimba", riff2="pluck", counter="fmbell", counterPat="sparse", lead="brass", cells="surge",
        riff="0:3 0:3 2:2 r:2 3:2 2:2 0:2 | -1:3 -1:3 0:2 r:2 2:2 4:4", A="0 0 6 6", B="3 3 4 4"),
    "beacon": dict(mood="烽火を消して丘を越える進軍（エオリア）。金管のリフ、味付けは皮の太鼓と角笛", mode="aeolian", tonic=49, tempo=142,
        beat="march", accent="skindrum", bass="drive", riffInst="brass", riff2="horn", counter="lute", counterPat="up8", lead="horn", cells="call",
        riff="0:2 0:2 7:2 0:2 6:2 0:2 4:2 5:2 | 0:2 0:2 7:2 0:2 3:2 4:2 2:4", A="0 0 6 5", B="2 2 6 6"),
}

WARN = []


def deg_semi(mode, d, acc=0):
    sc = MODES[mode]
    n = len(sc)
    return sc[d % n] + 12 * (d // n) + acc


def parse_deg(tok):
    acc = 0
    while tok and tok[-1] in "+-" and len(tok) > 1 and not (tok[-1] == "-" and tok[:-1] == ""):
        acc += 1 if tok[-1] == "+" else -1
        tok = tok[:-1]
    return int(tok), acc


def parse_chord(tok):
    acc = 0
    if tok[0] in "b#":
        acc = -1 if tok[0] == "b" else 1
        tok = tok[1:]
    i = 0
    while i < len(tok) and tok[i].isdigit():
        i += 1
    return int(tok[:i]), acc, tok[i:]


def build_chord(mode, tonic, tok):
    d, acc, q = parse_chord(tok)
    root_rel = deg_semi(mode, d, acc)
    root_pc = (tonic + root_rel) % 12
    ivs = QUALITY[q]
    pcs = [(root_pc + iv) % 12 for iv in ivs]
    # 和音の音：上の3音を 60〜72 のあたりに（効果音・分散和音の高さの基準）
    tones = sorted({60 + ((pc - 60) % 12) for pc in pcs})[:3] if q != "p" else sorted({60 + ((pc - 60) % 12) for pc in pcs[:2]} | {60 + ((pcs[0] - 60) % 12) + 12})
    bass = 36 + ((root_pc - 36) % 12)
    if bass > 45:
        bass -= 12
    # 効果音の音階：旋法の音を基本に、和音の音を入れる（ラの長三和音ではド#）
    sc = [x for x in MODES[mode]]
    key_pc = tonic % 12
    rel = [(p - key_pc) % 12 for p in pcs]
    for r in rel:
        if r not in sc:
            near = min(range(len(sc)), key=lambda k: min(abs(sc[k] - r), 12 - abs(sc[k] - r)))
            sc[near] = r
    names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    return {"name": names[root_pc] + ({"m": "m", "M": "", "d": "dim", "p": "5", "s": "sus4", "7": "7", "m7": "m7", "M7": "maj7"}[q]),
            "root": bass, "tones": tones, "scale": sorted(set(sc)), "_pcs": pcs}


def build_theme(song_id, side, mode, tonic, spec, chords):
    bars = [b.strip() for b in spec["theme"].split("|")]
    if len(bars) != 8:
        raise SystemExit(f"{song_id}.{side}: 主題は8小節（{len(bars)}）")
    out = []
    for bi, b in enumerate(bars):
        notes, s = [], 0
        for tok in b.split():
            dt, ln = tok.split(":")
            ln = int(ln)
            if dt != "r":
                d, acc = parse_deg(dt)
                midi = tonic + deg_semi(mode, d, acc) + spec.get("octave", 0)
                notes.append([s, midi, ln])
                if s in (0, 8) and ln > 2 and (midi % 12) not in chords[bi]["_pcs"]:
                    WARN.append(f"{song_id}.{side} 小節{bi + 1} step{s}: {midi} が和音 {chords[bi]['name']} の音でない")
            s += ln
        if s != STEPS:
            raise SystemExit(f"{song_id}.{side} 小節{bi + 1}: 長さの合計 {s}（16 にする）")
        out.append(notes)
    # 楽器の鳴りのよい音域へオクターブ単位でずらす（和音の確かめは高さの種類だけなので、ずらしても変わらない）
    allm = [n[1] for bar in out for n in bar]
    shift = 12 * round((LEAD_CENTER[spec["lead"]] - sum(allm) / len(allm)) / 12)
    for bar in out:
        for n in bar:
            n[1] += shift
    return out


def drum_tracks(groove, band, prefix):
    tr = []
    for row in groove:
        inst, steps, acc, gain = row[:4]
        every = row[4] if len(row) > 4 else None
        offset = row[5] if len(row) > 5 else None
        pitched = row[6] if len(row) > 6 else False
        t = {"name": f"{prefix}{inst}", "inst": inst, "type": "drum", "gain": gain, "steps": steps, "accents": acc[:len(steps)], "band": band}
        if every:
            t["everyBars"] = every
            t["barOffset"] = offset if offset is not None else every - 1
        if pitched:
            t["pitchSteps"] = [0 if inst != "tom" else 7 - k * 2 for k in range(len(steps))]
            t["pitchFromRoot"] = -12 if inst == "timpani" else 0
        tr.append(t)
    return tr


def build_song(song_id, s):
    mode, tonic = s["mode"], s["tonic"]
    pal = s["pal"]
    song = {"name": s["name"], "_about": s["mood"], "tempo": s["tempo"], "key": tonic, "keyScale": MODES[mode]}
    if s.get("muffleHz"):
        song["muffleHz"] = s["muffleHz"]
    if s.get("fixedBand") is not None:
        song["fixedBand"] = s["fixedBand"]
    for side in ("civ", "dragon"):
        sp = s[side]
        chords = [build_chord(mode, tonic, t) for t in sp["chords"].split()]
        if len(chords) != 8:
            raise SystemExit(f"{song_id}.{side}: 和音は8小節")
        theme = build_theme(song_id, side, mode, tonic, sp, chords)
        for c in chords:
            del c["_pcs"]
        song[side] = {"lead": sp["lead"], "gain": LEAD_GAIN[sp["lead"]], "chords": chords, "theme": theme}
    # 強化・レベルアップのチャイム：竜の主題の最初の3音（オルゴールの高さへ）
    first = [n[1] for bar in song["dragon"]["theme"] for n in bar][:3]
    shift = 12 * round((62 - first[0]) / 12)   # sfxChime が chime.octave（12）を足して鳴らす
    song["motif"] = [m + shift for m in first]
    # 文明・竜が入れ替わったフレーズの頭の合図
    song["civ"]["enter"] = {"inst": "bell", "midi": tonic % 12 + 72, "gain": 0.08}
    song["dragon"]["enter"] = {"inst": "crash", "midi": 60, "gain": 0.06}
    tracks = []
    # v3.246.0（DT-624 手直し9・11/27 Shooter「伴奏なのであれば、単音で目立たせずにコード感のあるラインがいい」）:
    # 和音を重ねて伸ばす床（pad）はやめ、柔らかい鍵盤の単音で和音の音を1つずつたどる線を、いちばん下の段で鳴らす
    tracks.append({"name": "line", "inst": "warm", "type": "line", "gain": LINE_GAIN, "notes": LINE[s.get("line", "walk")], "band": 0})
    tracks.append({"name": "theme", "type": "theme", "band": 0})
    bi = pal.get("bassInst", "bass")
    tracks.append({"name": "bass", "inst": bi, "type": "bass", "gain": BASS_GAIN[bi], "notes": BASS[s["bass"]], "band": 1})
    if s.get("groove"):
        tracks += drum_tracks(GROOVES[s["groove"]], 2, "")
    ci = pal["counter"]
    tracks.append({"name": "counter", "inst": ci, "type": "arp", "gain": COUNTER_GAIN[ci], "notes": COUNTER[s["counter"]], "band": 3,
                   "octave": 12 if ci in ("lute", "marimba", "pluck", "clav") else 0})
    dbl = pal["double"]
    tracks.append({"name": "double", "type": "theme", "inst": dbl, "gain": round(LEAD_GAIN.get(dbl, 0.08) * 0.7, 3),
                   "octave": pal.get("doubleOctave", -12), "band": 4})
    if s.get("groove"):
        tracks += drum_tracks(FULL, 4, "full_")
    # 壊している間のパート（destroy: 建物が続けて崩れている間だけ、その強さで鳴る）
    # v3.248.0（DT-624 手直し10・11/27 Shooter「ビブラートが常にかかっていて単音のラインを鳴らしているやつ」「八分音符で動き続けてる」）:
    # 壊している間の刻みは、ビブラートのかかった弦（strings）を8分で伸ばしていたため、崩れ続ける間ずっと歪んだ単音が鳴って聞こえた。
    # 揺れの無い、はじいてすぐ減るウッドベース（upright）の刻みにする（地域ごとの pal の drive は使わない）
    tracks.append({"name": "drive", "inst": "upright", "type": "bass", "gain": 0.1, "octave": 12,
                   "notes": [[st, semi, 1] for st, semi, _ in DRIVE], "destroy": True})
    dd = pal["driveDrum"]
    tracks.append({"name": "driveDrum", "inst": dd, "type": "drum", "gain": 0.14 if dd in ("taiko", "timpani") else 0.1,
                   "steps": [0, 4, 8, 10, 12], "accents": [1, 0.7, 0.9, 0.6, 0.8], "destroy": True,
                   **({"pitchSteps": [0, 0, 7, 7, 0], "pitchFromRoot": -12} if dd == "timpani" else {})})
    song["tracks"] = tracks
    return song


# 地域の正式な名前（js/strings.js の STRINGS.shapeNames と同じ）
FIELD_NAMES = {"continent": "大陸", "riverline": "大河の線状都市", "citadel": "同心円の城塞都市", "frontline": "長城の防衛線",
               "sanctuary": "四方の祠の結界", "asteroids": "漂う岩塊の小惑星帯", "railway": "無人列車の走る軌道", "forest": "森に覆われた大樹海",
               "metro": "車列の流れる大都会", "plateau": "光線の塔が立つ高原", "heroland": "英雄が守る王国", "wasteland": "巨岩を拝む荒地",
               "skyland": "雲海に浮かぶ浮き城の空", "serpent": "蛇神を祀る密林の国", "swordway": "剣の道の国", "mushroom": "増えるキノコの里",
               "bombland": "爆弾玉の国", "flowergarden": "竜食い花の園", "beach": "宿借りの浜", "beacon": "烽火の連なる高原"}
MODE_NAMES = {"aeolian": "エオリア", "dorian": "ドリア", "phrygian": "フリギア", "harmonic": "和声的短音階"}


def parse_bars(song_id, what, spec, bars_expected):
    """ "度数:長さ ..." を | で区切った小節に。返すのは小節ごとの [step, (度数, 半音のずらし) か None, 長さ] """
    bars = [b.strip() for b in spec.split("|")]
    if len(bars) != bars_expected:
        raise SystemExit(f"{song_id}.{what}: {bars_expected}小節（{len(bars)}）")
    out = []
    for bi, b in enumerate(bars):
        notes, st = [], 0
        for tok in b.split():
            dt, ln = tok.split(":")
            ln = int(ln)
            notes.append([st, None if dt == "r" else parse_deg(dt), ln])
            st += ln
        if st != STEPS:
            raise SystemExit(f"{song_id}.{what} 小節{bi + 1}: 長さの合計 {st}（16 にする）")
        out.append(notes)
    return out


def triad_quality(mode, d):
    """旋法の音で作る三和音の性質（m か M）。減三和音・増三和音の度数は使わない決まりなので止める"""
    third = deg_semi(mode, d + 2) - deg_semi(mode, d)
    fifth = deg_semi(mode, d + 4) - deg_semi(mode, d)
    if fifth != 7:
        raise SystemExit(f"{mode} の度数 {d} は減・増三和音（使わない）")
    return "m" if third == 3 else "M"


def center_shift(notes_by_bar, center):
    allm = [n[1] for bar in notes_by_bar for n in bar]
    return 12 * round((center - sum(allm) / len(allm)) / 12)


def build_field_song(song_id, s):
    mode, tonic = s["mode"], s["tonic"]
    if mode not in FIELD_MODES:
        raise SystemExit(f"{song_id}: 旋法 {mode} は短調系でない")
    if not FIELD_TEMPO_MIN <= s["tempo"] <= FIELD_TEMPO_MAX:
        raise SystemExit(f"{song_id}: テンポ {s['tempo']} が {FIELD_TEMPO_MIN}〜{FIELD_TEMPO_MAX} の外")
    loop = 16 * 4 * 60 / s["tempo"]
    if not FIELD_LOOP_SEC[0] <= loop <= FIELD_LOOP_SEC[1]:
        raise SystemExit(f"{song_id}: 1回り {loop:.1f}秒")
    riff = parse_bars(song_id, "riff", s["riff"], 2)
    cells = [parse_bars(song_id, f"cells.{k}", c, 2) for k, c in enumerate(MELODY_CELLS[s["cells"]])]
    song = {"name": FIELD_NAMES[song_id], "_about": s["mood"], "tempo": s["tempo"], "key": tonic, "keyScale": MODES[mode],
            "mode": mode, "phraseBars": 8, "sections": ["A", "B"], "melody": {"eventsOnly": True}}
    if s.get("muffleHz"):
        song["muffleHz"] = s["muffleHz"]
    for sec in ("A", "B"):
        degs = [int(x) for x in s[sec].split()]
        if len(degs) != 4:
            raise SystemExit(f"{song_id}.{sec}: 和音は2小節ずつ4つ")
        chords, riff_bars, theme = [], [], []
        for pi, d in enumerate(degs):
            ch = build_chord(mode, tonic, f"{d}{triad_quality(mode, d)}")
            # リフは和音の根音から旋法の音でなぞる（上の度数は下へ回して、高さが跳ねないように）
            base = d if d <= 3 else d - 7
            cell = cells[2] if pi == 3 else cells[0 if sec == "A" else 1]
            for half in range(2):
                chords.append(dict(ch))
                riff_bars.append([[st, tonic + deg_semi(mode, base + dg[0], dg[1]), ln] for st, dg, ln in riff[half] if dg is not None])
                bar = []
                for st, dg, ln in cell[half]:
                    if dg is None:
                        continue
                    midi = tonic + deg_semi(mode, d + dg[0], dg[1])
                    if st in (0, 8) and ln > 2 and (midi % 12) not in ch["_pcs"]:
                        WARN.append(f"{song_id}.{sec} 小節{pi * 2 + half + 1} step{st}: 主旋律 {midi} が和音 {ch['name']} の音でない")
                    bar.append([st, midi, ln])
                theme.append(bar)
        rs = center_shift(riff_bars, RIFF_CENTER[s["riffInst"]])
        for bar in riff_bars:
            for n in bar:
                n[1] += rs
        ts = center_shift(theme, FIELD_LEAD_CENTER[s["lead"]])
        for bar in theme:
            for n in bar:
                n[1] += ts
        for c in chords:
            c.pop("_pcs", None)
        song[sec] = {"lead": s["lead"], "gain": LEAD_GAIN[s["lead"]], "chords": chords, "theme": theme, "riff": riff_bars}
    first = [n[1] for bar in song["B"]["theme"] for n in bar][:3]
    shift = 12 * round((62 - first[0]) / 12)
    song["motif"] = [m + shift for m in first]
    tracks = []
    # band 0：刻みの土台・8分のベース・曲の顔のリフ（最初から鳴る＝静かな始まりにしない）
    tracks += drum_tracks(FIELD_BEATS[s["beat"]], 0, "")
    bi = s.get("bassInst", "bass")
    tracks.append({"name": "bass", "inst": bi, "type": "bass", "gain": BASS_GAIN[bi], "notes": FIELD_BASS[s["bass"]], "band": 0})
    tracks.append({"name": "riff", "inst": s["riffInst"], "type": "part", "part": "riff", "gain": RIFF_GAIN[s["riffInst"]], "band": 0})
    tracks.append({"name": "theme", "type": "theme", "band": 0})
    # band 1：地域のリズムのなまりと、和音をたどる低い線
    tracks += drum_tracks(FIELD_ACCENTS[s["accent"]], 1, "accent_")
    tracks.append({"name": "line", "inst": "warm", "type": "line", "gain": LINE_GAIN, "notes": LINE["walk"], "band": 1})
    # band 2：16分の刻みと、リフの重ね（1オクターブ上・中音域の下のほう）
    tracks += drum_tracks(FIELD_PUSH16, 2, "push_")
    r2 = s["riff2"]
    r2gain = RIFF_GAIN.get(r2, 0.08) * 0.55
    r2oct = 12 if RIFF_CENTER.get(r2, 52) - RIFF_CENTER[s["riffInst"]] > 0 or r2 in ("lute", "pluck") else 0
    tracks.append({"name": "riff2", "inst": r2, "type": "part", "part": "riff", "gain": round(r2gain, 3), "octave": r2oct, "band": 2})
    # band 3：対旋律（和音の音を中低音で）
    ci = s["counter"]
    tracks.append({"name": "counter", "inst": ci, "type": "arp", "gain": FIELD_COUNTER_GAIN[ci], "notes": FIELD_COUNTER[s["counterPat"]],
                   "band": 3, "octave": -12})
    # band 4：主旋律の重ね（出来事のときだけ鳴る）と節目
    tracks.append({"name": "double", "type": "theme", "inst": "horn" if s["lead"] != "horn" else "brass",
                   "gain": 0.07, "octave": -12, "band": 4})
    tracks += drum_tracks(FIELD_FULL, 4, "full_")
    # 警戒度の層
    for lv, rows in FIELD_ALERT_DRUMS.items():
        for t in drum_tracks(rows, 0, f"alert{lv}_"):
            t["alert"] = lv
            tracks.append(t)
    tracks.append({"name": "alert3_stab", "inst": FIELD_ALERT_STAB["inst"], "type": "bass", "gain": FIELD_ALERT_STAB["gain"],
                   "notes": FIELD_ALERT_STAB["notes"], "band": 0, "alert": 3})
    # 壊している間のパート（DT-624 手直し10 のまま：はじくウッドベースの8分と太鼓）
    tracks.append({"name": "drive", "inst": "upright", "type": "bass", "gain": 0.1, "octave": 12,
                   "notes": [[st, semi, 1] for st, semi, _ in DRIVE], "destroy": True})
    dd = "taiko" if s["beat"] != "four" else "tom"
    tracks.append({"name": "driveDrum", "inst": dd, "type": "drum", "gain": 0.12 if dd == "taiko" else 0.09,
                   "steps": [0, 4, 8, 10, 12], "accents": [1, 0.7, 0.9, 0.6, 0.8], "destroy": True})
    song["tracks"] = tracks
    return song


# DT-624 手直し11（11/28 Shooter「建物が壊れる音が雑音ノイズみたいで気持ち良く無い。建物の大きさや種類ごとに差をつけつつ」）:
# 壊れる音を材質（木・石・金属）× 大きさ（小・大）の6つのかけら（tools/gen_dt_samples.mjs の smash）に。
# DT-624 手直し13（12/17 Shooter「破裂音に聞こえるくらいタイト。特に一番小さい建物」）: 極小は小の音を高くして鳴らすぶん詰まって聞こえたので +5 → +3
# 材質は STAGE_CONFIGS の時代の順（石器＝木の小屋、古代〜近世＝石、産業〜＝金属）。城壁は石。首都の区画の建物は capital
COLLAPSE = {
    "materialByStage": ["wood", "stone", "stone", "stone", "metal", "metal", "metal", "metal"],
    "wallMaterial": "stone",
    "size": {"tiny": ["s", 3], "small": ["s", 0], "medium": ["l", 4], "large": ["l", 0], "capital": ["l", -3], "wall": ["l", 2]},
    "gain": {"tiny": 0.12, "small": 0.15, "medium": 0.19, "large": 0.23, "capital": 0.27, "wall": 0.17},
    "jitter": [0, -1, 1, -0.5, 0.5, -1.5, 1.5],
    "minGapSec": {"s": 0.04, "l": 0.07},
}
# 2026-12-26（Shooter「SEを曲に合わせて鳴らしたり楽器にしたりするのは止める」）: 曲の調・拍とは無関係に、起きた瞬間に鳴らす。
# egg.pitchStep＝続けて拾うたびに上げる高さ（半音の数。音階ではなく、弾みが付いた感じを出すだけ）
SFX = {
    "egg": {"inst": "se_egg", "gain": 0.2, "minGapSec": 0.06, "resetSec": 1.2, "pitchStep": 0.5, "maxSteps": 12},
    "townFall": {"inst": "se_town_fall", "gain": 0.34},
    "capitalFall": {"inst": "se_capital_fall", "gain": 0.46},
    "alert": {"inst": "se_alarm", "gain": 0.27, "duckBars": 1},
    "chime": {"inst": "se_power_up", "gain": 0.2},
    "hit": {"inst": "se_hurt", "gain": 0.12, "minGapSec": 0.14},
    "dragonDown": {"inst": "se_dragon_down", "gain": 0.22, "minGapSec": 0.18, "jitter": [0, -1.5, 1, -0.5, 1.5, -1]},
    "breath": {"inst": "se_fire_loop", "gain": 0.09, "fullRate": 240},
}
SE_FILES = ["se_egg", "se_hurt", "se_dragon_down", "se_alarm", "se_power_up", "se_fire_loop", "se_town_fall", "se_capital_fall"]
SMASH = [f"smash_{m}_{z}" for m in ("wood", "stone", "metal") for z in ("s", "l")]


def main():
    music = json.load(open(MUSIC, encoding="utf-8"))
    keep = {k: music[k] for k in ("instruments", "_sfx", "sfx", "_mix", "voiceLimit") if k in music}
    for name in ("strings", "timpani", "taiko", "warm"):
        keep["instruments"][name] = {"file": f"{name}.wav", "base": {"strings": 60, "timpani": 41, "taiko": 45, "warm": 60}[name]}
    keep["instruments"].pop("crumble", None)   # DT-624 手直し11: 崩れる音は smash_* に替えた
    for name in SMASH + SE_FILES:
        keep["instruments"][name] = {"file": f"{name}.wav", "base": 60}
    songs = {sid: build_song(sid, s) for sid, s in SONGS.items()}
    songs.update({sid: build_field_song(sid, s) for sid, s in FIELD.items()})
    for song in songs.values():
        apply_track_mix(song)
    out = {
        "_about": ("Dragon Tide の曲と効果音の譜面（DT-624）。ゲームの小さなトラッカーが読む。音の高さは MIDI の番号（60＝ド4）。"
                   "step は16分音符の番号（1小節＝16）。songs は tools/gen_dt_music.py で書き出す（曲を作り直すときはそちらを直す）"),
        "stepsPerBar": STEPS,
        "_songs": ("DT-624 手直し8（11/27）：1地域1曲（キーは STAGE_SHAPES の id。タイトル画面は title）。曲ごとに tempo・key・keyScale、"
                   "civ（文明の主題）と dragon（竜の主題）のそれぞれに lead（主題の楽器）・chords（8小節）・theme（8小節。[step, 高さ, 長さ]）、"
                   "tracks（伴奏。band＝鳴らし始める楽団の段、side＝その側のフレーズだけ、destroy＝壊している間だけ。type は chord・arp・bass・drum・theme）。"
                   "DT-766（12/17）：地域の曲は「フィールドBGMの共通要素」で作り直した。civ・dragon の代わりに sections（A・B。8小節ずつ交互）を持ち、"
                   "A・B それぞれに chords・theme（出来事のときだけの主旋律）・riff（曲の顔の2小節のリフを8小節に展開したもの）。mode＝旋法の名前（短調系だけ）、"
                   "テンポは 132〜150。tracks の type part＝その部の譜面（part の名前）を毎フレーズ弾く、alert＝その警戒度から鳴る層"),
        "capital": {"tempoMul": CAPITAL_TEMPO_MUL},
        "_capital": "DT-766：首都の区画に入ったら（首都か首都の区画の建物に傷が付いたら）、次のフレーズからテンポを tempoMul 倍にして全部の層を鳴らす",
        "bgmEq": BGM_EQ,
        "_bgmEq": "DT-766：BGM だけにかける山の形のイコライザ（hz を中心に gainDb 下げる。q が小さいほど広い）。1〜4kHz（建物が壊れる音・卵の音の帯域）を曲で埋めないため",
        "songs": songs,
        "phraseBars": 4,
        "_band": ("楽団の段（0〜4）。攻略の進み具合（壊した街の割合）が thresholds を越えるごとに1段上がり、その段までの tracks が鳴る"
                  "（0＝和音の線と主題・1＝低音・2＝刻み・3＝対旋律・4＝主題の重ねと節目）。首都を落とすと最後の段。段はフレーズの頭でだけ変わる"),
        "band": {"thresholds": [0, 0.12, 0.3, 0.55, 0.8]},
        "_tug": ("文明の主題と竜の主題の綱引き。フレーズ（phraseBars 小節）ごとにどちらか一方の主題を弾く。竜の側に回す割合は進み具合で start → end。"
                 "首都を落とすと竜の側だけ。calls＝出来事（警戒度アップ・大きな進化・首都の陥落）で、次から竜の側にするフレーズの数"),
        "_melody": ("DT-624 手直し9（11/27 Shooter「主旋律を常に鳴らしてほしいわけでは無い」）：主題（とその重ね）を弾くのは restPhrases 回の伴奏だけのフレーズのあとの1回だけ。"
                    "それ以外のフレーズは主題を弾かず、伴奏（和音の線・低音・刻み・対旋律）だけ。どちらの側の和音で弾くかの綱引きは毎フレーズ続く。"
                    "出来事（tug.calls）で竜が割り込んだフレーズは主題を弾く"),
        "melody": {"restPhrases": 2},
        "tug": {"start": 0.25, "end": 1.0, "calls": {"alert": 1, "evolve": 1, "capitalFall": 2}},
        "_destroy": ("壊している間のパート（tracks の destroy）。崩れた建物の数を windowSec 秒の窓でならし、fullCount 棟で最大。"
                     "minLevel より小さいときは鳴らさない（1棟崩れただけでは入らない）。attackSec でふくらみ、releaseSec で引く"),
        "destroy": {"windowSec": 1.5, "fullCount": 6, "minLevel": 0.25, "attackSec": 0.4, "releaseSec": 2.0},
    }
    out.update(keep)
    out["mix"] = AUDIO_MIX
    out["_mix"] = ("SEとBGMは別の空間系統。mixは共通設定、tracksのpanは左右位置(-1〜1)、"
                   "reverbSend・echoSendは各音から送る絶対量(0〜1)。低音は中央・残響なし。"
                   "melodyGainは主旋律が鳴るフレーズの音量倍率、excludeAlertAtはその警戒度以上で省く層。"
                   "重要SEのダッキングはBGMだけにかけ、SE自身の大きさを保つ")
    # 崩壊は曲に組み込まない（11/27 Shooter「破壊音は破壊音で SE として」）。拍に寄せず、崩れる音をそのまま鳴らす
    out["sfx"] = {"collapse": COLLAPSE, **SFX}
    out["_sfx"] = ("効果音。どれも曲の調・拍とは無関係で、起きた瞬間に鳴らす。楽器の音は使わない（2026-12-26 Shooter）。breath は火の音を鳴らし続け、息の量で大きさだけを変える。"
                   "建物の崩壊（collapse）は曲に組み込まず、壊れる音をすぐ鳴らす。DT-624 手直し11（11/28）：材質（materialByStage＝時代ごと・城壁は wallMaterial）と"
                   "大きさ（size＝建物の大きさごとの [s か l, 高さのずらし]、gain）で smash_<材質>_<s|l> を選ぶ。jitter を順に回して同じ音の繰り返しを崩す（ゲームの乱数は使わない）。"
                   "minGapSec は小（s）と大（l）で別に数える（小屋が続いても大きい建物の音が消えないように）。"
                   "DT-624 手直し12（12/17）：smash_* は楽器のような響きをやめ、短い雑音の粒で作るふつうの破壊音にした。"
                   "DT-624 手直し13（12/17）：破裂音のようにタイトだったので、割れの立ち上がりを数msにして高い所を削り、胴の立ち上がりも丸めた。"
                   "極小（tiny）は小の音を高くして鳴らすぶん詰まって聞こえたので、高さのずらしを +5 から +3 に下げた。"
                   "DT-766 手直し（12/17）：プレイヤーの操作で鳴る音（線を引く間のハープの駆け上がり draw・指を離したときの薙ぎの和音 release）はやめた")
    json.dump(out, open(MUSIC, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"songs {len(songs)} → {MUSIC}")
    for w in WARN:
        print("注意:", w)
    for sid, sg in songs.items():
        if "sections" in sg:
            print(f"  {sid:13s} {sg['name']:12s} テンポ {sg['tempo']}  {MODE_NAMES[sg['mode']]}  1回り {16 * 4 * 60 / sg['tempo']:.1f}秒")
    return 0


if __name__ == "__main__":
    sys.exit(main())
