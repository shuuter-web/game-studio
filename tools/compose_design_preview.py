"""Dragon Tide（DT-656〜664 11/28）: 竜の新デザインの見本の絵（design-preview.html）を作る。

  python3 tools/compose_design_preview.py ball mole ...
  → prototypes/dragon-tide/assets/design_candidates/preview_<竜種>_{now,new}.png

ゲームの drawPartSeparatedDragon・codexDragonCanvas と同じ組み方（胴の高さ bodyDrawH・翼の幅 wingDrawW・肩に翼の付け根・
翼を胴の上に重ねて付け根をぼかす・尻尾は胴の後ろから5節）で、
  now … いまの姿（DRAGON_PARTS_ALIAS で借りている絵＋spriteTint を 0.42 で重ねる。index.html の値を読む）
  new … 新しいデザイン（assets/design_candidates/dragon_<竜種>_{body,wing}.png。寸法は tools/sprite_meta.py で測る）
を描く。羽ばたきは開ききった形（flapFactor 1）。
"""
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sprite_meta import body_meta, wing_meta  # noqa: E402

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
GAME = os.path.join(ROOT, "prototypes", "dragon-tide")
CAND = os.path.join(GAME, "assets", "design_candidates")
_INDEX = open(os.path.join(GAME, "index.html"), encoding="utf-8").read()
# DT-639: SPECIES_DEFS などは index.html から js/ に分けたので、index.html が <script src> で読む js/ のファイルもつなげて読む
# （v3.263.7 から src に版の ?v= が付くので、? の前までをファイル名にする）
SRC = _INDEX + "".join(open(os.path.join(GAME, f), encoding="utf-8").read()
                       for f in re.findall(r'<script src="(js/[^"?]+)', _INDEX))

# index.html の定数（描き方を合わせるため。変わったら読み直す）
BODY_DRAW_H, WING_DRAW_W = 27, 25
TAIL_SEGS, TAIL_SEG_LEN, TAIL_WIDTH0, TAIL_START, TAIL_CURL = 5, 4.5, 2.2, 10, 0.14
EVO_TINT_ALPHA = 0.42
WING_ROOT_FADE = 0.03
SCALE = 320 / BODY_DRAW_H   # 胴の高さが 320px になる倍率（ほかの見本の絵と揃える）
SS = 2                      # 尻尾の線を滑らかにする描き込みの倍率


# DT-746（12/15）: ゲームにまだ無い新しい竜種。SPECIES_DEFS に無いので尻尾の有無・色をここに書き、
# 通りの絵は依頼票の名前のまま assets/ に置いたものを読む。翼は「ちっちゃい翼」なのでふつうの竜の3分の1の幅で描く
NEW_SPECIES = {"wagyu": dict(noTail=False, tail=(70, 62, 58, 255), dir=os.path.join(GAME, "assets"), wingDrawW=WING_DRAW_W / 3)}


def species_def(species):
    if species in NEW_SPECIES:
        return {"tint": None, "noTail": NEW_SPECIES[species]["noTail"]}
    m = re.search(r"\n  " + species + r": \{(.*?)\n  \},", SRC[SRC.index("const SPECIES_DEFS"):], re.S)
    block = m.group(1)
    tint = re.search(r'spriteTint: "(#[0-9a-f]{6})"', block)
    return {"tint": tint.group(1) if tint else None, "noTail": "noTail: true" in block}


