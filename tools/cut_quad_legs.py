"""Dragon Tide: 四つ足の敵の1枚絵を「胴」と「足4本」に切り分ける（案帳 DT-708）。

  python3 tools/cut_quad_legs.py            # SPRITES の全部を切る
  python3 tools/cut_quad_legs.py shockman   # 1つだけ
  python3 tools/cut_quad_legs.py --check    # 切り分けの確かめの絵（足ごとに色分け）を scratch に書く（--out <フォルダ>）

なぜ：1枚絵のまま滑るように動くと足が固まって見えるので、足だけを付け根（hip）を軸に振って歩かせたい。
新しく絵を頼まずに、今の絵から切り出す＝止まっているときは元の1枚絵と画素まで同じ見た目になる（図鑑とも同じ）。

切り方：SPRITES の body（元の絵の画素座標の多角形）の内側を胴、外側の画素を一番近い付け根の足に割り振る。
足の絵には、付け根のまわり（root_r の半径）の胴の内側の画素も含める＝足を振っても付け根に隙間が出ない（胴が上に重なって隠す）。
足の絵は余白を詰めて書き、元の絵の中のどこにあったか（左上と大きさ・付け根の位置。元の絵の幅・高さに対する割合）を
JS の表（QUAD_LEG_ART の parts）の形で出す。その値を js/render-sprites.js に写す。
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "prototypes", "dragon-tide", "assets")

# 足の名前：fl＝左前・fr＝右前・bl＝左後ろ・br＝右後ろ（絵の上が前）
SPRITES = {
    # 衝撃兵（赤い甲羅の大型獣）。甲羅・頭・角・尾が胴、横へ張り出した前足と後ろ足を切る
    "shockman": {
        "body": [(64, 0), (139, 0), (140, 52), (147, 60), (149, 80), (149, 110), (151, 138), (157, 145), (155, 150), (152, 158), (148, 166), (145, 174), (145, 182), (135, 187), (125, 194), (122, 205), (121, 255), (125, 320), (78, 320), (82, 255), (81, 205), (78, 194), (68, 187), (58, 182), (58, 174), (55, 166), (51, 158), (48, 150), (46, 145), (52, 138), (54, 110), (54, 80), (56, 60), (63, 52)],
        "hips": {"fl": (58, 100), "fr": (145, 100), "bl": (80, 196), "br": (123, 196)},
        "root_r": 12,
    },
    # 殲滅砲兵（四つ足の砲台の機械）。砲塔・砲身・胴が胴、四隅の機械の足を切る
    "annihilator": {
        "body": [(62, 40), (100, 12), (140, 12), (220, 0), (262, 0), (262, 34), (240, 55), (215, 66),
                 (198, 72), (198, 135), (212, 142), (212, 190), (206, 196), (204, 216), (194, 224), (180, 232),
                 (172, 262), (90, 262), (82, 232), (70, 222), (58, 216), (56, 198), (50, 192), (50, 142), (60, 135), (60, 60)],
        "hips": {"fl": (61, 105), "fr": (198, 100), "bl": (72, 222), "br": (188, 222)},
        "root_r": 12,
    },
}


def cut(name, cfg, check_dir=None):
    src = Image.open(os.path.join(ROOT, f"mover_{name}.png")).convert("RGBA")
    W, H = src.size
    px = np.array(src)
    mask_img = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask_img).polygon(cfg["body"], fill=255)
    inside = np.array(mask_img) > 0
    opaque = px[:, :, 3] > 0
    ys, xs = np.mgrid[0:H, 0:W]
    keys = list(cfg["hips"].keys())
    d2 = np.stack([(xs - hx) ** 2 + (ys - hy) ** 2 for hx, hy in cfg["hips"].values()])
    nearest = np.argmin(d2, axis=0)

    body = px.copy()
    body[~inside] = 0
    Image.fromarray(body).save(os.path.join(ROOT, f"mover_{name}_body.png"), optimize=True)

    rows = []
    check = np.zeros((H, W, 3), np.uint8)
    colors = [(255, 80, 80), (80, 200, 255), (255, 220, 60), (120, 255, 120)]
    check[inside & opaque] = (90, 90, 90)
    for i, k in enumerate(keys):
        hx, hy = cfg["hips"][k]
        root = inside & (d2[i] <= cfg["root_r"] ** 2)
        sel = opaque & ((~inside & (nearest == i)) | root)
        leg = px.copy()
        leg[~sel] = 0
        check[opaque & ~inside & (nearest == i)] = colors[i]
        yy, xx = np.nonzero(sel)
        x0, x1, y0, y1 = xx.min(), xx.max() + 1, yy.min(), yy.max() + 1
        Image.fromarray(leg[y0:y1, x0:x1]).save(os.path.join(ROOT, f"mover_{name}_leg_{k}.png"), optimize=True)
        # 元の絵の中の左上・大きさ・付け根（元の絵の幅・高さに対する割合）
        rows.append(f'{k}: {{ x: {x0 / W:.4f}, y: {y0 / H:.4f}, w: {(x1 - x0) / W:.4f}, h: {(y1 - y0) / H:.4f}, '
                    f'hipX: {hx / W:.4f}, hipY: {hy / H:.4f} }}')
    print(f"{name} ({W}x{H}):")
    for r in rows:
        print("  " + r + ",")
    if check_dir:
        Image.fromarray(check).resize((W * 2, H * 2), Image.NEAREST).save(os.path.join(check_dir, f"{name}_cut.png"))


if __name__ == "__main__":
    args = sys.argv[1:]
    check_dir = None
    if "--check" in args:
        i = args.index("--check"); args.pop(i)
        check_dir = "."
    if "--out" in args:
        i = args.index("--out"); check_dir = args[i + 1]; del args[i:i + 2]
    for n in (args or SPRITES.keys()):
        cut(n, SPRITES[n], check_dir)
