"""Dragon Tide（DT-609）: いまの竜の絵を下絵に渡し、形を保ったまま材質だけ「原石」「全身カットの宝石」に描き直す。

  python3 tools/gen_gem_restyle.py <竜種> <rough|sparkle> <body|wing|body_air|turret> ["<材質の描写>"]
  python3 tools/gen_gem_restyle.py mole <rough|sparkle> <body|wing> --local   （画像生成を使わず手続きで描く。DT-657）
  python3 tools/gen_gem_restyle.py ball <sparkle|jewel> <body|wing> --local   （塊竜の面ごとに色が違う全身カット。DT-656）
  （body_air は蛙竜の跳んでいるときの胴。v3.235.0。turret は砲撃竜の砲塔。DT-663）

  例: python3 tools/gen_gem_restyle.py falcon sparkle body
      → prototypes/dragon-tide/assets/dragon_falcon_sparkle_body.png

輪郭はゲームの当たり・翼の付け根の位置に効くので、生成した絵は
「緑抜き → 下絵の外接矩形に合わせて伸縮 → 下絵のアルファで切る」で、下絵とまったく同じ輪郭にする
（だから DRAGON_PART_SPRITES の寸法は元の竜種の値のまま使える）。
v3.205.0 の影竜・緋竜・飛竜は手元で同じ手順で作った。v3.208.0 で隼竜・燕竜・蜂竜を作るときにスクリプトにした。
生成は tools/gen_sprite_cloud.py と同じ口（generativelanguage.googleapis.com。鍵はプロキシが差し込む）。
"""
import base64
import io
import json
import math
import os
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "prototypes", "dragon-tide", "assets"))
MODEL = os.environ.get("SPRITE_MODEL", "gemini-3.1-flash-image")
GREEN = (0, 255, 0)
TRIES = int(os.environ.get("GEM_TRIES", "4"))                   # 覆いが足りないときに描き直させる回数
COVER_OK = 0.97               # 生成の絵が下絵の「ある」所をこれだけ覆えば使う
PAD_RATIO = 0.18              # 下絵のまわりに足す緑の余白（生成が端まで描いて切れないように）

# 竜種ごとの宝石（2つの段階で同じ石。原石＝磨く前、sparkle＝全身カット）
GEMS = {
    "falcon": "clear rock crystal quartz with a faint icy blue tint (colorless transparent gemstone)",
    "swallow": "paraiba tourmaline, vivid neon teal blue-green gemstone",
    "hornet": "golden yellow citrine gemstone, with the dark stripes made of polished black onyx",
    # v3.235.0（DT-609「続けて他の竜も」）: 鮫竜・蛙竜・亀竜・雷雲竜
    "shark": "deep cornflower-blue sapphire gemstone (ocean blue, saturated)",
    "frog": "vivid lime-green peridot gemstone (bright yellowish green)",
    "tortoise": "translucent VIVID saturated imperial-green jadeite jade gemstone (bright leaf green like a tortoise, recolour everything green, NOT grey, NOT stone grey)",
    "thunder": "bright lemon-gold heliodor (golden yellow beryl) gemstone, electric and luminous",
    # v3.258.0（DT-652〜655）: UFO・彗星竜・爆竜・屍竜
    "ufo": "rainbow moonstone gemstone: luminous milky silvery-white with a strong electric cyan-blue glow (adularescence), bright and cool, NOT dull grey",
    "comet": "golden sunstone gemstone: BRIGHT luminous pale cream-gold and light honey-yellow (like the input colours, NOT brown, NOT tan, NOT pink), full of tiny glittering gold spangles like stardust",
    "bomber": "imperial topaz gemstone: vivid saturated sherry-orange to reddish orange, warm and fiery",
    "bone": "white precious opal for every bone (milky white with soft pastel rainbow play-of-colour flecks), and violet-blue tanzanite for the purple parts",
    # DT-661・662（11/28）: 鉄鎖竜・鯨竜（本デザインをゲームに入れて宝石に）。塊竜（ball）は使わない（DT-656 で宝石を埋め込む形にした。tools/gen_gem_ornaments.py の ball_gem_set）
    "ball": "mandarin spessartite garnet gemstone: vivid juicy tangerine orange, bright and fiery (NOT brown)",
    "flail": "steel-grey spinel gemstone: cool silvery gunmetal grey with bright mirror-like silver reflections, like polished steel turned into a gem",
    "whale": "London blue topaz gemstone: deep slate ocean blue, with the pale belly in milky white moonstone",
    # DT-663（11/29）: 砲撃竜（真鍮の鎧の砲兵）。インペリアル・トパーズ（爆竜）・シトリン（蜂竜）・ヘリオドール（雷雲竜）・サンストーン（彗星竜）と重ならない、
    # 青銅・真鍮の色に近い茶水晶（ウイスキー色のスモーキー・クォーツ）。砲塔（turret）は砲身を黒いスピネル・砲口の帯を赤いガーネットのまま（EXTRA）
    "cannon": ("warm whisky-coloured smoky quartz gemstone: translucent golden-brown to cognac bronze with glowing amber-gold "
               "highlights, like polished bronze and brass turned into a gem (NOT grey, NOT dull, NOT dark chocolate, NOT orange)"),
    # DT-664（11/28 Shooter「全身を宝石化するのではなく、水晶の部分が増えて光る方向で。メカっぽさは残す」）: 光線竜は石の種類ではなく水晶の量
    "ray": "glowing clear cyan quartz crystal",
    # DT-657（11/29）: 土竜は土の色をした、でも鮮やかな石。コニャック色のマデイラ・シトリン（爪は白い水晶・鼻は桃色のローズクォーツ・背の土くれは煙水晶）
    "mole": ("cognac Madeira citrine gemstone: rich warm glowing golden-amber to cognac brown like dark honey held to the light "
             "(warm, luminous and saturated, NOT dull mud brown, NOT grey); the big claws are clear white quartz, the little round nose "
             "is pink rose quartz, the clods and pebbles on the back are dark smoky quartz"),
    # DT-658（12/2）: 念竜（磁竜から改名。念力の竜・淡いピンク）。ピンク・サファイア（明るい桜色〜ローズ。ほかの竜種の石と重ならない）。
    # 角・爪・翼の骨のクリーム色の所は白い真珠のような淡い桃色のモルガナイトにして、ピンク一色に潰さない
    "magnet": ("brilliant pink sapphire gemstone: vivid luminous candy pink to rose pink, bright and clear (NOT purple, NOT red, "
               "NOT dull); the pale cream parts (horns, claws, wing bones, snout) are pale peach-pink morganite"),
}