def alias_parts(species):
    # DT-656 手直し: 専用の絵がもうゲームに入っている竜種（借りていない）は、いまの専用の絵を「いま」として描く
    alias_block = SRC[SRC.index("const DRAGON_PARTS_ALIAS"):]
    alias_block = alias_block[:alias_block.index("\n};")]
    found = re.search(r"\b" + species + r': "([a-z_]+)"', alias_block)
    key = found.group(1) if found else species
    blk = SRC[SRC.index("const DRAGON_PART_SPRITES"):]
    m = re.search(r"\n  " + key + r": \{(.*?)\n  \},", blk, re.S).group(1)
    num = lambda pat: [float(v) for v in re.search(pat, m).groups()]
    cx, cy, w, h = num(r"bodyPivot:\s*\{ cx: ([\d.]+), cy: ([\d.]+), w: (\d+), h: (\d+)")
    lx, ly, rx, ry = num(r"left: \{ x: ([\d.]+), y: ([\d.]+) \}, right: \{ x: ([\d.]+), y: ([\d.]+) \}")
    ax, ay = num(r"wingAnchor: \{ x: ([\d.]+), y: ([\d.]+) \}")
    body = re.search(r'body: "assets/([^"]+)"', m).group(1)
    wing = re.search(r'wing: "assets/([^"]+)"', m).group(1)
    ww = float(re.search(r"wingDrawW: ([\d.]+)", m).group(1))
    bh = float(re.search(r"bodyDrawH: ([\d.]+)", m).group(1))
    return dict(body=os.path.join(GAME, "assets", body), wing=os.path.join(GAME, "assets", wing),
                cx=cx, cy=cy, sl=(lx, ly), sr=(rx, ry), ax=ax, ay=ay, wingDrawW=ww, bodyDrawH=bh, key=key)


# sprite_meta.py の肩は「上55%でいちばん幅の広い行」なので、前脚が胴より大きく張り出す竜種は前脚の所に付いてしまう。
# 手で測った肩（胴の絵の px。x は左右、y は共通）で置き換える（ゲームに入れるときも DRAGON_PART_SPRITES にこの値を書く）
SHOULDER_FIX = {
    "mole": (45, 157, 140),    # 掘る前足（y 70〜115 で幅 190）の後ろ、胴の横
    "whale": (40, 172, 125),   # 前脚の鰭（y 145〜200 で幅 210）の前、胴の横
    # 11/29 の手直し（gen_dragon_design.py --v8）。前の版の値は git の履歴（DT-656 スカラベ 58,214,126・DT-659 4回目 34,67,148）
    "ball": (48, 149, 112),    # DT-656 2回目の手直し（金のスカラベの竜）: 胸の盾と翅の鞘の継ぎ目の横。自動の値は前脚の所に付く
    # DT-656 3回目の手直し（gen_dragon_design.py --v9 A|B|C。頭を真上から）: どれも胸の盾と翅の鞘の継ぎ目の横
    "ball:A": (38, 151, 165), "ball:B": (40, 148, 170), "ball:C": (55, 173, 138),
    # DT-658 4回目（gen_dragon_design.py --v10 A|B|C。念竜）: 首の付け根の後ろ・前脚の前の胸の横。自動の値は頭・角の所に付く
    "magnet:B": (36, 102, 142),   # 12/2 Shooter が B を選んだ（A・C の見本は消した）。ゲームの DRAGON_PART_SPRITES.magnet の肩もこの値
    "magnet": (42, 158, 150),  # DT-658（サイコキネシスの幼い竜）: 大きな頭のすぐ後ろの背の横。自動の値は前脚の所に付く
    "twin": (52, 112, 128),
    # DT-659 6回目（gen_dragon_design.py --v11 A|B|C。華奢な体・まっすぐな首）: 首の付け根の後ろ・前脚の前の胸の横。自動の値は角・前脚の所に付く
    # 12/3 Shooter が C を選んだ（A・B の見本は消した）。同じ日の「翼は肩甲骨のところから」で、肩を首の付け根の後ろ（29, 66, y157）から
    # 前脚の後ろの背の左右の板（肩甲骨）へ下げた。ゲームの DRAGON_PART_SPRITES.twin の肩もこの値
    "twin:C": (29, 62, 185),
    # DT-746（黒毛和牛 A・B・C）: 前脚の後ろの背の肩甲骨の所。自動の値は前脚の先（絵の左右の端）に付く
    "wagyu:A": (62, 175, 118), "wagyu:B": (62, 183, 165), "wagyu:C": (58, 139, 118),
}

# DT-663（11/28 Shooter「ずんぐりデカい体に砲塔が乗るかたちで。砲塔はパーツ分けして回転できるように」）: 砲塔は別の絵を胴の台座に重ねる。
# pivot＝砲塔の絵の回る中心（丸い所の真ん中）、at＝胴の絵の台座の真ん中、scale＝胴の絵の画素に対する砲塔の絵の大きさ
TURRET = {"cannon": dict(src="dragon_cannon_turret.png", pivot=(77, 122), at=(115, 165), scale=0.85)}

