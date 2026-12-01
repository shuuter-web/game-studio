"""Dragon Tide（DT-663）: 画像生成が使えないときの、手順で作る原石・全身カットの絵（仮）。

  python3 tools/gen_gem_procedural.py cannon
  → prototypes/dragon-tide/assets/dragon_cannon_{rough,sparkle}_{body,wing,turret}.png

11/29 に tools/gen_gem_restyle.py（画像生成）で砲撃竜の原石・全身カットを作ろうとしたら、生成の前払いが尽きていた（HTTP 402）。
生成の描写（GEMS・EXTRA の "cannon"・"cannon_turret"）は gen_gem_restyle.py に入れてあるので、使えるようになったら
  python3 tools/gen_gem_restyle.py cannon <rough|sparkle> <body|wing|turret>
で描き直して、この仮の絵を置き換える（輪郭は同じなので DRAGON_PART_SPRITES の寸法・飾りの位置はそのまま使える）。

作り方（乱数は使わない。面の区切りは番号のハッシュで決める）:
  1. 明るさを石の色の並び（茶水晶＝ウイスキー色のスモーキー・クォーツ）に写し替える。砲塔の砲身は黒いスピネル・砲口の帯は赤いガーネットの色のまま
  2. ずらした格子を三角に切って面にし、面ごとに色を平らにならして明るさを変える（全身カット）。原石は大きな面で、白い縁を引かず割れ目を暗く
  3. 元の絵の暗い線（輪郭・鎧の区切り・鋲）は残す（形が読めるように）。輪郭は元の絵のアルファのまま
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "prototypes", "dragon-tide", "assets"))
sys.path.insert(0, HERE)
from gen_cannon_turret import BARREL, MUZZLE  # noqa: E402

# 明るさ（0〜255）→ 色
SMOKY_QUARTZ = ((0, (26, 10, 2)), (60, (86, 38, 8)), (120, (172, 92, 26)), (175, (226, 146, 52)), (220, (252, 204, 110)), (255, (255, 246, 210)))
BLACK_SPINEL = ((0, (4, 4, 8)), (90, (22, 24, 32)), (170, (62, 70, 88)), (230, (150, 164, 190)), (255, (230, 238, 255)))
RED_GARNET = ((0, (24, 0, 4)), (80, (110, 8, 20)), (160, (196, 26, 40)), (220, (250, 90, 96)), (255, (255, 200, 200)))
STAGES = {   # 面の大きさ（画素）・面ごとの明るさの揺れ・元の絵の細部を残す割合・白い縁の濃さ・割れ目の濃さ・きらめきの星の数
    "sparkle": dict(cell=30, spread=0.38, detail=0.3, edge=0.4, crack=0.0, stars=7, gain=1.1),
    "rough": dict(cell=44, spread=0.26, detail=0.6, edge=0.0, crack=0.3, stars=0, gain=1.0),
}
INK = 46          # 元の絵でこれより暗い所は線として残す


def ramp(lum, stops):
    xs = [s[0] for s in stops]
    return np.stack([np.interp(lum, xs, [s[1][ch] for s in stops]) for ch in range(3)], -1)


def hash01(*v):
    h = 2166136261
    for x in v:
        h = ((h ^ (int(x) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFFFF) / 0xFFFFFF


def triangles(w, h, cell, salt):
    """ずらした格子の点を三角に切る（四角ごとに対角線の向きを交互に）"""
    cols, rows = w // cell + 3, h // cell + 3
    pts = {}
    for j in range(rows):
        for i in range(cols):
            jx = (hash01(i, j, salt, 1) - 0.5) * cell * 0.7
            jy = (hash01(i, j, salt, 2) - 0.5) * cell * 0.7
            pts[i, j] = ((i - 1) * cell + jx, (j - 1) * cell + jy)
    tris = []
    for j in range(rows - 1):
        for i in range(cols - 1):
            a, b, c, d = pts[i, j], pts[i + 1, j], pts[i + 1, j + 1], pts[i, j + 1]
            if (i + j) % 2:
                tris += [(a, b, c), (a, c, d)]
            else:
                tris += [(a, b, d), (b, c, d)]
    return tris


def star(draw, x, y, r):
    draw.polygon([(x, y - r), (x + r * 0.22, y - r * 0.22), (x + r, y), (x + r * 0.22, y + r * 0.22),
                  (x, y + r), (x - r * 0.22, y + r * 0.22), (x - r, y), (x - r * 0.22, y - r * 0.22)], fill=(255, 255, 255, 235))


def gemify(img, stage, palettes, salt):
    """palettes: 画素ごとの色の並びを決める関数 (w, h) → 番号の配列と、番号ごとの色の並びの組"""
    st = STAGES[stage]
    a = np.array(img.convert("RGBA")).astype(np.float32)
    h, w = a.shape[:2]
    alpha = a[..., 3]
    lum = a[..., :3] @ np.array([0.30, 0.59, 0.11], np.float32)
    which, stops = palettes(w, h)
    color = np.zeros((h, w, 3), np.float32)
    for k, sp in enumerate(stops):
        m = which == k
        color[m] = ramp(np.clip(lum[m] * st["gain"], 0, 255), sp)
    # 面の番号を塗った絵（三角ごとに番号の色）
    label = Image.new("I", (w, h), 0)
    d = ImageDraw.Draw(label)
    tris = triangles(w, h, st["cell"], salt)
    for n, t in enumerate(tris):
        d.polygon(t, fill=n + 1)
    lab = np.array(label, np.int64)
    # 面ごとの平均の色（石の色の並びが違う所は別の面にする）
    key = lab * len(stops) + which
    flat_key = key.ravel()
    inside = (alpha > 0).ravel()
    n_keys = int(flat_key.max()) + 1
    cnt = np.bincount(flat_key[inside], minlength=n_keys).astype(np.float32)
    mean = np.stack([np.bincount(flat_key[inside], weights=color.reshape(-1, 3)[inside, ch], minlength=n_keys) for ch in range(3)], -1)
    mean /= np.maximum(cnt, 1)[:, None]
    shade = np.array([1 + (hash01(k, salt, 7) - 0.5) * 2 * st["spread"] for k in range(n_keys)], np.float32)
    facet = mean[key] * shade[key][..., None]
    out = facet * (1 - st["detail"]) + color * st["detail"]
    # 面の境目（白い縁・割れ目）
    edge = np.zeros((h, w), bool)
    edge[:, 1:] |= key[:, 1:] != key[:, :-1]
    edge[1:, :] |= key[1:, :] != key[:-1, :]
    edge &= alpha > 200
    if st["edge"] > 0:
        out[edge] = out[edge] * (1 - st["edge"]) + 255 * st["edge"]
    if st["crack"] > 0:
        out[edge] = out[edge] * (1 - st["crack"])
    # 元の絵の暗い線は残す
    ink = lum < INK
    out[ink] = color[ink] * 0.6
    res = np.dstack([np.clip(out, 0, 255), alpha]).astype(np.uint8)
    img_out = Image.fromarray(res, "RGBA")
    if st["stars"]:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        ys, xs = np.nonzero(alpha > 250)
        for s in range(st["stars"]):
            i = int(hash01(s, salt, 11) * (len(xs) - 1))
            star(sd, xs[i], ys[i], 4 + hash01(s, salt, 12) * 4)
        layer = layer.filter(ImageFilter.GaussianBlur(0.4))
        img_out.alpha_composite(layer)
        arr = np.array(img_out)
        arr[..., 3] = alpha.astype(np.uint8)   # 輪郭は元の絵のアルファのまま
        img_out = Image.fromarray(arr, "RGBA")
    return img_out


def one_palette(w, h):
    return np.zeros((h, w), np.int64), [SMOKY_QUARTZ]


def turret_palettes(w, h):
    """砲塔：丸い所は茶水晶、砲身は黒いスピネル、砲口の帯は赤いガーネット（tools/gen_cannon_turret.py と同じ場所）"""
    which = np.zeros((h, w), np.int64)
    ys, xs = np.mgrid[0:h, 0:w]
    for k, b in ((1, BARREL), (2, MUZZLE)):
        which[(xs >= b[0]) & (xs < b[2]) & (ys >= b[1]) & (ys < b[3])] = k
    return which, [SMOKY_QUARTZ, BLACK_SPINEL, RED_GARNET]


def main():
    species = sys.argv[1] if len(sys.argv) > 1 else "cannon"
    if species != "cannon":
        raise SystemExit("いまは cannon だけ")
    for stage in ("rough", "sparkle"):
        for part, pal, salt in (("body", one_palette, 1), ("wing", one_palette, 2), ("turret", turret_palettes, 3)):
            src = Image.open(os.path.join(ASSETS, f"dragon_{species}_{part}.png"))
            out = gemify(src, stage, pal, salt + (10 if stage == "rough" else 0))
            out.save(os.path.join(ASSETS, f"dragon_{species}_{stage}_{part}.png"), optimize=True)
            print(stage, part, out.size)


if __name__ == "__main__":
    main()