# 専用の絵が無く、別の竜種の絵を借りている竜種（index.html の DRAGON_PARTS_ALIAS と同じ）。宝石の絵はその輪郭のまま作る
# v3.244.0（DT-609 11/27）: 鮫竜・亀竜・雷雲竜は専用の絵（tools/gen_dragon_design.py）ができたので、借りる絵は無くなった
SOURCE = {}

# v3.235.0: 緑の宝石（ペリドット・翡翠）は緑の背景だと石まで抜け（覆いが2〜3割）、緑かぶり消しで色もくすむので、マゼンタの背景で抜く
MAGENTA = (255, 0, 255)
# v3.247.0（DT-650 11/27 Shooter「蛙竜の1進化は、一部しか宝石じゃないので、他の竜と同様全身宝石に」）: 竜種ごとに足す注意。
# 蛙竜は背の模様の所だけが大きな1つの石になり、脚・頭はくすんだ緑の肌のまま残った（光る面も背中だけになった）
EXTRA = {
    "frog": (" The WHOLE creature must be gemstone: the head, the eyes, all four legs, the feet and the toes are ALL cut into many "
             "SMALL facets of the same brilliant {gem}, evenly all over the body like a cut gem figurine. NO plain skin areas, NO "
             "single big round gem in the middle of the back, ignore the spots and the belly pattern of the input. Keep it BRIGHT, light and luminous like the brightest parts of the input (glowing light lime green), not dark."),
    # v3.253.0（DT-650 11/28）で翼の雷雲の膜を黒いオニキスにしたが、12/1（DT-650 11/30 Shooter「雷雲竜の翼が黒いのはやはりイマイチ。
    # 体と同じ黄色系に」「進化前進化後全てです」）で翼も黄色に戻した。翼の膜も {gem} にし、稲妻の骨が膜に溶けないよう膜は少し深い琥珀寄りの金に。
    # （生成が使えないときは tools/thunder_wing_yellow.py で黒い所を黄金に塗り替える。v3.252.0 の黄金の全身カットの翼は git の 0e51bce にある）
    "thunder": (" IMPORTANT: the WHOLE creature is {gem}, including the whole wing membrane between the lightning bones and the cloud "
                "parts: cut them as deep golden-amber {gem} facets, a little deeper and warmer than the bright lemon-gold lightning-bolt "
                "bones, horns and claws so the bones stay readable. Do NOT make any part black, dark grey, charcoal or onyx."),
    # v3.255.0（DT-650 11/28 Shooter「鮫竜の進化の胴体が、小さなサメが大きな宝石の上に乗ってるみたいになってる」）:
    # 全身カットで、輪郭いっぱいの宝石の塊の上に、ひと回り小さい鮫の線画（目・えら・背びれ）が乗った絵になった。鮫の形そのものを石で切らせる
    "shark": (" The shark's OWN body is the gem: the facets follow the shark's anatomy (snout, eyes, gill slits, dorsal fin, pectoral "
              "fins, belly, legs) at FULL SIZE, filling the input silhouette edge to edge. Do NOT draw a smaller shark, a shark outline "
              "or shark line-art on top of / inside a big gem block, and no second inner outline. The outer ink outline IS the shark's outline."),
    # v3.258.0（DT-652〜655）: 鮫竜の「大きな宝石の上に小さな鮫」と同じ崩れを先に防ぐ（竜の形そのものを石で切らせる）
    "comet": (" The dragon's OWN body is the gem: the facets follow its anatomy (head, neck, legs, toes, the glowing core on the back, "
              "tail) at FULL SIZE, filling the input silhouette edge to edge. Do NOT draw a smaller dragon or dragon line-art on top of / "
              "inside a big gem block, no second inner outline. Keep everything the input has (such as a glowing core) and add nothing new."),
    "bomber": (" The dragon's OWN armoured body is the gem: keep the armour plate divisions and the rivets as the facet layout, at FULL "
               "SIZE, filling the input silhouette edge to edge. Do NOT draw a smaller dragon on top of / inside a big gem block, no second inner outline."),
    "bone": (" Keep it a SKELETON: every bone (skull, spine, ribs, leg bones, tail vertebrae, wing bones) is cut from {gem}, with the "
             "gaps between the bones kept empty exactly like the input. The purple flame in the chest and the purple eye glow stay "
             "glowing violet. On a wing, the torn membrane between the bones is the violet tanzanite, the bones are the white opal. "
             "Do NOT fill the skeleton into a solid body, do NOT draw a smaller skeleton on top of a gem block. Do not add eyes, skulls or anything new."),
    "ufo": (" It is a round flying-saucer disc seen from straight above: the WHOLE disc is the gem (the outer rim ring, the concentric "
            "panels and the central glass dome), filling the input circle edge to edge. Keep the small glowing cyan lights around the "
            "rim as little round cyan gems. No dragon, no other object, the same perfect circle."),
    # DT-656（11/28「ほかの竜種より小さく見えるので、カット面を大きく」）: 塊竜は帯の鎧を大きな面で切る
    "ball": (" The dragon's OWN body is the gem at FULL SIZE, filling the input silhouette edge to edge, no smaller dragon on top of a gem block. "
             "Use only a FEW BIG BOLD facets (each armour band is cut into 2-4 large flat facets), much larger facets than a usual cut gem, "
             "so the facets stay readable when the sprite is tiny. Keep the curled round shape and the curled tail."),
    # DT-661（11/28 Shooter「進化する時に鎖が消えないように注意して下さい」）
    "flail": (" The dragon's OWN armoured body is the gem at FULL SIZE, filling the input silhouette edge to edge (keep the armour plate "
              "divisions, the spiked pauldrons and the helmeted head). VERY IMPORTANT: the thick diagonal CHAIN across the back must stay "
              "clearly visible as a chain of big separate links, cut from dark polished black hematite with bright silver edges, contrasting "
              "with the grey spinel body. Do NOT dissolve or remove the chain."),
    # DT-663: 砲撃竜の胴は台座の輪・鎧の区切りを面の区切りに。砲塔は砲身を黒く残す（11/29 Shooter「砲身の色が体と同化しすぎ」で黒くした）
    "cannon": (" The dragon's OWN armoured body is the gem at FULL SIZE, filling the input silhouette edge to edge: keep the armour plate "
               "divisions, the rivets and the round turret-mount ring on the back as the facet layout. Do NOT draw a smaller dragon on top "
               "of a gem block, no second inner outline, and do NOT add a cannon or turret on the mount ring."),
    "cannon_turret": (" Keep the THREE colours of the input: the round turret dome is {gem}, the short thick cannon BARREL stays very DARK "
                      "(polished jet-black spinel with steel-blue glints and thin white facet edges, clearly darker than the dome), "
                      "and the band at the muzzle end stays BRIGHT RED (cut red garnet). Do NOT turn the barrel brown or gold."),
    "whale": (" The whale dragon's OWN body is the gem at FULL SIZE, filling the input silhouette edge to edge: the facets follow its "
              "anatomy (wide head, blowhole, spine knobs, pale belly edges, flipper legs). Do NOT draw a smaller whale on top of a gem block, no second inner outline."),
    # DT-657: 鮫竜の「大きな宝石の上に小さな鮫」と同じ崩れを先に防ぐ。大きな前足・爪・丸い鼻はモグラの特徴なので残す
    # 翼にも同じ注意が付くので、部位を問わない言い方にする（翼は膜・骨・縁の岩と土・手首の爪）
    "mole": (" The input's OWN shape is the gem at FULL SIZE, filling the input silhouette edge to edge, and the facets follow its "
             "anatomy (on the body: pointed snout with the small round pink nose, the two huge shovel-like front paws with long claws, "
             "the stubby back legs, the row of stones along the spine; on a wing: the bones, the membrane, the rocks crusted on the "
             "edge, the wrist claw). Do NOT draw a smaller creature on top of a gem block, no second inner outline. "
             "Do not add a star-shaped nose or tentacles."),
    # DT-657 手直し（12/2）: 石の描写に「鼻は桃色」とあるため、翼の付け根の丸い関節を桃色の鼻に描いたので、翼では言い切る
    "mole_wing": (" This is ONLY a wing: it has NO nose and NO pink parts. The rounded knob at the wing root (right end) is a bone joint "
                  "made of the same amber citrine gem, NOT pink, NOT rose quartz. The rocks crusted on the top edge are dark smoky quartz."),
}
# v3.258.0: 原石にも効かせる注意（骨のすき間を埋めない・円盤のまま）
EXTRA_ROUGH = {
    "bone": " Keep it a SKELETON with the gaps between the bones empty exactly like the input; bones are rough white opal ore, the purple parts rough violet tanzanite.",
    "ufo": " It is a round flying-saucer disc seen from straight above: keep the perfect circle, the rim ring, the concentric panels, the central dome and the little rim lights.",
    "flail": " Keep the thick diagonal CHAIN across the back clearly visible as big separate links of rough dark hematite ore.",
    "ball": " Keep the big armour bands and the curled tail; the ore chunks are big and simple.",
    "cannon": " Keep the armour plate divisions and the round turret-mount ring on the back; do NOT add a cannon or turret on it.",
    "cannon_turret": (" The dome is rough {gem} ore, the short thick cannon BARREL stays very DARK (rough black hematite / black spinel ore, "
                      "clearly darker than the dome) and the band at the muzzle end stays BRIGHT RED (rough red garnet)."),
    "mole": (" Keep the mole's features: the pointed snout with the small round pink nose (rough pink rose quartz), the two huge "
             "shovel front paws with long claws (rough white quartz), the stones along the spine. Warm glowing amber colour, NOT mud brown. "
             "Do not add a star-shaped nose or tentacles."),
    # DT-657 手直し（12/2）: 同じくに「鼻は桃色」とあるため、翼の付け根の丸い関節を桃色の鼻に描いたので、翼では言い切る
    "mole_wing": (" This is ONLY a wing: it has NO nose and NO pink parts. The rounded knob at the wing root (right end) is a bone joint "
                  "made of the same rough amber citrine ore, NOT pink, NOT rose quartz. The rocks crusted on the top edge are dark smoky quartz."),
}
MAGENTA_BG = {"frog", "tortoise"}

