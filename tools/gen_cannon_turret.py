"""Dragon Tide（DT-663 手直し）: 砲撃竜の砲塔の絵の砲身を、胴の真鍮と見分けられる色に塗り直す。

  python3 tools/gen_cannon_turret.py
  → prototypes/dragon-tide/assets/design_candidates/dragon_cannon_turret.png（見本ページの組み方 compose_design_preview.py が読む）と
    prototypes/dragon-tide/assets/dragon_cannon_turret.png（ゲーム・宝石の砲塔の下絵）

11/29 Shooter「いい感じです。砲身の色が体と同化しすぎて見えなさそうなのでもう少し目立つようにできますか」。
生成した砲塔（dragon_cannon_turret_brass.png。丸い真鍮の砲塔・短く太い砲身）は形を OK してもらったので、描き直さずに色だけ変える
（明るさは元の絵のまま色だけ写し替えるので、鋲・縁の線・照りの位置は変わらない）:
  砲身         … 黒い焼き入れの鋼（青みの暗い鉄色）。真鍮の胴・砲塔の上で黒く抜けて見える
  砲口の帯     … 朱の塗り。小さく描いても砲の向きが読める
  砲塔の丸い所 … 真鍮を少し赤みの銅に寄せ、胴の真鍮と別の部品に見せる
乱数は使わない（毎回同じ絵）。
"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
CAND = os.path.normpath(os.path.join(HERE, "..", "prototypes", "dragon-tide", "assets", "design_candidates"))
ASSETS = os.path.dirname(CAND)

# 元の絵（155×200。砲身が上＝前）の場所（絵の画素）
MUZZLE = (48, 0, 107, 28)      # 砲口の帯（x0, y0, x1, y1）
BARREL = (50, 28, 105, 84)     # 砲身（砲塔の丸い所の上の縁まで。付け根の両脇の金具も砲身の色に）
# 明るさ（0〜255）→ 色。暗い所は縁の線なのでほぼ黒のまま
STEEL = ((0, (6, 7, 10)), (70, (26, 29, 36)), (150, (66, 74, 90)), (215, (128, 140, 160)), (255, (210, 222, 240)))
VERMILION = ((0, (20, 4, 4)), (70, (110, 18, 12)), (150, (206, 48, 30)), (215, (246, 112, 70)), (255, (255, 210, 170)))
COPPER = (1.0, 0.86, 0.78)     # 丸い所の真鍮に掛ける色（赤・緑・青の倍率）


def ramp(lum, stops):
    out = np.zeros(lum.shape + (3,), np.float32)
    xs = [s[0] for s in stops]
    for ch in range(3):
        out[..., ch] = np.interp(lum, xs, [s[1][ch] for s in stops])
    return out


def recolor(img):
    a = np.array(img.convert("RGBA")).astype(np.float32)
    rgb = a[..., :3]
    lum = rgb @ np.array([0.30, 0.59, 0.11], np.float32)
    out = rgb * np.array(COPPER, np.float32)
    ys, xs = np.mgrid[0:a.shape[0], 0:a.shape[1]]

    def box(b):
        return (xs >= b[0]) & (xs < b[2]) & (ys >= b[1]) & (ys < b[3])

    for b, stops in ((BARREL, STEEL), (MUZZLE, VERMILION)):
        m = box(b)
        out[m] = ramp(lum[m], stops)
    a[..., :3] = np.clip(out, 0, 255)
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def main():
    src = Image.open(os.path.join(CAND, "dragon_cannon_turret_brass.png"))
    out = recolor(src)
    for d in (CAND, ASSETS):
        out.save(os.path.join(d, "dragon_cannon_turret.png"), optimize=True)
    print("dragon_cannon_turret.png", out.size)


if __name__ == "__main__":
    main()