# DT-659（11/28 Shooter「相方がいる仕様なので1人で双子になってはダメ。左右非対称のデザインに。翼も片方は小さく」）:
# 右（相方の側）の翼をこの倍率で小さく描く。ゲームでは2列の片方を鏡写しにして、小さい翼・避雷針の角の側どうしを向き合わせる
WING_SCALE_R = {"twin": 0.6}
# 通りごとに翼の描く幅を変える（DRAGON_PART_SPRITES の wingDrawW。DT-658 4回目の念竜 B は念力で浮くので翼が縮んだ通り）
WING_DRAW_W_VARIANT = {"magnet:B": 22}


def new_parts(species, variant=None):
    base = NEW_SPECIES.get(species, {}).get("dir", CAND)
    draw_w = NEW_SPECIES.get(species, {}).get("wingDrawW", WING_DRAW_W)
    bp, wp = (os.path.join(base, f"dragon_{species}_{p}.png") for p in ("body", "wing"))
    if variant:   # 見比べの通り（胴だけ dragon_<竜種>_body_<通り>.png。翼は共通）
        bp = os.path.join(base, f"dragon_{species}_body_{variant}.png")
        wv = os.path.join(base, f"dragon_{species}_wing_{variant}.png")
        if os.path.exists(wv):   # 翼も通りごとに描いた竜種（DT-658 4回目の念竜）
            wp = wv
        species = f"{species}:{variant}"
    b, wg = body_meta(bp), wing_meta(wp)
    if species in SHOULDER_FIX:
        b["shoulder_l"], b["shoulder_r"], b["shoulder_y"] = SHOULDER_FIX[species]
    return dict(new=True, body=bp, wing=wp, cx=b["cx"], cy=b["cy"], sl=(b["shoulder_l"], b["shoulder_y"]),
                sr=(b["shoulder_r"], b["shoulder_y"]), ax=wg["anchor_x"], ay=wg["anchor_y"],
                wingDrawW=WING_DRAW_W_VARIANT.get(species, draw_w), bodyDrawH=BODY_DRAW_H, meta=(b, wg))


# 新しいデザインで色が変わる竜種の尻尾の色（ゲームの DRAGON_ELEMENT_COLORS は入れるときに合わせる。見本の「新」だけに使う）
NEW_TAIL_COLOR = {"magnet": (244, 166, 200, 255)}   # DT-658: 紫からピンク（#f4a6c8）へ


def tail_color(species, new=False):
    if species in NEW_SPECIES:
        return NEW_SPECIES[species]["tail"]
    if new and species in NEW_TAIL_COLOR:
        return NEW_TAIL_COLOR[species]
    blk = SRC[SRC.index("const DRAGON_ELEMENT_COLORS"):]
    r, g, b = re.search(r"\n  " + species + r':\s*\{ body: "rgba\((\d+), (\d+), (\d+)', blk).groups()
    return (int(r), int(g), int(b), 255)