STAGE_PROMPTS = {
    "rough": ("Redraw this exact creature as if it were carved from a ROUGH, UNCUT {gem} ORE: raw crystal chunks and natural crystal "
              "clusters, matte, no polished facets, no sparkle stars. Keep the species colour strong and saturated (not faded, not brown, "
              "not grey rock). Do not add a rock base, slab or crystals around the creature: only the creature itself."),
    "sparkle": ("Redraw this exact creature as if its WHOLE BODY were a brilliant FACET-CUT {gem}: the surface is divided into many "
                "triangular and kite-shaped polished facets with thin white edge highlights, deep saturated colour inside, bright "
                "reflections and a few small white sparkle stars."),
}

# DT-664（11/28 Shooter「光線竜の進化は全身を宝石化するのではなく、水晶の部分が増えて光る方向で。メカっぽさは残すように」）:
# 光線竜は石の種類で描き直さず、紺の装甲（機械）はそのままで水晶の所だけを増やす。進化前はいまの本デザイン（ray）のまま
SPECIES_STAGE_PROMPTS = {
    ("ray", "sparkle"): ("Keep this exact mecha laser dragon and its dark teal-navy METAL armour plates exactly as they are (matte metal "
                         "with panel lines, NOT gemstone: keep the mechanical robot look). Only ADD MORE CRYSTAL: many clear glowing "
                         "cyan quartz crystals now grow out of the armour: clusters of pointed crystals along the spine, on both shoulders, "
                         "on the hips and at the back of the head, the snout lens bigger and brighter, and the glowing cyan circuit lines "
                         "thicker and brighter. The crystals are faceted clear bright cyan with white edge highlights. About one third "
                         "of the body is crystal, the rest stays dark navy mecha armour."),
}
SPECIES_STAGE_PROMPTS_WING = {
    ("ray", "sparkle"): ("Keep this exact angular mecha wing and its dark teal-navy METAL membrane exactly as it is (matte metal, NOT "
                         "gemstone, keep the mechanical look). Only ADD MORE CRYSTAL: a row of bigger pointed clear glowing cyan quartz "
                         "crystals along the leading edge, small crystal clusters at the bone joints, and the glowing cyan light "
                         "lines along the bones thicker and brighter. Crystals are faceted bright cyan with white edge highlights."),
}

