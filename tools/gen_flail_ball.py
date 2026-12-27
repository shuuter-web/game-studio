#!/usr/bin/env python3
"""鉄鎖竜の鉄球の絵を作る（案帳 DT-817）。

    python3 tools/gen_flail_ball.py [出力フォルダ]     # 省くとゲームの assets/ に書く。続けて python3 tools/gen_dt_webp.py

竜の絵（肩当て・鱗・尾の先の金の棘鉄球）と同じ描き方にそろえるため、立体から1画素ずつ塗る：
面ごとに平らな数段の色、紺がかった黒の細い線、丸い円錐の小さな棘。
線の太さは「竜の絵の線がゲームの画面で見える太さ」に合わせる（竜の絵は高さ320画素を27論理pxで描くので、線は約0.3論理px）。

出力（どれも、鎖の向きごとの絵を並べた表。TURNS 通り。光はいつも左上から）
  dragon_flail_ball_<段階>.png  鉄鎖竜の鉄球（段階 0＝覚醒前・1＝覚醒1・2＝覚醒2）
  dragon_chain_ball.png         竜傑「鉄鎖」の小さい鉄球（覚醒前と同じ形。小さく描くぶん、線を太らせて竜の絵と同じ太さに見せる）
  dragon_flail_ball_glow.png    覚醒後の宝石の面だけの形（向き 0 の1枚）。竜の胴と同じきらめきを、帯と棘を避けて重ねるため
見た目だけ。当たりの半径 R は、玉の地肌（BODY）と棘の先（1.13）のあいだになる。
"""
import os
import sys
import numpy as np
from PIL import Image

BALL_R_LOGICAL = 25.4        # 竜12体のときの鉄球の半径（論理px）。線の太さを決める基準
CHAIN_BALL_R_LOGICAL = 15    # 竜傑「鉄鎖」の鉄球の半径（論理px。ゲームの CHAIN_BALL_R）
OUTLINE_LOGICAL, INNER_LOGICAL = 0.34, 0.27     # 外まわりの線・中の線（論理px）
BODY = 0.92                  # 玉の地肌の半径（当たりの半径 R に対する割合）
SPAN = 1.25                  # 絵の半分の幅（R に対する割合）
ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "prototypes", "dragon-tide", "assets")
TURNS, COLUMNS = 24, 6       # 向きの数と、表の列の数
TURN_CELL, CHAIN_CELL = 192, 112     # 1枚の一辺（画素）。鉄鎖竜の鉄球・竜傑の鉄球
SCALE_ROW, SCALE_WIDTH, SCALE_TIP = 0.125, 0.19, 0.95      # 小札の列の間隔・幅（ラジアン）と、先が次の列にかぶさる長さ（列の間隔比）
SUPER = 4                    # 縁をなめらかにするための倍率
LIGHT = np.array([-0.46, -0.62, 0.64])
LIGHT = LIGHT / np.linalg.norm(LIGHT)
INK = np.array([11, 11, 24.0])
STEEL = np.array([[16, 16, 30], [51, 57, 70], [73, 85, 99], [100, 112, 126], [133, 146, 159], [178, 192, 203], [228, 236, 243]], float)
GEM = np.array([[22, 24, 42], [58, 68, 88], [88, 102, 124], [126, 140, 160], [164, 178, 196], [206, 217, 229], [248, 251, 255]], float)
GOLD = np.array([[74, 32, 3], [126, 70, 8], [190, 122, 16], [226, 160, 22], [246, 192, 42], [250, 222, 112], [255, 250, 214]], float)


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def ramp(palette, value):
    p = np.clip(value, 0, 0.9999) * (len(palette) - 1)
    i = p.astype(int)
    f = (p - i)[..., None]
    return palette[i] * (1 - f) + palette[i + 1] * f


def steps(value, count, soft):
    """値を count 段に分ける。soft＝段を残さず元のなだらかさを残す割合（筆の塗りむら）"""
    return (np.floor(value * count) + 0.5) / count * (1 - soft) + value * soft


