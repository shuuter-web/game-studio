"""案帳 DT-714（12/12 Shooter「射撃竜…色合いだけ変えたい。ミリタリーっぽいグリーン系に」）:
砲撃竜の絵（assets/dragon_cannon_*.png）を、形はそのままで色だけ軍用のオリーブ緑に塗り替えて
射撃竜の絵（assets/dragon_rifle_*.png）を書き出す。

塗り替えるのは真鍮・銅・茶水晶の色（色相がだいたい 12〜68 度の暖色）だけ。
砲口の朱の帯・軍旗の赤（赤）、砲身の黒い鋼（彩度の低い色）はそのまま残す（緑一色にすると砲身と体が同化するため。DT-663 で
「砲身の色が体と同化しすぎて見えなさそう」と言われた）。境目は色相の幅を少しぼかして段差を出さない。

  python3 tools/gen_rifle_recolor.py            # すべて書き出す
"""
import glob, os
import numpy as np
from PIL import Image

ASSETS = os.path.join(os.path.dirname(__file__), "..", "prototypes", "dragon-tide", "assets")
TARGET_HUE = 74.0 / 360.0   # オリーブドラブ（軍用の緑）
HUE_LO, HUE_HI = 12.0 / 360.0, 68.0 / 360.0   # 塗り替える暖色の幅
FEATHER = 8.0 / 360.0                         # 幅の外側をぼかす量
SAT_MUL = 0.58   # 真鍮の鮮やかさを抑えて、軍用のくすんだ緑に
VAL_MUL = 0.62   # 暗く（真鍮の明るさのままだと黄緑に見える）


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    nz = d > 1e-6
    rm = nz & (mx == r); gm = nz & (mx == g) & ~rm; bm = nz & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    h = h / 6.0
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h, s, mx


def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p = v * (1 - s); q = v * (1 - f * s); t = v * (1 - (1 - f) * s)
    choices = [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]
    out = np.zeros(h.shape + (3,))
    for k, (a, b, c) in enumerate(choices):
        m = i == k
        out[m, 0] = a[m]; out[m, 1] = b[m]; out[m, 2] = c[m]
    return out


def recolor(src, dst):
    arr = np.asarray(Image.open(src).convert("RGBA")).astype(np.float64) / 255.0
    rgb = arr[..., :3]
    h, s, v = rgb_to_hsv(rgb)
    # 暖色の幅の中は 1、外へ FEATHER でなめらかに 0
    w = np.clip(np.minimum(h - (HUE_LO - FEATHER), (HUE_HI + FEATHER) - h) / FEATHER, 0, 1)
    w = w * np.clip(s / 0.12, 0, 1)   # 灰・黒（彩度の低い色）は触らない
    new = hsv_to_rgb(np.full_like(h, TARGET_HUE), s * SAT_MUL, v * VAL_MUL)
    out = rgb * (1 - w[..., None]) + new * w[..., None]
    arr[..., :3] = out
    Image.fromarray(np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)).save(dst, optimize=True)


if __name__ == "__main__":
    for src in sorted(glob.glob(os.path.join(ASSETS, "dragon_cannon_*.png"))):
        dst = src.replace("dragon_cannon_", "dragon_rifle_")
        if src.endswith("_tailtip.png"):
            # 尾の先の軍旗（赤地に金の星）は塗り替えない。赤い旗は緑の体の差し色になり、塗ると赤と緑のまだらになるため
            Image.open(src).save(dst, optimize=True)
        else:
            recolor(src, dst)
        print(os.path.basename(dst))