COMMON = ("Keep EXACTLY the same silhouette, pose, outline, proportions, size and position as the input image: same head, horns, "
          "limbs, tail, wing bones and membrane edges, nothing added or removed. Top-down view, flat cel-shaded game sprite with a "
          "thick dark ink outline. Solid flat pure {bg_name} background ({bg_hex}), no shadow, no text.")


# v3.235.0: 翼だけの下絵に頭・胴・尻尾を描き足して竜を丸ごと描くことがあった（覆いが7割に落ちる）ので、部位を言い切る
PART_HINTS = {
    "wing": "The input is ONLY ONE SINGLE DETACHED WING seen from above (no head, no body, no tail, no legs): draw ONLY that one wing. ",
    "body": "The input is the body WITHOUT wings: do not add wings. ",
    "body_air": "The input is the body WITHOUT wings, legs stretched out in a jump: do not add wings. ",
    # DT-663: 砲撃竜の砲塔（胴とは別の絵。丸い砲塔と前へ短く太い砲身を上から見た形）
    "turret": ("The input is ONLY a detached round tank TURRET seen from straight above (a round domed turret with a hatch and a short "
               "thick cannon barrel pointing up): draw ONLY that turret, no dragon, no body, no wings. "),
}


def generate(prompt, image):
    buf = io.BytesIO()
    image.save(buf, "PNG")
    body = json.dumps({
        "contents": [{"parts": [
            {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(buf.getvalue()).decode()}},
            {"text": prompt},
        ]}],
        "generationConfig": {"responseModalities": ["IMAGE"]},
    }).encode()
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        data=body, headers={"Content-Type": "application/json", "x-goog-api-key": "dummy"})
    with urllib.request.urlopen(req, timeout=240) as res:
        data = json.load(res)
    for part in data["candidates"][0]["content"]["parts"]:
        if "inlineData" in part:
            return Image.open(io.BytesIO(base64.b64decode(part["inlineData"]["data"]))).convert("RGBA")
    raise SystemExit("画像が返ってこなかった: " + json.dumps(data)[:400])


def key_green(img):
    """gen_sprite_cloud.py と同じ緑抜き（縁の緑かぶりも消す）"""
    a = np.array(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    excess = g - np.maximum(r, b)
    alpha = np.clip(1 - (excess - 30) / 70, 0, 1)
    a[..., 1] = np.where(excess > 0, np.maximum(r, b) + excess * 0.15, g)
    a[..., 3] = alpha * 255
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def key_magenta(img):
    """key_green の色を入れ替えたもの（マゼンタ＝赤と青が緑より強い所を抜き、縁のマゼンタかぶりも消す）"""
    a = np.array(img).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    excess = np.minimum(r, b) - g
    alpha = np.clip(1 - (excess - 30) / 70, 0, 1)
    over = excess > 0
    a[..., 0] = np.where(over, r - excess * 0.85, r)
    a[..., 2] = np.where(over, b - excess * 0.85, b)
    a[..., 3] = alpha * 255
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def bbox(alpha, thresh=40):
    return Image.fromarray((alpha > thresh).astype(np.uint8) * 255).getbbox()


# ---------------------------------------------------------------- 画像生成を使わない描き直し（DT-657・11/29）
# 11/29 に画像生成が 402（前払いのクレジット切れ）で使えなかったので、土竜は同じ決まり（輪郭・ポーズ・大きさを変えない＝下絵のアルファのまま、
# 材質だけ描き直す）で手続きで描いた: python3 tools/gen_gem_restyle.py mole <rough|sparkle> <body|wing> --local
# クレジットが戻ったら --local を外して生成で作り直してよい（DRAGON_PART_SPRITES の寸法は同じ）。乱数は決まった種の numpy の乱数だけ（毎回同じ絵）:
#   1. 下絵の色から部位を分ける（墨の線・体・爪（象牙）・桃色の所（鼻・手のひら）・墨の線で囲まれた小さな島＝背の石・土くれ・翼の縁の岩）。
#   2. 部位ごとの石の色（PALETTES）へ、下絵の明るさ（ぼかした明るさ＝大きな陰影）で塗り替える。
#   3. sparkle＝ずらした格子を三角に切った面ごとに明るさと傾きを変え、面の境に白い縁の光、白い星を少し。
#      rough＝ずらした点の Voronoi の塊ごとに丸く盛り上がった鈍い塊、塊の境に暗い割れ目。
#   4. 下絵の墨の線（輪郭・背の石・爪の区切り）を上に戻して、竜の形が読めるようにする。
# 石の色（暗い→明るいの4色の階調）。竜種ごとに部位→石
PALETTES = {
    # コニャック色のマデイラ・シトリン（土の色だが光を通す鮮やかな琥珀の茶）
    "citrine": ((58, 20, 4), (148, 62, 12), (222, 132, 40), (255, 216, 140)),
    "rose": ((140, 40, 80), (214, 92, 132), (246, 160, 188), (255, 230, 240)),     # ローズクォーツ（鼻・手のひら）
    "quartz": ((120, 116, 138), (196, 196, 214), (238, 240, 250), (255, 255, 255)),  # 白い水晶（爪）
    "smoky": ((34, 22, 18), (86, 62, 50), (150, 120, 100), (220, 200, 182)),       # 煙水晶（背の土くれ・翼の縁の岩）
    # DT-659: 双子竜。体はカナリー・ダイヤモンド（淡く明るいレモン色。妖精のような軽さで、ほかの金の竜種の濃い金・琥珀と分ける）、
    # 三日月の角・爪はムーンストーン（月の角なので月の石。青白い照り）
    "canary": ((150, 112, 10), (232, 196, 40), (255, 236, 120), (255, 254, 226)),
    "moonstone": ((112, 124, 168), (200, 212, 240), (238, 244, 255), (255, 255, 255)),
}
LOCAL_SPECIES = {
    "mole": dict(body="citrine", claw="quartz", pink="rose", clod="smoky", seed=657),
    "twin": dict(body="canary", claw="moonstone", pink="canary", clod="canary", seed=659, claw_open=5, lines=0.85, line_rgb=(92, 64, 6)),   # DT-659: 角（象牙）・爪はムーンストーン
}
FACET = {"body": 30, "wing": 30}    # sparkle の面の大きさ（下絵の画素）
CHUNK = {"body": 15, "wing": 16}    # rough の塊の大きさ
STONE_AREA = (12, 700)              # 背の石・土くれとみなす島の画素数（小さすぎる島は毛の筆致のすき間）
STONE_EDGE_LUM = 75                 # 島の境とみなす暗さ（墨の線より少し明るい所まで。背の石の輪郭が途切れないように）
STONE_LUM_MAX = 170                 # 島の平均の明るさがこれ未満なら石（茶）。爪・角（象牙）は明るい
LIGHT = (-0.55, -0.83)              # 光の来る向き（左上）
LINE_DIFF = (8, 50)                 # spec の lines: まわりよりこれだけ暗い所から線とみなし、さらにこれだけ暗いと線の色そのもの


def classify(rgb):
    """部位：0 体・1 爪（象牙の白）・2 桃色（鼻・手のひら）・3 土くれ（暗い茶）・4 墨の線"""
    r, g, b = (rgb[..., i].astype(np.float32) for i in range(3))
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1)
    cls = np.zeros(r.shape, np.uint8)
    cls[(lum > 185) & (sat < 0.3)] = 1
    cls[(r > 150) & (r - g > 28) & (b > g * 0.82) & (sat > 0.18)] = 2   # 桃：赤が強く、青が緑に近い（茶は青が緑よりずっと低い）
    cls[(lum < 95) & (lum >= 45)] = 3
    cls[lum < 45] = 4
    return cls, lum