def rotate(v, turn_x, turn_y):
    x, y, z = v
    y, z = y * np.cos(turn_x) - z * np.sin(turn_x), y * np.sin(turn_x) + z * np.cos(turn_x)
    return np.array([x * np.cos(turn_y) + z * np.sin(turn_y), y, -x * np.sin(turn_y) + z * np.cos(turn_y)])


AXES = np.array([rotate(v, 0.5, 0.42) for v in np.eye(3)])


def spike_directions():
    out = []
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                kind = abs(x) + abs(y) + abs(z)
                if kind == 0:
                    continue
                d = unit(AXES[0] * x + AXES[1] * y + AXES[2] * z)
                if d[0] < 0.94:      # 鎖の付く側（+x）は空ける
                    out.append((d, {1: 0.225, 2: 0.165, 3: 0.2}[kind], {1: 0.098, 2: 0.074, 3: 0.09}[kind]))
    return out


def facet_seeds(count, seed):
    """面の中心。球の上にほぼ均等に置いて少し揺らす"""
    rng = np.random.default_rng(seed)
    i = np.arange(count) + 0.5
    z, a = 1 - 2 * i / count, i * np.pi * (1 + 5 ** 0.5)
    r = np.sqrt(1 - z * z)
    return unit(np.stack([np.cos(a) * r, np.sin(a) * r, z], 1) + rng.normal(0, 0.55 / np.sqrt(count), (count, 3))), rng


def edges(ident, width_px):
    """番号の変わり目を width_px の太さの線にする"""
    e = np.zeros(ident.shape, bool)
    d = ident[1:] != ident[:-1]
    e[1:] |= d
    d = ident[:, 1:] != ident[:, :-1]
    e[:, 1:] |= d
    return dilate(e, width_px)


def dilate(mask, width_px):
    r = max(0.5, width_px / 2)
    k = int(np.ceil(r))
    out = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx * dx + dy * dy <= r * r and (dx or dy):
                out |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return out


