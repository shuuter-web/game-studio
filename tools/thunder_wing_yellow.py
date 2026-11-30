"""Dragon Tide（DT-650 12/1）: 雷雲竜の翼の黒い所（雷雲の膜・オニキスの原石）を、胴と同じヘリオドールの黄金に塗り替える。

Shooter（11/30）「雷雲竜の翼が黒いのはやはりイマイチな気がしてきたので、体と同じ黄色系にしてもらえますか」「進化前進化後全てです」。
生成AIが使えないときにも同じ絵が作れるように、絵の描き込み（明暗の構造）はそのままに、色だけを置き換える：

  python3 tools/thunder_wing_yellow.py <in.png> <out.png>

- 黄色い所（稲妻の骨・爪・角。色相が黄で彩度の高い画素）は触らない
- それ以外（灰・黒・鋼の青のきらめき）は、明るさを膜の中で伸ばしてから、琥珀がかった黄金の色の段（RAMP）に写す。
  骨のレモン色より少し深い琥珀寄りにして、膜の上でも稲妻の骨が読めるようにする
- 白い面の縁・きらめき（とても明るい画素）は RAMP のいちばん上（淡い金）になり、光ったまま残る
- アルファは触らない（寸法・翼の付け根・光の形はそのまま）
"""
import colorsys
import sys

import numpy as np
from PIL import Image

# 黄金の色の段（明るさ 0〜1 → 色）。いちばん暗い所は輪郭になるので焦げ茶、いちばん明るい所は淡い金
RAMP = [
    (0.00, (80, 48, 8)),
    (0.25, (178, 126, 14)),
    (0.50, (236, 190, 34)),
    (0.75, (252, 224, 86)),
    (1.00, (255, 246, 180)),
]
YELLOW_HUE = (0.08, 0.20)    # 色相（0〜1）。この間で彩度が高い画素は、もとから黄色い所（骨・爪）
YELLOW_SAT = (0.30, 0.50)    # 彩度がこの間で、黄色い所から塗り替える所へなめらかに移る（境目に筋が出ないように）
STRETCH = (2, 99)            # 塗り替える所の明るさを、この百分位で 0〜1 に伸ばす（雷雲の灰は明暗の幅が狭いので）
GAMMA = 0.75                 # 伸ばした明るさの曲げ（1 未満で膜を少し明るく。黄色い胴と同じくらいの明るさに）


def ramp(t):
    t = np.clip(t, 0.0, 1.0)
    out = np.zeros(t.shape + (3,), np.float32)
    for (t0, c0), (t1, c1) in zip(RAMP, RAMP[1:]):
        m = (t >= t0) & (t <= t1)
        k = ((t[m] - t0) / (t1 - t0))[:, None]
        out[m] = np.array(c0, np.float32) * (1 - k) + np.array(c1, np.float32) * k
    return out


def recolor(src, dst):
    arr = np.array(Image.open(src).convert("RGBA")).astype(np.float32)
    rgb, a = arr[..., :3] / 255.0, arr[..., 3]
    hsv = np.array([colorsys.rgb_to_hsv(*px) for px in rgb.reshape(-1, 3)]).reshape(rgb.shape)
    hue, sat = hsv[..., 0], hsv[..., 1]
    is_yellow_hue = (hue >= YELLOW_HUE[0]) & (hue <= YELLOW_HUE[1])
    keep = np.where(is_yellow_hue, np.clip((sat - YELLOW_SAT[0]) / (YELLOW_SAT[1] - YELLOW_SAT[0]), 0, 1), 0.0)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    target = (a > 0) & (keep < 1)
    lo, hi = np.percentile(lum[target & (a > 128)], STRETCH)
    t = np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1) ** GAMMA
    gold = ramp(t) / 255.0
    out = rgb * keep[..., None] + gold * (1 - keep[..., None])
    arr[..., :3] = np.clip(out * 255.0 + 0.5, 0, 255)
    Image.fromarray(arr.astype(np.uint8), "RGBA").save(dst, optimize=True)
    print(f"{dst}: 塗り替えた画素 {int((target & (keep < 0.5)).sum())}（明るさ {lo:.2f}〜{hi:.2f} を伸ばした）")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    recolor(sys.argv[1], sys.argv[2])