def small_islands(mask, area, keep=None):
    """mask の中の4近傍のつながり（島）のうち、画素数が area の範囲で keep(ys, xs) が真のものだけ True"""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    out = np.zeros_like(mask)
    m = mask.tolist()
    for y0 in range(h):
        for x0 in range(w):
            if not m[y0][x0] or seen[y0, x0]:
                continue
            stack, comp = [(y0, x0)], []
            seen[y0, x0] = True
            while stack:
                y, x = stack.pop()
                comp.append((y, x))
                for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= yy < h and 0 <= xx < w and m[yy][xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        stack.append((yy, xx))
            if area[0] <= len(comp) <= area[1]:
                ys, xs = zip(*comp)
                if keep is None or keep(list(ys), list(xs)):
                    out[list(ys), list(xs)] = True
    return out


def smooth_label(cls, label, size):
    m = Image.fromarray(((cls == label) * 255).astype(np.uint8)).filter(ImageFilter.ModeFilter(size))
    return np.array(m) > 127


def ramp(pal, t):
    """t（0〜1）を4色の階調に"""
    stops = np.array(pal, np.float32)
    t = np.clip(t, 0, 1) * 3
    i = np.clip(np.floor(t).astype(int), 0, 2)
    f = (t - i)[..., None]
    return stops[i] * (1 - f) + stops[i + 1] * f


def facet_map(w, h, step, rng, tri=True):
    """面の番号の絵。tri=True はずらした格子を三角に切る（カット）、False はずらした点の Voronoi（塊）"""
    if tri:
        nx, ny = w // step + 3, h // step + 3
        pts = np.zeros((ny, nx, 2))
        for j in range(ny):
            for i in range(nx):
                pts[j, i] = ((i - 1 + (0.5 if j % 2 else 0)) * step + rng.uniform(-0.3, 0.3) * step,
                             (j - 1) * step + rng.uniform(-0.3, 0.3) * step)
        img = Image.new("I", (w, h), 0)
        d = ImageDraw.Draw(img)
        k = 1
        for j in range(ny - 1):
            for i in range(nx - 1):
                a, b, c, e = pts[j, i], pts[j, i + 1], pts[j + 1, i], pts[j + 1, i + 1]
                for poly in (((a, b, e), (a, e, c)) if (i + j) % 2 else ((a, b, c), (b, e, c))):
                    d.polygon([tuple(p) for p in poly], fill=k)
                    k += 1
        return np.array(img), k
    n = int(w * h / (step * step)) + 8
    seeds = np.stack([rng.uniform(0, w, n), rng.uniform(0, h, n)], 1)
    ys, xs = np.mgrid[0:h, 0:w]
    best = np.full((h, w), np.inf)
    lab = np.zeros((h, w), np.int32)
    for k, (sx, sy) in enumerate(seeds):
        dd = (xs - sx) ** 2 + (ys - sy) ** 2
        upd = dd < best
        best[upd] = dd[upd]
        lab[upd] = k + 1
    return lab, n + 1


def edges_of(lab):
    e = np.zeros(lab.shape, bool)
    e[:, 1:] |= lab[:, 1:] != lab[:, :-1]
    e[1:, :] |= lab[1:, :] != lab[:-1, :]
    return e


def star(arr, x, y, r):
    """白い4本の光の星（縁を足して加える）"""
    h, w = arr.shape[:2]
    for yy in range(max(0, int(y - r)), min(h, int(y + r) + 1)):
        for xx in range(max(0, int(x - r)), min(w, int(x + r) + 1)):
            dx, dy = abs(xx - x), abs(yy - y)
            v = max(0.0, 1 - (dx * dy) ** 0.5 / 2.2 - max(dx, dy) / r) + max(0.0, 1 - math.hypot(dx, dy) / 2.6)
            if v > 0:
                arr[yy, xx, :3] = arr[yy, xx, :3] + (255 - arr[yy, xx, :3]) * min(1.0, v)


def local_main(species, stage, part):
    spec = LOCAL_SPECIES[species]
    rng = np.random.default_rng(spec["seed"] + (0 if stage == "rough" else 1) * 10 + (0 if part == "body" else 1))
    src = Image.open(os.path.join(ASSETS, f"dragon_{species}_{part}.png")).convert("RGBA")
    a = np.array(src)
    alpha = a[..., 3]
    h, w = alpha.shape
    cls, lum = classify(a[..., :3])
    claw = smooth_label(cls, 1, 3)
    if spec.get("claw_open") and part == "body":   # DT-659: 輪郭の内側の細い明るい縁（象牙の照り）を角・爪と取り違えないよう、細い所を開いて落とす
        k = spec["claw_open"]
        cm = Image.fromarray((claw * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
        claw = np.array(cm) > 127
    pink = smooth_label(cls, 2, 3)
    ink = (cls == 4)
    # 背の石・土くれ・翼の縁の岩：墨の線で囲まれた小さな島（暗い茶の色では陰の体と分けられないので、形で拾う）
    # 爪（象牙）・手首の角は明るいので、島の平均の明るさで外す
    clod = small_islands((lum >= STONE_EDGE_LUM) & (alpha > 200), STONE_AREA, keep=lambda ys, xs: lum[ys, xs].mean() < STONE_LUM_MAX) & ~claw & ~pink
    # 大きな陰影：明るさをぼかす（毛の筆致を消して面で塗る）
    shade = np.array(Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))).astype(np.float32) / 255
    lab, n = facet_map(w, h, (FACET if stage == "sparkle" else CHUNK)[part], rng, tri=(stage == "sparkle"))
    tilt = rng.uniform(-1, 1, n)                 # 面ごとの明るさのずれ
    ang = rng.uniform(0, math.tau, n)            # 面ごとの照りの向き
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    step = (FACET if stage == "sparkle" else CHUNK)[part]
    cnt = np.maximum(1, np.bincount(lab.ravel(), None, n))
    mx = np.bincount(lab.ravel(), xs.ravel(), n) / cnt     # 面・塊の真ん中
    my = np.bincount(lab.ravel(), ys.ravel(), n) / cnt
    # 面の中の傾き（面の真ん中からのずれ。面ごとに向きが違う）
    grad = 0.5 + ((xs - mx[lab]) * np.cos(ang[lab]) + (ys - my[lab]) * np.sin(ang[lab])) / step
    out = np.zeros((h, w, 3), np.float32)
    for mask, key in ((np.ones_like(claw), "body"), (clod, "clod"), (pink, "pink"), (claw, "claw")):
        pal = PALETTES[spec[key]]
        if stage == "sparkle":
            t = 0.26 + shade * 0.5 + tilt[lab] * 0.24 + (grad - 0.5) * 0.3
        else:
            # 原石：塊ごとに丸く盛り上がった鈍い塊（光の側が明るい）。明るさの元は塊の平均の陰影
            mean_shade = np.bincount(lab.ravel(), shade.ravel(), n) / cnt
            dome = ((xs - mx[lab]) * LIGHT[0] + (ys - my[lab]) * LIGHT[1]) / step
            t = 0.2 + mean_shade[lab] * 0.6 + tilt[lab] * 0.1 + dome * 0.22
        out[mask] = ramp(pal, t)[mask]
    e = edges_of(lab)
    eg = np.array(Image.fromarray((e * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))).astype(np.float32) / 255
    inside = alpha > 200
    if stage == "sparkle":
        # 面の境に白い縁の光（明るい面ほど強く）
        k = (eg * (0.55 + 0.3 * (tilt[lab] > 0)))[..., None] * inside[..., None]
        out = out + (255 - out) * k
        # 明るい面の一部に白い星（決まった種の乱数で場所を選ぶ）
        cand = np.argwhere(inside & (tilt[lab] > 0.7) & ~ink)
        if len(cand):
            for y, x in cand[rng.choice(len(cand), size=min(7, len(cand)), replace=False)]:
                star(out, float(x), float(y), 7.0)
    else:
        # 原石：塊の境に暗い割れ目、塊の上側に鈍い照り
        out = out * (1 - eg[..., None] * 0.55)
        hi = (np.roll(lab, 2, axis=0) != lab) & ~e
        out[hi & inside] = out[hi & inside] + (255 - out[hi & inside]) * 0.18
    # 墨の線を戻す（輪郭・背の石・爪の区切り）
    inkf = np.array(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.4))).astype(np.float32) / 255
    out = out * (1 - inkf[..., None]) + np.array((24, 12, 4), np.float32) * inkf[..., None]
    if spec.get("lines"):
        # DT-659: 下絵の細い線（顔・目・耳のひれ・背骨の板・脚の区切り）を戻す。墨の線（ink）より明るい茶の線が多い絵なので、
        # まわりより暗い所（ぼかした明るさとの差）を線の濃さとして重ねる。竜の顔立ちが宝石の面に埋もれないように
        blur = np.array(Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32)
        line = np.clip((blur - lum - LINE_DIFF[0]) / LINE_DIFF[1], 0, 1) * spec["lines"] * (1.0 if stage == "sparkle" else 0.7)
        out = out * (1 - line[..., None]) + np.array(spec.get("line_rgb", (24, 12, 4)), np.float32) * line[..., None]
    res = np.dstack([np.clip(out, 0, 255), alpha]).astype(np.uint8)
    dest = os.path.join(ASSETS, f"dragon_{species}_{stage}_{part}.png")
    Image.fromarray(res, "RGBA").save(dest, optimize=True)
    print(dest, src.size)



