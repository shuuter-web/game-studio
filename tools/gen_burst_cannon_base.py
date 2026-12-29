"""Dragon Tide: 破裂砲の台の絵を、届いた B のトゲ付きの台から作る（案帳 DT-740 手直し）。

    python3 tools/gen_burst_cannon_base.py <届いた台の元絵.png> [出力.png]     # 続けて python3 tools/gen_dt_webp.py

12/29 Shooter「基本はBの路線…トゲはない方がいいです。どの地域でも使いますし、癖がありすぎない方がいい」。
トゲは赤い輪の外から生えているので、赤い輪までを丸く切り出し、外側に鋼の縁を1本足して閉じる
（元絵は chore/dt-740-images ブランチの assets/incoming/DT-740/building_burst_cannon_base_B.png）。
"""
import sys
import numpy as np
from PIL import Image

SIZE = 256             # 仕上げの直径 px
SUPERSAMPLE = 4
# 元絵の幅を 1 とした値（元絵を測った）
CENTER = (0.500, 0.5025)
CUT_RADIUS = 0.312     # 赤い輪の外の縁。これより外はトゲ
INK_WIDTH = 0.010      # 元絵の墨の線の太さ
RIM_WIDTH = 0.036
INK = (14, 14, 16)
RIM_LIGHT, RIM_DARK = (134, 134, 138), (82, 82, 86)


def main():
    source = Image.open(sys.argv[1]).convert("RGBA")
    out_path = sys.argv[2] if len(sys.argv) > 2 else "prototypes/dragon-tide/assets/building_burst_cannon_base.png"
    width = source.width
    outer = CUT_RADIUS + INK_WIDTH + RIM_WIDTH + INK_WIDTH * 1.4
    canvas = SIZE * SUPERSAMPLE
    box = [(CENTER[0] - outer) * width, (CENTER[1] - outer) * width, (CENTER[0] + outer) * width, (CENTER[1] + outer) * width]
    art = np.asarray(source.resize((canvas, canvas), Image.LANCZOS, box=box)).astype(float)
    grid = (np.arange(canvas) + 0.5) / canvas * 2 * outer - outer
    x, y = np.meshgrid(grid, grid)
    radius = np.hypot(x, y)
    image = np.zeros_like(art)
    image[radius <= outer] = (*INK, 255)
    # 縁は内側半分を明るく、外側半分を暗く（元絵と同じ2段塗り）
    rim_inner = CUT_RADIUS + INK_WIDTH
    image[(radius > rim_inner) & (radius <= rim_inner + RIM_WIDTH)] = (*RIM_DARK, 255)
    image[(radius > rim_inner) & (radius <= rim_inner + RIM_WIDTH * 0.45)] = (*RIM_LIGHT, 255)
    inside = radius <= CUT_RADIUS
    image[inside] = art[inside]
    image[inside, 3] = 255
    premultiplied = image.copy()
    premultiplied[..., :3] *= image[..., 3:] / 255
    small = premultiplied.reshape(SIZE, SUPERSAMPLE, SIZE, SUPERSAMPLE, 4).mean(axis=(1, 3))
    small[..., :3] /= np.maximum(small[..., 3:], 1) / 255
    Image.fromarray(small.clip(0, 255).round().astype(np.uint8), "RGBA").save(out_path)
    print(out_path)


main()