def faded_wing(img, anchor_x):
    a = np.array(img).astype(np.float32)
    fade = img.width * WING_ROOT_FADE
    xs = np.arange(img.width)
    k = np.clip((anchor_x - xs) / fade, 0, 1)
    a[..., 3] *= k[None, :]
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def compose(parts, species, tint, no_tail, turret_deg=None, tail_rgba=None):
    body = Image.open(parts["body"]).convert("RGBA")
    wing = Image.open(parts["wing"]).convert("RGBA")
    s = SCALE * SS
    bh = parts["bodyDrawH"] * s
    kb = bh / body.height
    bw = body.width * kb
    ww = parts["wingDrawW"] * s
    kw = ww / wing.width
    wh = wing.height * kw
    # 原点＝胴のピボット。大きめの画布に描いてから余白を詰める
    size = int(160 * s)
    o = size // 2
    tail = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if not no_tail:   # 尻尾（codexDragonCanvas と同じ：胴の後ろ10から5節・少ししならせる・根元2.2で先へ細く）
        d = ImageDraw.Draw(tail)
        x, y, a = 0.0, TAIL_START, math.pi / 2
        col = tail_rgba or tail_color(species, bool(parts.get("new")))
        for i in range(TAIL_SEGS):
            a += TAIL_CURL
            nx, ny = x + math.cos(a) * TAIL_SEG_LEN, y + math.sin(a) * TAIL_SEG_LEN
            width = max(0.4, TAIL_WIDTH0 * (1 - (i + 1) / (TAIL_SEGS + 1))) * s
            p0, p1 = (o + x * s, o + y * s), (o + nx * s, o + ny * s)
            d.line([p0, p1], fill=col, width=round(width))
            for px, py in (p0, p1):
                d.ellipse([px - width / 2, py - width / 2, px + width / 2, py + width / 2], fill=col)
            x, y = nx, ny
    bimg = body.resize((round(bw), round(bh)), Image.LANCZOS)
    canvas.alpha_composite(bimg, (round(o - parts["cx"] * kb), round(o - parts["cy"] * kb)))
    fw = faded_wing(wing, parts["ax"]).resize((round(ww), round(wh)), Image.LANCZOS)
    small = WING_SCALE_R.get(species, 1.0) if parts.get("new") else 1.0
    for (sx, sy), mirror in ((parts["sl"], False), (parts["sr"], True)):
        px, py = o + (sx - parts["cx"]) * kb, o + (sy - parts["cy"]) * kb
        rx, ry = parts["ax"] * kw, parts["ay"] * kw
        img = fw
        if mirror and small != 1.0:   # 小さい翼（付け根の位置は同じ）
            img = fw.resize((round(ww * small), round(wh * small)), Image.LANCZOS).transpose(Image.FLIP_LEFT_RIGHT)
            canvas.alpha_composite(img, (round(px - (ww - rx) * small), round(py - ry * small)))
            continue
        if mirror:
            img = fw.transpose(Image.FLIP_LEFT_RIGHT)
            canvas.alpha_composite(img, (round(px - (ww - rx)), round(py - ry)))
        else:
            canvas.alpha_composite(img, (round(px - rx), round(py - ry)))
    if turret_deg is not None and species in TURRET:   # 砲塔（頭の向き＝上が 0°。右回りが正）
        t = TURRET[species]
        timg = Image.open(os.path.join(CAND, t["src"])).convert("RGBA")
        kt = kb * t["scale"]
        timg = timg.resize((round(timg.width * kt), round(timg.height * kt)), Image.LANCZOS)
        px, py = t["pivot"][0] * kt, t["pivot"][1] * kt
        # 回る中心を画布の真ん中に置いてから回す
        side = int(max(timg.size) * 2.2)
        holder = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        holder.alpha_composite(timg, (round(side / 2 - px), round(side / 2 - py)))
        holder = holder.rotate(-turret_deg, resample=Image.BICUBIC)
        cx, cy = o + (t["at"][0] - parts["cx"]) * kb, o + (t["at"][1] - parts["cy"]) * kb
        canvas.alpha_composite(holder, (round(cx - side / 2), round(cy - side / 2)))
    if tint:   # 仮の絵の色寄せ（tintedSprites：source-atop で EVO_TINT_ALPHA）。尻尾には重ねない（ゲームも胴・翼の絵とは別に描く）
        rgb = tuple(int(tint[i:i + 2], 16) for i in (1, 3, 5))
        a = np.array(canvas).astype(np.float32)
        a[..., :3] = a[..., :3] * (1 - EVO_TINT_ALPHA) + np.array(rgb) * EVO_TINT_ALPHA
        canvas = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    tail.alpha_composite(canvas)   # 尻尾は胴の下（codexDragonCanvas も尻尾を先に描く）
    canvas = tail
    canvas = canvas.crop(canvas.getbbox())
    return canvas.resize((round(canvas.width / SS), round(canvas.height / SS)), Image.LANCZOS)


def save_pair(one, species, suffix):
    """相方と並んだ姿（右の竜は鏡写し。小さい翼の側どうしが向き合う）を preview_<竜種>_pair<suffix>.png に書く"""
    gap = round(one.width * 0.15)
    pair = Image.new("RGBA", (one.width * 2 + gap, one.height), (0, 0, 0, 0))
    pair.alpha_composite(one, (0, 0))
    pair.alpha_composite(one.transpose(Image.FLIP_LEFT_RIGHT), (one.width + gap, 0))
    pair.save(os.path.join(CAND, f"preview_{species}_pair{suffix}.png"), optimize=True)