# ---------------------------------------------------------------- 塊竜（DT-656・12/4）: 面ごとに色が違うカット宝石
# 11/29 Shooter「宝石を埋め込む、というのもやめて、カット宝石の時にカットごとに色が違う感じに。色がカラフルになるのは2進化の時だけ」
# 11/28 Shooter「2進化ではできれば竜ごとに色を変えて色数を増やし塊がカラフルになるように」
#   python3 tools/gen_gem_restyle.py ball <sparkle|jewel> <body|wing> --local
#   sparkle（1回目の進化）＝金の系統の宝石（シトリン・インペリアル・トパーズ・ヘリオドール・琥珀）を面ごとに替える。カラフルにはしない
#   jewel（2回目の進化）＝面ごとに違う色の宝石（7色）。隣り合う面は違う色。色の並びを BALL_VARIANTS 通り書き出し、
#                        ゲームは竜ごとに順に割り当てる（GEM_SPARKLE_SPECIES.ball の variants）ので玉に固まった群れがカラフルになる
# 下絵は進化前の金の有翼スカラベの竜（dragon_ball_{body,wing}.png）。墨の線で区切られた部位（頭・胸の盾・翅の鞘・脚・羽根1枚ずつ）を
# さらに大きめの三角の面に切る（塊竜は玉の表面に小さく付くので面を大きく。11/27 Shooter）。輪郭・墨の線は下絵のまま（寸法は進化前と同じ）
BALL_FACET = {"body": 40, "wing": 52}
BALL_INK_LUM = 62                     # これより暗い所を墨の線とみなす（部位の区切り）
BALL_LINE_LUM = (70, 135)             # 下絵のこの明るさの間を、線の濃さとして薄く重ねて戻す（太陽の紋・角・翅の鞘の継ぎ目などの細い線）
BALL_SPLIT_BY_PART = {"body": True, "wing": False}   # 翼は羽根1枚ずつに分けない（羽根ごとに色が替わると縞の虹になってうるさいため）
BALL_MIN_PIECE = 40                   # これより小さい面のかけらは、隣の大きい面と同じ色にする（細い光の筋が点々の色にならないように）
BALL_VARIANTS = 6
BALL_GOLD_FAMILY = (
    ((70, 34, 0), (196, 128, 8), (250, 204, 56), (255, 246, 190)),     # シトリン（黄金）
    ((84, 26, 0), (206, 100, 18), (252, 166, 64), (255, 230, 176)),    # インペリアル・トパーズ（橙がかった金）
    ((92, 72, 14), (200, 170, 64), (244, 226, 136), (255, 253, 228)),  # ヘリオドール（淡い金）
    ((58, 22, 0), (166, 86, 8), (234, 148, 30), (255, 218, 132)),      # 琥珀（蜂蜜色）
)
BALL_RAINBOW = (
    ((70, 0, 22), (196, 16, 58), (246, 84, 116), (255, 206, 216)),     # ルビー
    ((6, 16, 84), (30, 72, 210), (92, 148, 252), (216, 232, 255)),     # サファイア
    ((0, 50, 24), (12, 150, 80), (70, 220, 140), (206, 255, 226)),     # エメラルド
    ((44, 8, 76), (128, 54, 196), (186, 122, 246), (240, 222, 255)),   # アメジスト
    ((92, 58, 0), (226, 170, 10), (252, 222, 70), (255, 250, 200)),    # トパーズ（金）
    ((0, 54, 86), (20, 164, 214), (96, 222, 250), (220, 252, 255)),    # アクアマリン
    ((96, 10, 62), (222, 70, 162), (250, 140, 206), (255, 226, 244)),  # ピンク・トルマリン
)