def render(tier, turn, cell, ball_r=BALL_R_LOGICAL, gem_only=False):
    coarse = min(1.5, BALL_R_LOGICAL / ball_r)     # 小さい玉は小札を大きめにして、線で黒くつぶれないようにする
    scale_row, scale_width = SCALE_ROW * coarse, SCALE_WIDTH * coarse
    outline_w, inner_w = OUTLINE_LOGICAL / ball_r, INNER_LOGICAL / ball_r      # 半径比
    n = cell * SUPER
    px = n / (2 * SPAN)      # R＝1 あたりの画素
    line = (np.arange(n) + 0.5) / px - SPAN
    X, Y = np.meshgrid(line, line)
    c, s = np.cos(turn), np.sin(turn)

    def to_screen(v):
        v = np.asarray(v, float)
        return np.stack([v[..., 0] * c - v[..., 1] * s, v[..., 0] * s + v[..., 1] * c, v[..., 2]], -1)

    depth = np.full((n, n), -9.0)
    ident = np.zeros((n, n), int)            # 線を引く部品の番号
    color = np.zeros((n, n, 3))
    r2 = X * X + Y * Y

    # ---- 玉の地肌：平らな面の集まり ----
    inside = r2 < BODY ** 2
    P = np.stack([X, Y, np.sqrt(np.clip(BODY ** 2 - r2, 0, None))], -1) / BODY
    if tier == 0:
        # 鋼の小札。竜の首と腹の鱗と同じく、先の丸く尖った板を互い違いに重ね、真ん中の稜線で明るい面と暗い面に分ける
        pole = to_screen(AXES[1])             # 列の中心（両端は帯と棘の下に隠れる）
        side = to_screen(AXES[2])
        front = np.cross(pole, side)
        lat = np.arccos(np.clip(P @ pole, -1, 1))
        lon = np.arctan2(P @ front, P @ side)
        row = np.floor(lat / scale_row).astype(int)

        def cell_of(r):
            """列 r の中で、何枚目か・板の真ん中からの横の位置（-0.5〜0.5）"""
            around = np.maximum(5, np.round(2 * np.pi * np.sin(np.clip((r + 0.5) * scale_row, 0.05, np.pi - 0.05)) / scale_width))
            u = lon / (2 * np.pi) * around + 0.5 * (r % 2)
            k = np.floor(u + 0.5)
            return k % around, u - k, around
        above = cell_of(row - 1)
        into = lat / scale_row - row          # この列の頭からの深さ
        covered = (row > 0) & (into < SCALE_TIP * (1 - np.abs(2 * above[1]) ** 1.5))   # 1つ上の列の板の先がかぶさる所
        own = cell_of(row)
        r = np.where(covered, row - 1, row)
        k, u, around = (np.where(covered, x, y) for x, y in zip(above, own))
        plate = ((r * 97 + k) + 1000).astype(int)
        chance = np.modf(np.abs(np.sin(plate * 12.9898) * 43758.5453))[0]      # 板ごとの明るさのばらつき
        mid_lat, mid_lon = (r + 0.8) * scale_row, (k - 0.5 * (r % 2)) / around * 2 * np.pi
        ring = np.cos(mid_lon)[..., None] * side + np.sin(mid_lon)[..., None] * front
        center = np.cos(mid_lat)[..., None] * pole + np.sin(mid_lat)[..., None] * ring
        across = np.cross(np.broadcast_to(pole, center.shape), ring)
        down = np.cos(mid_lat)[..., None] * ring - np.sin(mid_lat)[..., None] * pole
        normal = unit(center + 0.34 * np.sign(u)[..., None] * across - 0.16 * down + (chance[..., None] - 0.5) * 0.3 * across)
        base = P @ LIGHT
        facet = normal @ LIGHT
        v = 0.08 + 0.33 * base + 0.42 * facet + 0.10 * (chance - 0.5)
        v = steps(v, 9, 0.2)
        v = np.where((facet > 0.9) & (base > 0.45) & (chance > 0.3), 0.92, v)   # 光を受けた面の白い照り
        body = ramp(STEEL, np.clip(v, 0.09, 0.95))
        seam = edges(plate, inner_w * 0.95 * px)
        lip = edges(plate, inner_w * 3.4 * px) & (base > -0.1)      # 板のふちの細い照り
        body[lip] = body[lip] * 0.72 + STEEL[5] * 0.28 * np.clip(0.3 + 0.8 * base[lip], 0.1, 1)[:, None]
        body[seam] = INK * 0.85 + STEEL[1] * 0.15
    else:
        count = 110
        seeds, rng = facet_seeds(count, 12)
        tone, lean = rng.uniform(-1, 1, count), rng.normal(0, 0.12, (count, 3))
        seeds_s, normals = to_screen(seeds), to_screen(unit(seeds + lean))
        near, second = np.zeros((n, n), int), np.zeros((n, n), int)
        gap = np.zeros((n, n))
        a, b, order = [], [], []
        for part in np.array_split(P[inside], 40):      # 全画素×全部の面を一度に持つと数GBになるので分ける
            sim = part @ seeds_s.T
            top = np.argpartition(-sim, 1, axis=1)[:, :2]
            value = np.take_along_axis(sim, top, 1)
            order.append(top); a.append(value[:, 0]); b.append(value[:, 1])
        a, b, order = np.concatenate(a), np.concatenate(b), np.concatenate(order)
        near[inside], second[inside] = np.where(a >= b, order[:, 0], order[:, 1]), np.where(a >= b, order[:, 1], order[:, 0])
        apart = np.linalg.norm(seeds_s[near] - seeds_s[second], axis=-1) + 1e-6
        gap[inside] = np.abs(a - b)
        gap /= apart                              # 面の境までの距離（半径比）
        base = P @ LIGHT
        # 全身カットの宝石。1粒＝平らな台と、そのまわりの傾いた三角の面
        table = gap > 0.088
        outward = seeds_s[second] - seeds_s[near]
        cut = unit(normals[near] + np.where(table[..., None], 0, 0.62) * outward / apart[..., None])
        facet = cut @ LIGHT
        key = (near * 131 + np.where(table, 0, second + 1) * 17) % 97 / 48.0 - 1      # 面ごとの明るさのばらつき
        shine = np.clip(cut @ unit(LIGHT + np.array([0, 0, 1.0])), 0, 1) ** 40
        v = 0.04 + 0.28 * base + 0.40 * facet + 0.21 * key
        v = np.clip(v + 0.42 * shine, 0, 1)
        body = ramp(GEM, np.clip(v, 0.08, 1))
        hue = key * np.pi * 2                 # 光る面だけ、ほんのり虹色を帯びる（竜の胴のきらめきと同じ考え方）
        tint = np.stack([np.cos(hue), np.cos(hue - 2.1), np.cos(hue + 2.1)], -1)
        body = body + tint * (4 + 11 * shine[..., None])
        fine = edges(near * 1000 + np.where(table, 0, second + 1), inner_w * 0.55 * px)
        glow = np.clip(0.35 + 0.65 * base, 0.12, 1)[..., None]
        body[fine] = (body * 0.6 + GEM[6] * 0.4 * glow)[fine]
        body[gap < inner_w * 0.5] = (body * 0.35 + GEM[1] * 0.65)[gap < inner_w * 0.5]
    color[inside] = body[inside]
    depth[inside] = (P[..., 2] * BODY)[inside]
    ident[inside] = 1

    # ---- 鋼の帯（3本）と鋲 ----
    metal = GOLD if tier == 2 else STEEL
    band_half, rim_half = 0.074, 0.052
    for k, axis in enumerate(AXES):
        ax = to_screen(axis)
        t = P @ ax
        on = inside & (np.abs(t) < band_half)
        v = (0.34 if tier == 2 else 0.25) + 0.54 * base
        v = np.where(np.abs(t) > rim_half, v + 0.17 * np.sign(t) * np.sign(ax @ LIGHT) , v - 0.03)
        color[on] = ramp(metal, np.clip(steps(v, 7, 0.25), 0.1, 0.93))[on]
        ident[on] = 10 + k
        u = unit(np.cross(axis, [0.3, 0.5, 0.8]))
        w = np.cross(axis, u)
        studs = 28
        for i in range(studs):
            ang = (i + 0.5) / studs * 2 * np.pi
            d = u * np.cos(ang) + w * np.sin(ang)
            if max(abs(d @ AXES[(k + 1) % 3]), abs(d @ AXES[(k + 2) % 3])) > 0.985:
                continue
            q = to_screen(d)
            if q[2] < 0.12:
                continue
            dist = np.arccos(np.clip(P @ q, -1, 1))
            stud, ring = inside & (dist < 0.027), inside & (dist < 0.027 + inner_w)
            color[ring] = INK if tier < 2 else GOLD[0]
            color[stud] = ramp(metal, np.full(stud.sum(), np.clip(0.52 + 0.4 * (q @ LIGHT), 0.2, 0.97)))

    # ---- 棘：丸い円錐。光の側・影の側の2色と照り1本（肩当ての棘と同じ） ----
    def cone(d, length, half, palette, number):
        d = to_screen(d)
        u = unit(np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.95 else [1.0, 0, 0]))
        w = np.cross(d, u)
        base_c, tip = d * (BODY - 0.012), d * (BODY + length)
        sides = 28
        ring = [base_c + (u * np.cos(q) + w * np.sin(q)) * half for q in np.arange(sides) / sides * 2 * np.pi]
        for i in range(sides):
            tri(ring[i], ring[(i + 1) % sides], tip, d, palette, number)

    def tri(p, q, tip, d, palette, number):
        normal = np.cross(q - p, tip - p)
        mid = (p + q) / 2 - d * (d @ (p + q) / 2)
        if normal @ mid < 0:
            normal = -normal
        if normal[2] <= 0:
            return
        normal = unit(normal)
        lo = np.floor((np.minimum(np.minimum(p, q), tip)[:2] + SPAN) * px).astype(int) - 1
        hi = np.ceil((np.maximum(np.maximum(p, q), tip)[:2] + SPAN) * px).astype(int) + 2
        x0, y0, x1, y1 = max(lo[0], 0), max(lo[1], 0), min(hi[0], n), min(hi[1], n)
        gx, gy = X[y0:y1, x0:x1], Y[y0:y1, x0:x1]
        det = (q[1] - tip[1]) * (p[0] - tip[0]) + (tip[0] - q[0]) * (p[1] - tip[1])
        if abs(det) < 1e-9:
            return
        l0 = ((q[1] - tip[1]) * (gx - tip[0]) + (tip[0] - q[0]) * (gy - tip[1])) / det
        l1 = ((tip[1] - p[1]) * (gx - tip[0]) + (p[0] - tip[0]) * (gy - tip[1])) / det
        l2 = 1 - l0 - l1
        z = l0 * p[2] + l1 * q[2] + l2 * tip[2]
        win = (slice(y0, y1), slice(x0, x1))
        hit = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02) & (z > depth[win])
        light = normal @ LIGHT
        value = 0.93 if light > 0.88 else 0.68 if light > 0.5 else 0.42 if light > 0.1 else 0.2
        depth[win][hit] = z[hit]
        color[win][hit] = ramp(palette, np.array([value]))[0]
        ident[win][hit] = number

    for number, (d, length, half) in enumerate(spike_directions()):
        cone(d, length * (1.12 if tier == 2 else 1), half, metal, 100 + number)

    # ---- 線：外まわりは少し太く、中は細く ----
    solid = ident > 0
    ink = edges(ident, inner_w * px) & solid
    color[ink] = (INK if tier < 2 else INK * 0.45 + GOLD[0] * 0.55)
    outer = dilate(solid, 2 * outline_w * px) & ~solid
    color[outer] = INK
    alpha = (solid | outer).astype(float)

    # ---- 宝石の星の光（竜の胴の絵にある4本の細い光と同じ大きさ） ----
    if tier:
        for k in np.flatnonzero((seeds_s @ LIGHT > 0.35) & (tone > 0.45))[:4]:
            dx, dy, arm = np.abs(X - seeds_s[k][0] * BODY), np.abs(Y - seeds_s[k][1] * BODY), 0.07 + 0.045 * tone[k]
            beam = np.clip(1 - dx / arm, 0, 1) ** 2 * 0.011 > dy
            beam |= np.clip(1 - dy / arm, 0, 1) ** 2 * 0.011 > dx
            color[beam & solid] = 255

    if gem_only:          # 宝石の面だけを残す（帯・棘・線は抜く）
        alpha = ((ident == 1) & ~ink).astype(float)
        color[:] = 255
    small = lambda m: m.reshape(cell, SUPER, cell, SUPER, -1).mean((1, 3))
    al = small(alpha)
    rgb = small(np.clip(color, 0, 255) * alpha[..., None]) / np.maximum(al, 1e-6)
    return Image.fromarray(np.concatenate([rgb, al * 255], -1).round().astype(np.uint8), "RGBA")


def turn_sheet(path, tier, cell, ball_r):
    sheet = Image.new("RGBA", (cell * COLUMNS, cell * (TURNS // COLUMNS)))
    for i in range(TURNS):
        sheet.paste(render(tier, i / TURNS * 2 * np.pi, cell, ball_r), (i % COLUMNS * cell, i // COLUMNS * cell))
    sheet.save(path, optimize=True)
    print(os.path.basename(path), sheet.size)


def main(folder):
    os.makedirs(folder, exist_ok=True)
    for tier in range(3):
        turn_sheet(f"{folder}/dragon_flail_ball_{tier}.png", tier, TURN_CELL, BALL_R_LOGICAL)
    turn_sheet(f"{folder}/dragon_chain_ball.png", 0, CHAIN_CELL, CHAIN_BALL_R_LOGICAL)
    render(1, 0.0, TURN_CELL, gem_only=True).save(f"{folder}/dragon_flail_ball_glow.png", optimize=True)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ASSETS)