def main():
    for arg in sys.argv[1:]:
        if arg.startswith("special="):   # special=heal … 特殊個体の専用の絵（DRAGON_PART_SPRITES のキー）。尻尾は SPECIAL_DEFS の color
            # DT-679 手直し（12/5 Shooter「新規デザインなので見本ページも下さい」）: 特殊個体は SPECIES_DEFS に無いので尻尾の色を別に読む
            key = arg[len("special="):]
            blk = re.search(r'key: "' + key + r'",[^\n]*?color: "#([0-9a-f]{6})"[^\n]*', SRC)
            rgba = tuple(int(blk.group(1)[i:i + 2], 16) for i in (0, 2, 4)) + (255,)
            one = compose(alias_parts(key), key, None, "noTail: true" in blk.group(0), tail_rgba=rgba)
            # 11体並べるので半分の大きさで書く（見本ページを軽くするため。ゲームに近い大きさの倍率も倍にしてある）
            one = one.resize((one.width // 2, one.height // 2), Image.LANCZOS)
            one.save(os.path.join(CAND, f"preview_special_{key}.png"), optimize=True)
            print(f"{arg}: {one.width}x{one.height}")
            continue
        if arg.startswith("game="):   # game=ball_sparkle … ゲームに入っている段階の絵（DRAGON_PART_SPRITES のキー）を寸法もゲームの値で
            # DT-656 手直し（12/4 Shooter「今まで通り見本ページを更新してほしい」）: 進化の段階の絵も見本ページに並べるため
            key = arg[len("game="):]
            species = key.split("_")[0]
            one = compose(alias_parts(key), species, None, species_def(species)["noTail"])
            one.save(os.path.join(CAND, f"preview_{key}.png"), optimize=True)
            print(f"{arg}: {one.width}x{one.height}")
            continue
        if ":" in arg:   # ball:A … 見比べの通り A の見本だけを preview_ball_A.png に描く（DT-656 3回目の手直し）
            species, variant = arg.split(":")
            d = species_def(species)
            new = new_parts(species, variant)
            one = compose(new, species, None, d["noTail"])
            one.save(os.path.join(CAND, f"preview_{species}_{variant}.png"), optimize=True)
            if species in WING_SCALE_R:   # 相方と並んだ姿も通りごとに（DT-659 6回目）
                save_pair(one, species, f"_{variant}")
            b, wg = new["meta"]
            print(f"{arg}: bodyPivot cx {b['cx']} cy {b['cy']} w {b['w']} h {b['h']} / shoulder L {b['shoulder_l']} R {b['shoulder_r']} "
                  f"y {b['shoulder_y']} / wingAnchor {wg['anchor_x']},{wg['anchor_y']} (wing {wg['w']}x{wg['h']})")
            continue
        species = arg
        d = species_def(species)
        now = alias_parts(species)
        compose(now, species, d["tint"], d["noTail"]).save(os.path.join(CAND, f"preview_{species}_now.png"), optimize=True)
        new = new_parts(species)
        compose(new, species, None, d["noTail"], 0 if species in TURRET else None).save(os.path.join(CAND, f"preview_{species}_new.png"), optimize=True)
        if species in WING_SCALE_R:
            save_pair(compose(new, species, None, d["noTail"]), species, "")
        if species in TURRET:   # 砲塔を回した姿（左へ40°・右へ70°）
            for deg in (-40, 70):
                compose(new, species, None, d["noTail"], deg).save(os.path.join(CAND, f"preview_{species}_new_turret{deg}.png"), optimize=True)
        b, wg = new["meta"]
        print(f"{species}: borrowed={now['key']} tint={d['tint']} noTail={d['noTail']} | "
              f"bodyPivot cx {b['cx']} cy {b['cy']} w {b['w']} h {b['h']} / shoulder L {b['shoulder_l']} R {b['shoulder_r']} y {b['shoulder_y']} "
              f"/ wingAnchor {wg['anchor_x']},{wg['anchor_y']} (wing {wg['w']}x{wg['h']})")


if __name__ == "__main__":
    main()