def ball_pieces(src, part, rng):
    """墨の線で区切った部位 × 三角の面 の番号の絵と、墨の線の形を返す"""
    a = np.array(src)
    alpha = a[..., 3]
    h, w = alpha.shape
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    ink = (lum < BALL_INK_LUM) & (alpha > 60)
    inside = (alpha > 60) & ~ink
    # 部位（4近傍のつながり）
    region = np.zeros((h, w), np.int32)
    m = inside.tolist()
    k = 0
    for y0 in range(h):
        for x0 in range(w):
            if not m[y0][x0] or region[y0, x0]:
                continue
            k += 1
            stack = [(y0, x0)]
            region[y0, x0] = k
            while stack:
                y, x = stack.pop()
                for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= yy < h and 0 <= xx < w and m[yy][xx] and not region[yy, xx]:
                        region[yy, xx] = k
                        stack.append((yy, xx))
    if not BALL_SPLIT_BY_PART[part]:
        region = inside.astype(np.int32)
    tri, nt = facet_map(w, h, BALL_FACET[part], rng, tri=True)
    combo = region.astype(np.int64) * (nt + 1) + tri
    combo[~inside] = 0
    _, lab = np.unique(combo, return_inverse=True)
    lab = lab.reshape(h, w).astype(np.int32)   # 0 は外・墨の線
    return lab, int(lab.max()) + 1, ink, lum, alpha


def ball_neighbors(lab, n):
    """面どうしの隣り合い（墨の線を1〜3画素またいでも隣とみなす）"""
    nb = [set() for _ in range(n)]
    for d in (1, 2, 3):
        for a_, b_ in ((lab[:, d:], lab[:, :-d]), (lab[d:, :], lab[:-d, :])):
            diff = (a_ != b_) & (a_ > 0) & (b_ > 0)
            for p, q in set(zip(a_[diff].tolist(), b_[diff].tolist())):
                nb[p].add(q)
                nb[q].add(p)
    return nb


def ball_colors(lab, n, nb, palettes, rng, cnt):
    """面ごとの宝石（palettes の番号）。大きい面から順に、隣の面と違う色を選ぶ。小さなかけらは隣の大きい面に合わせる"""
    pick = np.full(n, -1)
    order = sorted(range(1, n), key=lambda i: -cnt[i])
    for i in order:
        if cnt[i] < BALL_MIN_PIECE:
            big = [j for j in nb[i] if pick[j] >= 0 and cnt[j] >= BALL_MIN_PIECE]
            if big:
                pick[i] = pick[max(big, key=lambda j: cnt[j])]
                continue
        used = {int(pick[j]) for j in nb[i] if pick[j] >= 0}
        free = [c for c in range(len(palettes)) if c not in used] or list(range(len(palettes)))
        pick[i] = free[int(rng.integers(len(free)))]
    pick[0] = 0
    return pick


def ball_render(src, part, stage, variant):
    rng = np.random.default_rng(656 + (0 if part == "body" else 1))      # 面の切り方はどの段階・色の並びでも同じ
    lab, n, ink, lum, alpha = ball_pieces(src, part, rng)
    h, w = lab.shape
    cnt = np.maximum(1, np.bincount(lab.ravel(), None, n))
    nb = ball_neighbors(lab, n)
    palettes = BALL_GOLD_FAMILY if stage == "sparkle" else BALL_RAINBOW
    crng = np.random.default_rng(6560 + (0 if part == "body" else 1) + (variant + 1) * 10 * (stage == "jewel"))
    pick = ball_colors(lab, n, nb, palettes, crng, cnt)
    tilt = crng.uniform(-1, 1, n)
    ang = crng.uniform(0, math.tau, n)
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    mx = np.bincount(lab.ravel(), xs.ravel(), n) / cnt
    my = np.bincount(lab.ravel(), ys.ravel(), n) / cnt
    step = BALL_FACET[part]
    grad = ((xs - mx[lab]) * np.cos(ang[lab]) + (ys - my[lab]) * np.sin(ang[lab])) / step
    # 大きな陰影は下絵の明るさから（丸い甲羅の照り・羽根の重なりを残す）
    shade = np.array(Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32) / 255
    t = (0.18 if stage == "sparkle" else 0.08) + shade * 0.55 + tilt[lab] * 0.16 + grad * 0.22
    out = np.zeros((h, w, 3), np.float32)
    for c, pal in enumerate(palettes):
        mask = pick[lab] == c
        out[mask] = ramp(pal, t)[mask]
    inside = lab > 0
    # 面の境に白い縁の光（明るい面ほど強く）。墨の線との境には付けない
    e = edges_of(lab) & inside
    eg = np.array(Image.fromarray((e * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))).astype(np.float32) / 255
    k = (eg * (0.5 + 0.3 * (tilt[lab] > 0)))[..., None] * inside[..., None]
    out = out + (255 - out) * k
    cand = np.argwhere(inside & (tilt[lab] > 0.6) & (cnt[lab] > 200))
    if len(cand):
        srng = np.random.default_rng(65600 + (0 if part == "body" else 1))
        for y, x in cand[srng.choice(len(cand), size=min(6, len(cand)), replace=False)]:
            star(out, float(x), float(y), 7.0)
    # 墨の線は下絵のまま（竜の形・羽根の区切りが読めるように）。それより明るい細い線も濃さに応じて暗い金茶で重ねる
    src_rgb = np.array(src)[..., :3].astype(np.float32)
    lo, hi = BALL_LINE_LUM
    line = np.clip((hi - lum) / (hi - lo), 0, 1)[..., None] * 0.85
    out = out * (1 - line) + np.array((40, 22, 4), np.float32) * line
    out[~inside] = src_rgb[~inside]
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), alpha]).astype(np.uint8), "RGBA")


def ball_main(stage, part):
    src = Image.open(os.path.join(ASSETS, f"dragon_ball_{part}.png")).convert("RGBA")
    if stage == "sparkle":
        dest = os.path.join(ASSETS, f"dragon_ball_sparkle_{part}.png")
        ball_render(src, part, "sparkle", 0).save(dest, optimize=True)
        print(dest, src.size)
        return
    for v in range(BALL_VARIANTS):
        dest = os.path.join(ASSETS, f"dragon_ball_jewel{'' if v == 0 else f'_v{v}'}_{part}.png")
        ball_render(src, part, "jewel", v).save(dest, optimize=True)
        print(dest, src.size)


def main():
    if "--local" in sys.argv:   # DT-657: 画像生成を使わず手続きで描く
        args = [a for a in sys.argv[1:] if a != "--local"]
        if args[0] == "ball":   # DT-656: 塊竜は面ごとに色が違うカット宝石（ball_main）
            return ball_main(args[1], args[2])
        return local_main(*args[:3])
    species, stage, part = sys.argv[1:4]
    gem = sys.argv[4] if len(sys.argv) > 4 else GEMS[species]
    src = Image.open(os.path.join(ASSETS, f"dragon_{SOURCE.get(species, species)}_{part}.png")).convert("RGBA")
    if os.environ.get("GEM_SRC"):   # 下絵を別の絵にする（DT-650: 蛙竜は前の明るい全身カットを下絵に、カットを脚・頭まで広げる）。輪郭は元の絵のまま
        alt = Image.open(os.environ["GEM_SRC"]).convert("RGBA")
        alt_arr = np.array(alt)
        alt_arr[..., 3] = np.array(src)[..., 3]
        src = Image.fromarray(alt_arr, "RGBA")
    src_a = np.array(src)[..., 3]
    # 生成に渡す下絵：緑の上に置いて、余白を足して大きめに（小さい絵だと描き込みが粗くなる）
    pad = int(max(src.size) * PAD_RATIO)
    scale = 1024 / (max(src.size) + pad * 2)
    magenta = species in MAGENTA_BG
    bg, key = (MAGENTA, key_magenta) if magenta else (GREEN, key_green)
    common = COMMON.format(bg_name="magenta" if magenta else "green", bg_hex="#FF00FF" if magenta else "#00FF00")
    canvas = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), bg + (255,))
    canvas.alpha_composite(src, (pad, pad))
    canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.LANCZOS).convert("RGB")
    # v3.235.0: 生成が下絵より細く描くと（輪郭の内側に余白・光の粒が外接矩形を広げる）下絵の色がのぞくので、
    # 下絵の「ある」所を生成の絵がどれだけ覆うかを測り、足りなければ描き直させる（最大 TRIES 回。いちばん覆った絵を使う）
    sb = bbox(src_a)
    best = None
    for attempt in range(TRIES):
        table = EXTRA if stage == "sparkle" else EXTRA_ROUGH
        extra = (table.get(f"{species}_{part}") or table.get(species, "")).format(gem=gem)   # DT-663: 部位ごとの注意（砲塔）
        stage_prompt = (SPECIES_STAGE_PROMPTS_WING if part == "wing" else SPECIES_STAGE_PROMPTS).get((species, stage)) \
            or STAGE_PROMPTS[stage].format(gem=gem)
        raw = generate(PART_HINTS.get(part, "") + stage_prompt + extra + " " + common, canvas)
        if os.environ.get("GEM_RAW_DIR"):
            raw.save(os.path.join(os.environ["GEM_RAW_DIR"], f"{species}_{stage}_{part}_{attempt}.png"))
        out = key(raw)
        # 生成した絵の外接矩形を下絵の外接矩形に合わせて伸縮し、下絵のアルファで切る（輪郭を下絵とそろえる）
        gb = bbox(np.array(out)[..., 3])
        fitted = out.crop(gb).resize((sb[2] - sb[0], sb[3] - sb[1]), Image.LANCZOS)
        fa = np.zeros_like(src_a)
        fa[sb[1]:sb[3], sb[0]:sb[2]] = np.array(fitted)[..., 3]
        inside = src_a > 90
        cover = float((fa[inside] > 128).mean())
        print(f"  試し{attempt + 1}: 下絵を覆う割合 {cover:.3f}", file=sys.stderr)
        if best is None or cover > best[0]:
            best = (cover, fitted)
        if cover >= COVER_OK:
            break
    fitted = best[1]
    # 生成がわずかに細くて下絵の縁が残るところは、下絵の色がのぞく（緑や黒の欠けにしない）
    result = src.copy()
    result.alpha_composite(fitted, (sb[0], sb[1]))
    arr = np.array(result)
    arr[..., 3] = src_a
    dest = os.path.join(ASSETS, f"dragon_{species}_{stage}_{part}.png")
    Image.fromarray(arr, "RGBA").save(dest, optimize=True)
    print(dest, src.size)


if __name__ == "__main__":
    main()
