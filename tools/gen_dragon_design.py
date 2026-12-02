"""Dragon Tide（DT-609 11/27）: 仮の絵（DRAGON_PARTS_ALIAS で借りている別の竜種の絵）しか無い竜種に、専用の胴・翼の絵（本デザイン）を作る。

  python3 tools/gen_dragon_design.py <竜種> <body|wing>
  → prototypes/dragon-tide/assets/dragon_<竜種>_<body|wing>.png（胴は高さ 320・翼は幅 320。ほかの竜種の絵と同じ寸法の決まり）

借りている絵を「向き・構図・絵柄の見本」として渡し、竜種の姿は DESIGNS の描写で描き直させる（輪郭は変わってよい）。
輪郭が変わるので、DRAGON_PART_SPRITES の寸法は描いたあとに tools/sprite_meta.py で測り直す。
生成は tools/gen_sprite_cloud.py と同じ口（generativelanguage.googleapis.com。鍵はプロキシが差し込む）。
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_gem_restyle import ASSETS, GREEN, generate, key_green, bbox  # noqa: E402

# 借りていた絵（index.html の DRAGON_PARTS_ALIAS。ガーゴイルは *_classic＝いまの石の絵）
SOURCE = {"shark": "swallow", "tortoise": "gargoyle", "thunder": "shadow"}
# v3.247.0（DT-650 11/27）: 2回目のデザイン。胴の絵は尻尾を描かず、腰の後ろの短い付け根で終わる（ゲームが動く尻尾を描くので、
# 胴の絵にも尻尾があると2本になる。11/27 Shooter「雷雲竜は尻尾が画像と描画で2本」）。構図の見本は尻尾の無い火竜の胴
SOURCE_V2 = {"body": "fire", "wing": None}

# 竜種ごとの姿（色は SPECIES_DEFS の color に合わせる。遊びの個性＝鮫竜：止まれず泳ぐ突進／亀竜：とても遅く重い甲羅弾／雷雲竜：雷を落とす）
DESIGNS = {
    "shark": {
        "body": ("a SHARK DRAGON: a sleek streamlined dragon whose head is a shark's head (pointed snout, small dark eyes, three gill slits "
                 "on each side of the neck), a tall curved shark DORSAL FIN on the middle of the back, small fin-like clawed forelegs and "
                 "hind legs held close to the body, and a long tapering tail. Ocean blue (#6aa8e0) on top with darker navy blue stripes "
                 "along the spine and a pale white belly edge visible at the sides."),
        "wing": ("ONE wing of a shark dragon shaped like a huge shark PECTORAL FIN: a stiff blue fin membrane (#6aa8e0 with darker navy "
                 "rays fanning out like fin rays), a pale leading edge, and a smooth swept-back trailing edge."),
    },
    "tortoise": {
        "body": ("a TORTOISE DRAGON: a stocky heavy dragon carrying a big domed TURTLE SHELL on its back (hexagonal scutes, dark green "
                 "rims), a blunt beaked turtle-like dragon head with two short horns, four thick stubby elephant-like clawed legs "
                 "sticking out of the shell, and a short thick pointed tail. Moss green skin (#8cc070) and darker olive-green shell."),
        "wing": ("ONE small stubby wing of a tortoise dragon: a leathery moss-green (#8cc070) membrane stretched between thick short "
                 "finger bones, with olive-green armour scutes like small turtle-shell plates along the leading edge."),
    },
    "thunder": {
        "body": ("a THUNDERHEAD DRAGON: a dragon made of a storm: golden yellow scales (#ffe070), a fluffy dark slate-grey STORM CLOUD "
                 "mane running from the back of the head down the spine, two zig-zag LIGHTNING-BOLT shaped horns, small sparks crackling "
                 "on the cloud, clawed legs, and a tail ending in a small cloud puff."),
        "wing": ("ONE wing of a thunderhead dragon: the wing bones are ZIG-ZAG LIGHTNING BOLTS in bright golden yellow (#ffe070), and "
                 "the membrane between them is a dark slate-grey STORM CLOUD with lighter grey puffy edges."),
    },
}

# v3.247.0（DT-650 11/27 Shooter「鮫竜はもっと鮫らしく」「亀竜は恐竜の鎧竜、アンキロサウルスのイメージ」）
DESIGNS_V2 = {
    "shark": {
        "body": ("a SHARK DRAGON that unmistakably reads as a GREAT WHITE SHARK from above: a thick torpedo-shaped shark body that is "
                 "widest at the chest, a broad flat CONICAL shark snout, small black eyes set at the sides of the head, five dark GILL "
                 "SLITS on each side behind the head, a big triangular shark DORSAL FIN standing up in the middle of the back, two small "
                 "clawed forelegs and two small hind legs tucked close to the belly like fins. Steel ocean blue (#6aa8e0) on the back "
                 "fading to a pale white belly visible along both sides (countershading), a few pale scars."),
        "wing": ("ONE wing of a shark dragon shaped like a huge stiff shark PECTORAL FIN: a thick swept-back triangular fin, steel ocean "
                 "blue (#6aa8e0) on top with a pale white trailing edge, no bones and no membrane, smooth shark skin."),
    },
    "tortoise": {
        "body": ("an ANKYLOSAURUS DRAGON (armoured dinosaur): a very wide low heavy body covered all over the back with rows of bony "
                 "ARMOUR PLATES and round OSTEODERM studs, rows of short sharp SPIKES sticking out sideways along both flanks, a small "
                 "wide armoured head with a beak and two pairs of short backward horns at the back corners of the skull, four thick "
                 "stubby clawed legs. Moss green skin (#8cc070) with darker olive-green and bone-tan armour plates."),
        "wing": ("ONE small stubby wing of an ankylosaurus dragon: a short leathery moss-green (#8cc070) membrane between thick short "
                 "finger bones, the leading edge covered with a row of bony olive-green armour plates and short sharp spikes."),
    },
}
EDITS_V2 = {
    "thunder": {
        "body": ("Keep this exact creature, its design, colours, pose, head, horns, storm cloud mane and legs EXACTLY as they are, but "
                 "REMOVE ITS LONG TAIL completely: the body must end just behind the hind legs with only a very short tapered stub. "
                 "Nothing else changes."),
    },
}
NO_TAIL = (" IMPORTANT: draw NO TAIL: like the input, the body ends just behind the hind legs with only a very short tapered stub "
           "(the game draws the tail separately).")

# DT-656〜664（11/28）: 借りている絵のままの9竜種（塊竜・土竜・磁竜・双子竜・鬼火・鉄鎖竜・鯨竜・砲撃竜・光線竜）の本デザイン。
# 見せて決まるまでゲームには入れないので assets/design_candidates/ に書く。構図の見本：胴は尻尾の無い絵（ゲームが尻尾を描く竜種は
# NO_TAIL を足す。塊竜・鬼火は noTail＝ゲームが尻尾を描かないので、胴の絵の中に尻尾をまとめる）、翼は借りている翼。
SOURCE_V3 = {
    "ball": ("heavy", "fire"), "mole": ("fire", "crimson"), "magnet": ("fire", "shadow"), "twin": ("crimson", "swallow"),
    "wisp": ("fire", "ice"), "flail": ("crimson", "heavy"), "whale": ("crimson", "gargoyle"), "cannon": ("crimson", "heavy"),
    "ray": ("fire", "swallow"),
}
TAILED_IN_BODY = {"ball", "wisp"}   # SPECIES_DEFS の noTail
DESIGNS_V3 = {
    # 塊竜：群れが玉になって転がる。玉の表面に小さく貼り付くので、大きな面で読める丸い形（あとで面の大きい宝石にする）
    "ball": {
        "body": ("a CLUMP DRAGON curled up like a PANGOLIN / ARMADILLO: a short, very ROUND, compact chunky body whose whole back is covered "
                 "by 5 big broad overlapping rounded ARMOUR BANDS running across the back (like a pill bug), a small round head with a "
                 "short blunt snout and two tiny rounded horns, four short stubby clawed legs barely sticking out, and a short thick "
                 "tail CURLED tightly around one side of the body so the whole silhouette is almost a circle. Warm orange (#e0904a) "
                 "bands with darker burnt-orange (#c07030) rims and creamy tan belly edges. Big simple shapes that stay readable when tiny."),
        "wing": ("ONE small round stubby wing of a pangolin-like clump dragon: a short rounded leathery orange (#e0904a) membrane between "
                 "3 thick short finger bones, the leading edge covered by 3 big overlapping rounded armour bands like pangolin scales, "
                 "darker burnt-orange (#c07030) rims. Compact, rounded, simple big shapes."),
    },
    # 土竜（もぐら）：地中を進み、線に沿って地面を割る
    "mole": {
        "body": ("a MOLE DRAGON (a burrowing dragon like a STAR-NOSED MOLE): a stout cylindrical body, a pointed snout ending in a pink "
                 "fleshy STAR-SHAPED NOSE with many little tentacles, tiny eyes, two HUGE SPADE-LIKE DIGGING FOREPAWS with big ivory "
                 "shovel claws held out to the sides at the front, small hind legs, short velvety earth-brown (#b08850) fur-like scales "
                 "with darker brown (#8a6a40) stripes down the back, a few clods of dirt and small pebbles stuck on the back, a "
                 "rocky ridge of short stone spikes along the spine."),
        "wing": ("ONE wing of a mole dragon: an earth-brown (#b08850) leathery membrane between thick finger bones, the leading edge "
                 "crusted with rocks and clumps of soil, a big ivory digging claw at the wrist, darker brown (#8a6a40) ragged edges."),
    },
    # 磁竜：壊れた建物の破片を周りに回す
    "magnet": {
        "body": ("a MAGNET DRAGON: a sleek dragon with lavender-purple (#b090e0) metallic scales, two big curved horns that together form a "
                 "U-shaped HORSESHOE MAGNET above the back of the head, one horn tip painted RED and the other SILVER-WHITE (the two "
                 "poles), dark violet (#6a4ea0) plates along the spine shaped like stacked bar magnets, small silver iron filings "
                 "bristling in curved field-line arcs on the shoulders, clawed legs."),
        "wing": ("ONE wing of a magnet dragon: lavender-purple (#b090e0) metallic membrane, the wing bones are curved silver bars bent "
                 "like MAGNETIC FIELD LINES fanning out from the root, the tips of the bones alternately RED and SILVER-WHITE like "
                 "magnet poles, dark violet (#6a4ea0) trailing edge."),
    },
    # 双子竜：群れが左右2列に分かれ、2列の間を雷のアーチで焼く
    "twin": {
        "body": ("a TWIN DRAGON: ONE body with TWO NECKS AND TWO HEADS side by side (a left head and a right head, both pointing "
                 "forward/up, necks splitting at the shoulders in a V), a small crackling ELECTRIC ARC spark jumping between the two "
                 "heads' horns, golden yellow (#ffe070) scales with darker gold (#e0c040) back plates, the left half has a thin white "
                 "stripe and the right half a thin amber stripe along the spine, clawed legs."),
        "wing": ("ONE wing of a twin dragon: golden yellow (#ffe070) membrane between finger bones, the bones are DOUBLED (each bone "
                 "is a pair of parallel thin bones running side by side), a zig-zag crackle of white-yellow electricity running along "
                 "the leading edge, darker gold (#e0c040) trailing edge."),
    },
    # 鬼火：ゲームでは灯（火）で描く。竜の絵は図鑑用
    # DT-660（11/30）: この指示で作った絵は「鬼火は竜ではない」（Shooter 11/29）ため、霊竜（spirit・新しい竜種の候補）として
    # design_candidates/dragon_spirit_{body,wing}.png に名前を変えて取ってある。作り直すと dragon_wisp_* に書くので、名前を変えて使う
    "wisp": {
        "body": ("a WILL-O'-WISP DRAGON: a slender ghostly spirit dragon whose body is made of cold pale-blue FLAME: pale sky blue "
                 "(#a0d8ff) body with white-blue hot core along the spine, flickering flame tongues rising from the back of the head "
                 "and along the spine like a mane, big hollow glowing white eyes, thin wispy clawed legs, and a tail that "
                 "DISSOLVES INTO A FLICKERING FLAME TIP curving to one side (the tail is part of this sprite). Deeper blue (#5a8ed0) "
                 "flame shading. The flames are SOLID OPAQUE cel-shaded shapes with a thick dark navy outline, NOT translucent, NO glow halo."),
        "wing": ("ONE wing of a will-o'-wisp dragon made of cold blue FIRE: the membrane is a row of pale sky blue (#a0d8ff) flame "
                 "tongues streaming backward, thin white-blue bone-like flame veins, deeper blue (#5a8ed0) flame shading. SOLID OPAQUE "
                 "cel-shaded flames with a thick dark navy outline, NOT translucent, NO glow halo."),
    },
    # 鉄鎖竜：群れ全体で鎖につないだ鉄球を引く
    "flail": {
        "body": ("an IRON CHAIN DRAGON (flail dragon): a heavy armoured dragon with steel grey (#b8bcc4) riveted iron plates like a "
                 "knight's armour on the back, big round spiked iron shoulder pauldrons, a heavy CHAIN of thick iron links wrapped "
                 "DIAGONALLY across the back from the left shoulder to the right hip, a few short iron spikes on the spine, a blunt "
                 "helmeted head with two short horns, dark gunmetal (#6a6e76) shading and rust-brown rivets, clawed legs."),
        "wing": ("ONE wing of an iron chain dragon: the wing bones are made of iron CHAIN LINKS, the membrane is overlapping riveted "
                 "steel grey (#b8bcc4) iron plates like armour, dark gunmetal (#6a6e76) shading, a small spiked iron ball at the wrist."),
    },
    # 鯨竜：数体だけの巨体。止まると息を吸って周りを吸い寄せる
    "whale": {
        "body": ("a WHALE DRAGON: a huge massive broad body shaped like a SPERM/HUMPBACK WHALE seen from above, a very wide blunt "
                 "rounded whale head with a BLOWHOLE (two dark slits) on top of the head, small eyes at the sides, a few white "
                 "BARNACLE clusters on the head and back, slate blue (#5f8fb8) back with a darker navy (#3e6488) spine ridge of small "
                 "rounded knobs, pale cream-white belly visible along both sides, four short thick flipper-like clawed legs."),
        "wing": ("ONE wing of a whale dragon shaped like a long HUMPBACK WHALE FLIPPER: a long narrow slightly curved flipper with a "
                 "bumpy KNOBBED leading edge (tubercles), slate blue (#5f8fb8) on top with white patches and white barnacles, no "
                 "membrane and no finger bones, smooth whale skin."),
    },
    # 砲撃竜：旗へ山なりの砲弾を撃ち込む
    "cannon": {
        "body": ("a BOMBARD DRAGON (artillery dragon): a sturdy dragon carrying a short fat brass MORTAR CANNON mounted upright on the "
                 "middle of its back (seen from above as a thick brass ring with a dark round open MUZZLE), riveted bronze armour "
                 "plates around the mortar, a bandolier of round black cannonballs across the back, golden brass (#e8c050) scales "
                 "with darker bronze (#a07830) plates, a blunt head with two short horns like a helmet, clawed legs."),
        "wing": ("ONE wing of a bombard dragon: a golden brass (#e8c050) membrane reinforced with riveted bronze (#a07830) metal "
                 "plates along the bones, the bones are brass rods with rivets, a small brass gear at the wrist."),
    },
    # 光線竜：向いている前へ細長い光線弾を撃ち続ける
    "ray": {
        "body": ("a LASER DRAGON: a sleek narrow streamlined dragon, a sharp pointed head with a big glowing cyan CRYSTAL LENS set at "
                 "the tip of the snout, straight swept-back crystal horns, bright cyan (#7af7ff) glowing ENERGY LINES running in "
                 "straight parallel lines along the body like circuit traces, dark teal-navy (#1e5068) armour plates, angular "
                 "prism-like spines along the back, slim clawed legs. Opaque cel-shaded, NO glow halo."),
        "wing": ("ONE wing of a laser dragon: a sharp angular swept-back wing, dark teal-navy (#1e5068) membrane with straight bright "
                 "cyan (#7af7ff) glowing light-conduit lines running along each bone, a row of clear cyan PRISM crystals along the "
                 "leading edge. Opaque cel-shaded, NO glow halo."),
    },
}
# DT-657・663（11/28 Shooter の手直し）: 見せた本デザインを直す。
#   土竜「鼻の頭のイソギンチャクみたいな部分が気持ち悪い」→ 見せた絵（design_candidates）を下絵に、鼻の先だけ描き直す（EDITS_V4）
#   砲撃竜「砲口を見せるのではなく、ずんぐりデカい体に砲塔が乗るかたちで。砲塔はパーツ分けして回転できるように。砲身は短く太く」
#   → 胴（砲塔の台座だけ）と砲塔（別の絵。砲身は上＝頭の向き）を作り直す（DESIGNS_V4）
EDITS_V4 = {
    "mole": {
        "body": ("Keep this exact mole dragon, its pose, colours, body, digging forepaws, claws, back and everything else EXACTLY as "
                 "they are. ONLY change the tip of the snout: REMOVE the pink star-shaped nose with its many little tentacles "
                 "completely, and give it instead a simple, cute, smooth rounded mole nose: a small plain pink oval nose pad with two "
                 "tiny nostrils at the end of a tapered snout. No tentacles, no rays, no fleshy star. Nothing else changes."),
    },
}
DESIGNS_V4 = {
    # DT-658（11/28 Shooter「U字磁石ではなく電磁石のイメージで」）
    "magnet": {
        "body": ("an ELECTROMAGNET DRAGON: a sleek dragon with lavender-purple (#b090e0) metallic scales whose body is built like an "
                 "ELECTROMAGNET: thick shiny COPPER WIRE COILS wound tightly around the neck, the chest and the hips (several wide "
                 "bands of many parallel copper windings), dark iron-grey CORE rods (bolt-like iron cores with flat ends) sticking out "
                 "of the coils along the spine, two horns that are short iron cores each wrapped in copper wire, a couple of small "
                 "blue-white electric sparks between the coils, dark violet (#6a4ea0) plates between the coils, clawed legs. "
                 "NO horseshoe magnet, NO U-shaped magnet, NO red and silver poles."),
        "wing": ("ONE wing of an electromagnet dragon: lavender-purple (#b090e0) metallic membrane, the wing bones are dark iron "
                 "rods each WRAPPED in tight shiny COPPER WIRE COILS (windings along the bones), small blue-white sparks at the "
                 "bone tips, dark violet (#6a4ea0) trailing edge. NO horseshoe magnet, NO red and silver poles."),
    },
    # DT-659（11/28 Shooter「相方がいる仕様なので1人で双子になってはダメ。左右非対称のデザインに。翼も片方は小さく」）:
    # 1匹は頭1つで、左右の片側（右）にだけ相方へ雷を飛ばす避雷針の角と導線を付ける。ゲームでは2列の片方を鏡写しにして、
    # 内側（相方の側）どうしが向き合うようにする。翼は同じ絵を内側だけ小さく描く（胴の絵だけ作り直す）
    "twin": {
        "body": ("a TWIN DRAGON drawn deliberately ASYMMETRIC (it is ONE dragon with ONE head and ONE neck; its partner is its mirror "
                 "image): golden yellow (#ffe070) scales with darker gold (#e0c040) back plates. Its RIGHT side carries ONE big "
                 "golden LIGHTNING-ROD horn (a tall pointed metal rod with rings) sticking out sideways to the RIGHT from the head, "
                 "crackling with small white sparks, and the RIGHT half of the back has bright copper conductor plates and a "
                 "zig-zag yellow-white electric stripe running down. The LEFT side is plain: only a small stubby horn, plain gold "
                 "scales, no stripe. Clawed legs."),
    },
    "cannon": {
        "body": ("a BOMBARD DRAGON built like a chunky cartoon TANK: a very STOCKY, WIDE, BIG and heavy rounded-boxy body (clearly "
                 "wider and bulkier than a normal dragon, like a tank hull), thick riveted brass armour plates, a short thick neck and "
                 "a small blunt helmeted head with two short horns at the front, four short thick stubby legs with big clawed feet "
                 "sticking out at the four corners. In the middle of the back there is a flat round TURRET RING: an EMPTY circular "
                 "mounting plate with rivets and NOTHING mounted on it (no cannon, no barrel, no muzzle: the turret is a separate "
                 "sprite). Golden brass (#e8c050) with darker bronze (#a07830) plates and dark gunmetal details."),
        "turret": ("strictly top-down view of ONE SINGLE TANK TURRET only (no dragon, no body, no legs, no wings): a big round chunky "
                   "domed brass turret with rivets, a small round hatch and a little periscope, and ONE SHORT, VERY THICK, FAT cannon "
                   "barrel lying HORIZONTALLY and pointing toward the TOP of the image, seen from directly ABOVE (we see the top side of a "
                   "short fat cylinder, like a tank gun seen from a helicopter: a thick rectangle with rounded rivet bands, NOT looking "
                   "into the muzzle hole). The barrel is SHORT (about as long as the turret's radius) and as wide as a third of the "
                   "turret, with a thicker reinforced muzzle band at its tip. Golden brass (#e8c050), darker "
                   "bronze (#a07830), dark gunmetal inside the muzzle. Chunky cartoon military style."),
    },
}
# DT-659（11/28 Shooter「メカニックな感じよりは神秘的な感じがいい。足りない部分を補い合う存在」）:
# 避雷針・導線（機械っぽい飾り）をやめ、月の満ち欠けのように「片側だけ欠けた」神秘的な姿にする。右（相方の側）は翼が小さく、
# 半分に欠けた光の紋（半月の角・背の半円の紋様）を持つ。鏡写しの相方と並ぶと、2匹の紋が向き合って1つの円（満月）になる
DESIGNS_V5 = {
    "twin": {
        "body": ("a TWIN DRAGON with a MYSTICAL, CELESTIAL, spiritual look (absolutely NOT mechanical: no metal, no rods, no wires, no "
                 "copper, no rivets, no plates, no lightning rod). It is ONE slender graceful dragon with ONE head and ONE neck, drawn "
                 "deliberately ASYMMETRIC because it is only one HALF of a pair (its partner is its mirror image and they complete "
                 "each other). Soft golden yellow (#ffe070) scales with pale gold (#e0c040) shading and a pearly cream belly edge. "
                 "On its RIGHT side ONLY: one elegant CRESCENT-MOON shaped horn curving out sideways to the right from the head, and on "
                 "the RIGHT half of the back a large pale ivory-white HALF-CIRCLE sacred emblem (a half moon / half of a round mandala "
                 "seal with fine rune-like dots inside) whose straight edge lies exactly on the spine, so it looks like half of a "
                 "circle that is MISSING its other half. The LEFT side is plain smooth gold with only one small curved horn and a soft "
                 "flowing ribbon-like whisker trailing from the head. Clawed legs."),
        "wing": ("ONE ethereal wing of a celestial twin dragon (NOT mechanical, no metal, no electricity): soft golden yellow "
                 "(#ffe070) membrane like a thin silk veil between slender graceful finger bones, a few tiny pale ivory-white STAR "
                 "dots and a thin crescent-moon curve drawn on the membrane like a constellation, a pearly cream leading edge, the "
                 "trailing edge ends in soft flowing feather-like scallops. Opaque cel-shaded, NO glow halo."),
    },
}
# DT-659（11/29 Shooter「竜のデザイン自体も華奢な方向が良い。首が長めで細身。イメージはエルフや妖精」）:
# 神秘的な片側だけ欠けた月の紋はそのまま、体そのものを華奢にする。構図の見本は細身の燕竜の胴（v5 は太めの紅竜の胴だった）
DESIGNS_V6 = {
    "twin": {
        "body": ("a TWIN DRAGON that looks like an ELF or a FAIRY among dragons: DELICATE, SLENDER and graceful, with a LONG THIN "
                 "elegant NECK (clearly longer than a normal dragon's neck, gently curved), a small refined narrow head with a fine "
                 "pointed muzzle and long slender pointed ELF-EAR-like frills, a NARROW slim chest and waist (much thinner than the "
                 "input body), and four long thin delicate legs with small dainty claws held close to the body. MYSTICAL and "
                 "celestial (absolutely NOT mechanical: no metal, no rods, no wires, no plates, no rivets), NOT bulky, NOT muscular. "
                 "Soft golden yellow (#ffe070) fine scales with pale gold (#e0c040) shading and a pearly cream belly edge. It is ONE "
                 "dragon with ONE head, drawn deliberately ASYMMETRIC because it is only one HALF of a pair (its partner is its mirror "
                 "image and they complete each other): on the RIGHT side of the IMAGE ONLY (the viewer's right, the SAME side as the "
                 "emblem) one thin elegant CRESCENT-MOON shaped horn curving out to the right from the head, and on the RIGHT half of the back a pale ivory-white HALF-CIRCLE sacred emblem (half "
                 "of a round moon mandala with fine rune-like dots) whose straight edge lies exactly on the spine, so it looks like "
                 "half of a circle MISSING its other half. The LEFT side of the image is plain smooth gold with one small thin "
                 "swept-back horn and a long fine flowing ribbon-like whisker trailing from the head. Both the crescent horn and the "
                 "half emblem are on the image's RIGHT side; nothing moon-shaped on the left."),
        "wing": ("ONE delicate FAIRY-LIKE wing of a celestial twin dragon (NOT mechanical, no metal): very slender thin graceful finger "
                 "bones, a soft golden yellow (#ffe070) membrane like a thin silk veil or a DRAGONFLY / BUTTERFLY wing with fine pale "
                 "vein lines, a few tiny ivory-white STAR dots and a thin crescent-moon curve on the membrane, a pearly cream leading "
                 "edge, long elegant pointed tips, the trailing edge in soft flowing scallops. Lighter and narrower than the input wing. "
                 "Opaque cel-shaded, NO glow halo."),
    },
}
# DT-656 手直し（11/29 Shooter「アルマジロやダンゴムシではなくスカラベイメージに」「まずは基本のデザインだけでやり直し」）:
# 塊竜をスカラベ（聖なる甲虫）の竜にする。基本のデザインは1色の系統（カラフルにするのは2回目の進化だけ）。
# 尻尾はゲームが描かない竜種（noTail）なので、胴の絵にも尻尾を描かない（甲虫には尻尾が無い）
DESIGNS_V7 = {
    "ball": {
        "body": ("a SCARAB DRAGON: a dragon that is clearly a sacred SCARAB BEETLE seen from above. The body is a big smooth ROUNDED "
                 "OVAL beetle shell: a broad rounded PRONOTUM shield behind the head and two big glossy domed WING CASES (elytra) that "
                 "meet in one straight line down the middle of the back, with a few shallow grooves along them. A small dragon head "
                 "sticks out in front under a wide flat fan-shaped scarab head shield with a short serrated front edge (like a sacred "
                 "scarab's clypeus) and one short upturned horn; small dragon eyes and a short snout. Six short sturdy spiny beetle-like "
                 "legs stick out at the sides, the front pair broad and toothed like digging spades. NO tail (a beetle has none). "
                 "One colour family only: warm amber orange (#e0904a) glossy shell with darker burnt bronze (#a0582a) rims and "
                 "seams, one big soft light reflection on each wing case. NOT armadillo, NOT pangolin, NOT pill bug bands. "
                 "Big simple shapes that stay readable when tiny."),
        "wing": ("ONE flying wing of a scarab dragon: a long thin BEETLE HIND WING (the membrane wing a scarab unfolds from under its "
                 "wing cases), warm amber orange (#e0904a) membrane with a few strong dark burnt bronze (#a0582a) veins, a thicker "
                 "dark leading-edge vein, slightly rounded tip, smooth trailing edge. Simple, no armour bands, no gems."),
    },
}
# 11/29 の3竜種の手直し（--v8。組み方は v3 のまま＝構図の見本は SOURCE_V8、描写は DESIGNS_V8）:
#   塊竜 DT-656「完全にスカラベではなく、いい感じにドラゴン要素を入れて、幸運と富を呼ぶ感じに輝かしく」「スカラベのアクセサリーを参考に。
#     翼は鳥の翼っぽくするのがセオリー」→ 竜の頭と角・爪のある脚を持つスカラベの甲羅の竜。金の1系統で輝かしく、頭の上に太陽の円盤。
#     翼はエジプトの有翼スカラベの装身具のような、羽根を並べた鷹の翼（構図の見本は隼竜の翼）。尻尾は無し（noTail）
#   磁竜 DT-658「磁力ではなくサイコキネシス。色はピンク系、ミュウの雰囲気（色合いと幼体っぽさだけ。デザインは似せない）」
#     → 頭の大きい丸い幼い竜（猫の耳・猫の顔・先の膨らんだ尻尾などは描かない）。尻尾はゲームが描く
#   双子竜 DT-659「首がぐねぐねは変」「長い髭は無し」「翼が大きい側とツノが大きい側は同じ側に」「背中の半円の模様は不用」
#     → まっすぐな首のふつうの竜の体つきで細身。三日月の長い角は絵の左（大きい翼の側。右の翼が 0.6 倍のまま）。
#     構図の見本を細身でも首のふつうな火竜の胴に（燕竜の胴だと首が長くうねった）。翼は前の版（DESIGNS_V6）のまま
SOURCE_V8 = {"ball": ("heavy", "falcon"), "magnet": ("crimson", "fire"), "twin": ("fire", "swallow")}
DESIGNS_V8 = {
    "ball": {
        "body": ("a radiant golden SCARAB DRAGON, a lucky treasure-like creature inspired by ancient Egyptian winged-scarab jewellery, "
                 "that is clearly a DRAGON and not just a beetle: a real DRAGON HEAD at the front (a short strong reptile snout, "
                 "small fierce eyes, two curved swept-back dragon HORNS) holding a big round polished SUN DISC between its horns "
                 "above the head, then a broad rounded scarab PRONOTUM shield behind the head, and the rest of the body is a big "
                 "domed scarab shell of two glossy WING CASES meeting in a straight line down the middle, with a few engraved "
                 "jewellery-like grooves and a small row of short dragon spines along the seam. Four short sturdy DRAGON LEGS with "
                 "sharp claws stick out at the sides (not thin insect legs). NO tail (the shell is round at the back). Colour: "
                 "shining polished GOLD (#f2c04a) with bright pale-gold highlights and deep warm bronze-amber (#a8642a) seams and "
                 "outline, like a precious gold amulet; a big bright specular shine on each wing case and on the sun disc. "
                 "Wealthy, lucky, glorious. Big simple shapes that stay readable when tiny. NO separate gems, NO other colours."),
        "wing": ("ONE outstretched FEATHERED BIRD WING like the falcon wings of an ancient Egyptian winged-scarab amulet: rows of "
                 "neat long overlapping FEATHERS, short rounded covert feathers near the root and long straight flight feathers "
                 "fanning out to the tip, the tip slightly raised, polished shining GOLD (#f2c04a) feathers with bright pale-gold "
                 "highlights and deep bronze-amber (#a8642a) feather lines and outline, like a gold jewellery wing. NO membrane, NO "
                 "bones, NO gems, NO other colours."),
    },
    "magnet": {
        "body": ("a BABY PSYCHIC DRAGON hatchling seen from DIRECTLY ABOVE like the other dragon sprites: we look down on its "
                 "BACK (not its belly, not its face from the front), lying flat and flying forward with the head pointing to the top. "
                 "A cute, young, playful little dragon with a BIG ROUND HEAD (about a third of the whole length; we see the top of "
                 "the head with the eyes at its front sides), two big shining eyes, a short small rounded dragon snout, two tiny soft rounded horn nubs and "
                 "a pair of small soft fin-like frills at the back of the head, a small plump rounded body, four tiny short stubby "
                 "legs tucked close, a row of tiny soft rounded spines along the back. Smooth soft pastel PINK (#f4a6c8) skin, "
                 "lighter cream-pink (#ffd6e8) muzzle and paws, rose pink (#d0709c) shading, and a small glowing violet-pink "
                 "round mark on the top of the head (its psychic power). Clearly a DRAGON (reptile snout, horn nubs, little spines), "
                 "NOT a cat: no cat ears, no feline face, no whiskers, no tail."),
        "wing": ("ONE small cute rounded baby-dragon wing: a short soft pastel PINK (#f4a6c8) membrane between three short "
                 "rounded finger bones in lighter cream-pink (#ffd6e8), softly scalloped round trailing edge, rose pink (#d0709c) "
                 "shading, a few tiny violet-pink sparkle dots. Small, round and soft, not sharp."),
    },
    "twin": {
        "body": ("a SLENDER, GRACEFUL TWIN DRAGON with NORMAL dragon proportions: a clearly visible medium-length STRAIGHT NECK "
                 "(about as long as the head) that runs straight forward in line with the spine (NOT wavy, NOT S-curved, NOT "
                 "serpentine, NOT extra long), a refined head with a fine pointed muzzle, a NARROW slim chest and waist (clearly "
                 "narrower than the input body, light and elegant, not stocky), four slim legs with small claws held close to the body. "
                 "Mystical and elegant (NOT mechanical: no metal, no rods, no wires, no plates). Soft golden yellow (#ffe070) fine "
                 "scales with pale gold (#e0c040) shading and a pearly cream belly edge, a simple row of small scales down the "
                 "spine. ONE dragon with ONE head, deliberately ASYMMETRIC: on the LEFT side of the IMAGE ONLY (the viewer's "
                 "left) ONE big elegant ivory CRESCENT-MOON shaped horn: it grows from the left side of the head, arcs "
                 "OUT to the LEFT in a wide curve like a bow, and its tip curls FORWARD so it points to the TOP of the image "
                 "(toward where the snout points), standing clearly apart from the neck (NOT lying back along the neck); on the right side "
                 "only one TINY short stub horn (much smaller than the crescent horn). NO whiskers, NO ribbons, NO back emblem, NO half circle, NO markings on "
                 "the back."),
    },
}
OPAQUE = " The creature is fully OPAQUE inside its outline (no holes, no see-through parts)."

FRAME = {
    "body": ("Use the input sprite ONLY as a reference for the camera, the framing and the art style: strictly top-down view looking "
             "straight down at the creature's back, the HEAD POINTS TO THE TOP of the image, symmetric pose, same overall length and "
             "similar width as the input, NO WINGS (the wings are separate sprites). Redesign the creature itself as "),
    "wing": ("Use the input sprite ONLY as a reference for the camera, the framing, the orientation and the art style: strictly "
             "top-down view of ONE SINGLE DETACHED WING (no head, no body, no tail, no legs), the wing ROOT that attaches to the "
             "shoulder is at the RIGHT EDGE (top right), the wing extends to the LEFT, the leading edge is at the top, similar size "
             "and proportions as the input wing. Redesign the wing as "),
}
STYLE = ("Flat cel-shaded game sprite, clean bold silhouette, thick dark ink outline, high contrast, no painterly texture. "
         "Solid flat pure green background (#00FF00), no shadow, no ground, no text.")
PAD_RATIO = 0.18


# DT-656 3回目の手直し（11/29 Shooter「ゲームのサイズで見た時の出来は悪くなさそう」「竜の顔がこっち向きになってしまっています。
# アップの絵も図鑑でユーザーに見せたい」）→ 有翼スカラベの竜の方向はそのままに、頭を真上から見た形（鼻先が前＝絵の上、
# 見えるのは頭のてっぺん・目は横向きに左右の縁）に描き直す。見た目なので3通り（--v9 A|B|C）を見本に並べて選んでもらう。
# 翼は前の版（DESIGNS_V8 の鷹の翼）のまま。顔が正面を向いたのは、角の間に掲げた太陽の円盤が「正面から見た護符」の構図を
# 呼んでいたため、どの通りも円盤を頭の上から外す
TOP_HEAD = ("THE HEAD IS SEEN FROM DIRECTLY ABOVE, exactly like the head of the input dragon: we look down on the TOP OF THE SKULL, "
            "the snout is a long narrow wedge pointing STRAIGHT UP to the top edge of the image, the nostrils are two small dots at the "
            "very tip, the eyes are small slits on the LEFT and RIGHT EDGES of the head seen from above (NOT looking at the viewer), "
            "NO mouth, NO chin, NO front-facing face, NOT a frontal portrait. ")
SCARAB_GOLD = ("Colour: shining polished GOLD (#f2c04a) with bright pale-gold highlights and deep warm bronze-amber (#a8642a) seams "
               "and outline, like a precious gold amulet, a big bright specular shine on each wing case. Wealthy, lucky, glorious. "
               "NO separate gems, NO other colours. NO tail (the shell is round at the back). Big simple shapes that stay readable "
               "when tiny.")
DESIGNS_V9 = {
    # A: 前の版の胴をそのまま直す（頭だけ真上から。円盤は胸の盾に彫った丸い太陽の紋に移す）
    "A": {"ref": "design_candidates/dragon_ball_body.png", "edit": True,
          "text": ("Keep this exact golden scarab dragon, its round domed shell, the two wing cases, the seam with small spines, the "
                   "four clawed dragon legs, the colours and the art style EXACTLY as they are. ONLY redraw the HEAD and the sun disc: "
                   "REMOVE the round sun disc above the head and instead ENGRAVE a flat round SUN EMBLEM with short rays on the middle "
                   "of the rounded shield right behind the head. " + TOP_HEAD.replace("exactly like the head of the input dragon", "like a lizard seen from a bird's eye")
                   + "Two curved dragon horns lie flat on the top of the skull and sweep BACKWARD over the shield. The whole sprite is "
                   "a strictly top-down view, the head points to the TOP of the image.")},
    # B: スカラベが太陽を転がす姿。鼻先の前に金の太陽の玉を前脚で抱える（塊竜＝玉になって転がる群れとも重なる）
    "B": {"ref": "dragon_fire_body.png", "edit": False,
          "text": ("a radiant golden SCARAB DRAGON inspired by ancient Egyptian winged-scarab jewellery, that is clearly a DRAGON: "
                   "a short strong dragon neck and DRAGON HEAD at the front, then a broad rounded scarab PRONOTUM shield, and the rest of "
                   "the body is a big domed OVAL scarab shell of two glossy WING CASES meeting in a straight line down the middle, with "
                   "engraved jewellery-like grooves and a row of short dragon spines along the seam. The body is much WIDER and more "
                   "OVAL than the input (about 0.62 times as wide as long). " + TOP_HEAD +
                   "Two curved dragon horns sweep BACKWARD from the back of the skull. In FRONT of the snout the two front clawed legs "
                   "hold a big round polished golden SUN BALL (like a sacred scarab rolling the sun), seen from above as a simple "
                   "circle. Two more short sturdy DRAGON LEGS with sharp claws stick out at the back sides. " + SCARAB_GOLD)},
    # C: 首を少し長くして竜らしさを強める。頭の周りに扇形のスカラベの頭の盾（冠）を付け、円盤は無し
    "C": {"ref": "dragon_fire_body.png", "edit": False,
          "text": ("a radiant golden SCARAB DRAGON inspired by ancient Egyptian winged-scarab jewellery, that is clearly a DRAGON: "
                   "a noticeable dragon NECK and a proud DRAGON HEAD sticking out in front, the head framed by a wide flat fan-shaped "
                   "scarab head crown with a serrated front edge (like a sacred scarab's clypeus) BEHIND the eyes, then a broad "
                   "rounded scarab PRONOTUM shield, and the rest of the body is a big domed OVAL scarab shell of two glossy WING CASES "
                   "meeting in a straight line down the middle, with engraved jewellery-like grooves and a row of short dragon spines "
                   "along the seam. The body is much WIDER and more OVAL than the input (about 0.6 times as wide as long). " + TOP_HEAD +
                   "Two long curved dragon horns sweep BACKWARD from the back of the skull over the crown. Four short sturdy DRAGON LEGS "
                   "with sharp claws stick out at the sides (not thin insect legs). " + SCARAB_GOLD)},
}


def main_v9(variant):
    """DT-656 3回目の手直し: 胴だけを描き直して design_candidates/dragon_ball_body_<A|B|C>.png に書く（ゲームの絵は書き換えない）"""
    spec = DESIGNS_V9[variant]
    src = Image.open(os.path.join(ASSETS, spec["ref"])).convert("RGBA")
    pad = int(max(src.size) * PAD_RATIO)
    canvas = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), GREEN + (255,))
    canvas.alpha_composite(src, (pad, pad))
    scale = 1024 / max(canvas.size)
    canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.LANCZOS).convert("RGB")
    if spec["edit"]:
        prompt = spec["text"] + OPAQUE + " Same art style. Solid flat pure green background (#00FF00), no shadow, no text."
    else:
        prompt = FRAME["body"] + spec["text"] + OPAQUE + " " + STYLE
    raw = generate(prompt, canvas)
    if os.environ.get("GEM_RAW_DIR"):
        raw.save(os.path.join(os.environ["GEM_RAW_DIR"], f"design_ball_body_{variant}.png"))
    out = key_green(raw)
    out = out.crop(bbox(np.array(out)[..., 3]))
    k = 320 / out.height   # 胴は高さ 320（ほかの竜種の絵と同じ決まり）
    out = out.resize((max(1, round(out.width * k)), max(1, round(out.height * k))), Image.LANCZOS)
    dest = os.path.join(ASSETS, "design_candidates", f"dragon_ball_body_{variant}.png")
    out.save(dest, optimize=True)
    alpha = np.array(out)[..., 3]
    print(dest, out.size, "alpha median", int(np.median(alpha[alpha > 40])))


# DT-658 4回目（11/29 Shooter「テイストがポケモンに引っ張られている。絵の生成指示にポケモン要素を入れない。あくまで本作のテイストで」
# 「幼体そのものにはしない。成竜だけど幼体っぽさがあり、それは超能力を使うから生まれたアンバランスさ」「念力の光の輪は不用」
# 「名前は念竜」）→ 描写から参考にした生き物・ネコ科・幼体（baby・hatchling・cute）を指す言葉を全部外し、ほかの竜と同じ
# 絵柄（構図の見本＝火竜の胴・翼）で、成竜の体に「念力で膨らんだ大きな頭」などの釣り合いの崩れを入れる。光の輪・光の点は描かない。
# 見た目なので3通り（--v10 A|B|C body|wing）を見本に並べて選んでもらう。尻尾はゲームが描く（胴の絵には描かない）
PSY_PINK = ("Colour: pastel PINK (#f4a6c8) scales with lighter pale cream-pink (#ffd6e8) highlights and belly edge, deeper rose "
            "pink (#d0709c) shading and seams, dark plum ink outline. NO glowing halo, NO aura, NO rings, NO light dots, NO sparkles, "
            "NO gems. ")
ADULT = ("It is a fully grown ADULT dragon (strong adult proportions, adult claws, sharp adult horns), NOT a baby. ")
DESIGNS_V10 = {
    # A: 念力で頭（脳）が膨らんだ。成竜の細身の体に、大きく丸く張った額の頭。翼はふつうの大きさ
    "A": {"body": ("a PSYCHIC DRAGON whose psychic power has made its skull swell: " + ADULT + "A lean, sleek adult dragon body with "
                   "a normal neck, four slim clawed legs and a row of small sharp back spines, BUT the HEAD is clearly TOO BIG for the "
                   "body (about 1.6 times the normal size): a large smooth ROUNDED DOMED CRANIUM bulging at the back of the head, with "
                   "a short tapered dragon snout in front and two big eyes on the left and right edges of the head, two short sharp "
                   "swept-back horns. The unbalanced big head on a strong adult body is the point. " + PSY_PINK),
          "wing": ("ONE normal-sized adult dragon wing: pastel PINK (#f4a6c8) membrane between strong pale cream-pink (#ffd6e8) "
                   "finger bones, deeper rose pink (#d0709c) shading, dark plum ink outline, a pointed sharp trailing edge like an "
                   "adult dragon. NO glow, NO sparkles.")},
    # B: 念力で浮くので手足と翼が縮んだ。大きな頭・大きな目と短い鼻面、成竜の胴に短い手足と小さめの翼
    "B": {"body": ("a PSYCHIC DRAGON that floats by its psychic power, so its limbs have shrunk: " + ADULT + "A big, strong, "
                   "long adult dragon torso with a long row of sharp back spines, BUT a clearly OVERSIZED wide rounded HEAD (WIDER than "
                   "the chest, about a quarter of the whole length) with LARGE eyes on its left and right edges and a SHORT blunt "
                   "snout, and SHORT STUBBY little legs held close to the body (it rarely walks). Two long sharp adult horns sweep "
                   "backward from the head. The mismatch between the powerful adult torso and the big-eyed head and tiny legs is the "
                   "point. " + PSY_PINK),
          "wing": ("ONE SMALL, SHORT adult dragon wing (it flies mostly by psychic power, so the wing has shrunk): a short pastel "
                   "PINK (#f4a6c8) membrane between three short pale cream-pink (#ffd6e8) finger bones, deeper rose pink (#d0709c) "
                   "shading, dark plum ink outline, a sharp clawed thumb at the wrist. NO glow, NO sparkles.")},
    # C: 額だけが大きく張り出した成竜。首は長め・体は大人の竜のまま、額の張り出しと大きな目の釣り合いの崩れ。翼は大きく鋭い
    "C": {"body": ("a PSYCHIC DRAGON: " + ADULT + "An elegant adult dragon with a fairly long neck, a slim muscular body, four "
                   "clawed legs and a crest of sharp fins along the spine, BUT its HEAD is out of balance: a big high rounded FOREHEAD "
                   "swelling forward above the short snout (the seat of its psychic power) and two LARGE eyes, while two long sharp "
                   "adult horns and a pair of fin-like frills grow at the back of the head. " + PSY_PINK),
          "wing": ("ONE LARGE sharp adult dragon wing: long pastel PINK (#f4a6c8) membrane between long elegant pale cream-pink "
                   "(#ffd6e8) finger bones, deeper rose pink (#d0709c) shading, dark plum ink outline, deeply pointed scalloped "
                   "trailing edge. NO glow, NO sparkles.")},
}


def main_v10(variant, part):
    """DT-658 4回目: 念竜の胴・翼を描き直して design_candidates/dragon_magnet_<part>_<A|B|C>.png に書く（ゲームの絵は書き換えない）"""
    src = Image.open(os.path.join(ASSETS, f"dragon_fire_{part}.png")).convert("RGBA")   # 構図・絵柄の見本＝成竜の火竜
    pad = int(max(src.size) * PAD_RATIO)
    canvas = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), GREEN + (255,))
    canvas.alpha_composite(src, (pad, pad))
    scale = 1024 / max(canvas.size)
    canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.LANCZOS).convert("RGB")
    tail = NO_TAIL if part == "body" else ""
    prompt = FRAME[part] + DESIGNS_V10[variant][part] + tail + (OPAQUE if part == "body" else "") + " " + STYLE
    raw = generate(prompt, canvas)
    if os.environ.get("GEM_RAW_DIR"):
        raw.save(os.path.join(os.environ["GEM_RAW_DIR"], f"design_magnet_{part}_{variant}.png"))
    out = key_green(raw)
    out = out.crop(bbox(np.array(out)[..., 3]))
    k = 320 / (out.height if part == "body" else out.width)   # 胴は高さ 320・翼は幅 320（ほかの竜種の絵と同じ決まり）
    out = out.resize((max(1, round(out.width * k)), max(1, round(out.height * k))), Image.LANCZOS)
    dest = os.path.join(ASSETS, "design_candidates", f"dragon_magnet_{part}_{variant}.png")
    out.save(dest, optimize=True)
    alpha = np.array(out)[..., 3]
    print(dest, out.size, "alpha median", int(np.median(alpha[alpha > 40])))


# DT-659 6回目（11/29 Shooter「華奢な竜が良かったのですが、元のゴツい竜に戻ってしまっています」「華奢な竜でお願いします。首はまっすぐに」。
# 12/2「進めてください」）: 5回目（--v8）で構図の見本を火竜の胴に替えてがっしりした体に戻ってしまったので、細身の体（4回目の華奢な姿）に戻し、
# 首はまっすぐ（うねらせない）、長い髭と背の半円の紋は無し、長い三日月の角は大きい翼の側（絵の左。右の翼が 0.6 倍）のまま。
# 見た目なので3通り（--v11 A|B|C）を見本に並べて選んでもらう。翼は4回目（DESIGNS_V6）の絵のまま。尻尾はゲームが描く
TWIN_COMMON = ("MYSTICAL and celestial (absolutely NOT mechanical: no metal, no rods, no wires, no plates, no rivets), NOT bulky, NOT "
               "muscular, NOT stocky. Soft golden yellow (#ffe070) fine scales with pale gold (#e0c040) shading and a pearly cream "
               "belly edge, a simple row of tiny scales down the spine. ONE dragon with ONE head, deliberately ASYMMETRIC: on the LEFT "
               "side of the IMAGE ONLY (the viewer's left) ONE big elegant ivory CRESCENT-MOON shaped horn: it grows from the left side "
               "of the head, arcs OUT to the LEFT in a wide curve like a bow, and its tip curls FORWARD so it points to the TOP of the "
               "image, standing clearly apart from the neck (NOT lying back along the neck); on the right side only one TINY short stub "
               "horn. NO whiskers, NO ribbons, NO back emblem, NO half circle, NO markings on the back. ")
STRAIGHT_NECK = ("The NECK is perfectly STRAIGHT, running straight forward in line with the spine (NOT wavy, NOT S-curved, NOT "
                 "serpentine, NOT bent to either side). ")
DESIGNS_V11 = {
    # A: 4回目の華奢な姿のまま首だけまっすぐに。首は長め（4回目の Shooter「首が長めで細身」）
    "A": ("swallow", "a DELICATE, SLENDER, graceful TWIN DRAGON that looks like an ELF or a FAIRY among dragons: a LONG THIN elegant "
          "neck (clearly longer than a normal dragon's neck), a small refined narrow head with a fine pointed muzzle, a NARROW slim "
          "chest and waist, four long thin delicate legs with small dainty claws held close to the body. " + STRAIGHT_NECK),
    # B: 首はふつうの長さにして、体をいっそう細く軽く（細い胴・細い手足だけで華奢を出す）
    "B": ("falcon", "a very LIGHT, SLENDER, graceful TWIN DRAGON like a fairy: a medium-length thin neck (about one and a half times "
          "the head), a small narrow refined head with a fine pointed muzzle, a VERY NARROW slender chest and waist (as thin as a "
          "greyhound or a heron, much thinner than the input body), four very thin delicate legs with tiny claws tucked close to the "
          "body. Airy and weightless. " + STRAIGHT_NECK),
    # C: A に妖精らしい顔立ちを足す（頭の後ろに耳のような細く尖ったひれ一対・大きめの澄んだ目）
    "C": ("swallow", "a DELICATE, SLENDER, graceful TWIN DRAGON like a FAIRY or an ELF: a long thin elegant neck, a small refined "
          "head with a fine pointed muzzle, two LARGE clear gentle eyes, and a pair of long slender pointed ELF-EAR-like fins sweeping "
          "back from the back of the head (both the same size, thin and translucent pale gold), a NARROW slim chest and waist, four "
          "long thin delicate legs with small dainty claws held close to the body. " + STRAIGHT_NECK),
}


def main_v11(variant):
    """DT-659 6回目: 双子竜の胴を描き直して design_candidates/dragon_twin_body_<A|B|C>.png に書く（ゲームの絵は書き換えない）"""
    source, design = DESIGNS_V11[variant]
    src = Image.open(os.path.join(ASSETS, f"dragon_{source}_body.png")).convert("RGBA")   # 構図・絵柄の見本＝細身の竜の胴
    pad = int(max(src.size) * PAD_RATIO)
    canvas = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), GREEN + (255,))
    canvas.alpha_composite(src, (pad, pad))
    scale = 1024 / max(canvas.size)
    canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.LANCZOS).convert("RGB")
    prompt = FRAME["body"] + design + TWIN_COMMON + NO_TAIL + OPAQUE + " " + STYLE
    raw = generate(prompt, canvas)
    if os.environ.get("GEM_RAW_DIR"):
        raw.save(os.path.join(os.environ["GEM_RAW_DIR"], f"design_twin_body_{variant}.png"))
    out = key_green(raw)
    out = out.crop(bbox(np.array(out)[..., 3]))
    k = 320 / out.height   # 胴は高さ 320（ほかの竜種の絵と同じ決まり）
    out = out.resize((max(1, round(out.width * k)), max(1, round(out.height * k))), Image.LANCZOS)
    dest = os.path.join(ASSETS, "design_candidates", f"dragon_twin_body_{variant}.png")
    out.save(dest, optimize=True)
    alpha = np.array(out)[..., 3]
    print(dest, out.size, "alpha median", int(np.median(alpha[alpha > 40])))


def main():
    if sys.argv[1] == "--v11":   # python3 tools/gen_dragon_design.py --v11 A|B|C（DT-659 6回目。双子竜の胴）
        main_v11(sys.argv[2])
        return
    if sys.argv[1] == "--v10":   # python3 tools/gen_dragon_design.py --v10 A|B|C body|wing（DT-658 4回目）
        main_v10(sys.argv[2], sys.argv[3])
        return
    if sys.argv[1] == "--v9":   # python3 tools/gen_dragon_design.py --v9 A|B|C（DT-656 3回目の手直し）
        main_v9(sys.argv[2])
        return
    species, part = sys.argv[1:3]
    v2 = "--v2" in sys.argv   # DT-650: 2回目のデザインを assets/design_candidates/ に書く（ゲームの絵は書き換えない。見せて決まってから入れる）
    v4_edit = "--v4" in sys.argv and species in EDITS_V4 and "--v5" not in sys.argv
    v4 = "--v4" in sys.argv and species in DESIGNS_V4
    v5 = "--v5" in sys.argv and species in DESIGNS_V5   # DT-659 3回目（神秘的な姿）
    v6 = "--v6" in sys.argv and species in DESIGNS_V6   # DT-659 4回目（華奢な姿。首が長く細身）
    if "--v7" in sys.argv and species in DESIGNS_V7:   # DT-656 手直し（スカラベの姿）。組み方は v3 のまま、描写だけ替える
        DESIGNS_V3[species] = DESIGNS_V7[species]
    if "--v8" in sys.argv and part in DESIGNS_V8.get(species, {}):   # 11/29 の3竜種の手直し（DT-656・658・659）。組み方は v3
        DESIGNS_V3[species] = DESIGNS_V8[species]
        SOURCE_V3[species] = SOURCE_V8[species]
    if v6:
        v5 = True
        DESIGNS_V5[species] = DESIGNS_V6[species]
        SOURCE_V3[species] = ("swallow", "swallow")   # 細身の燕竜の胴を構図の見本に
    if v5:
        v4 = True   # 下絵と組み方は v4 と同じ（胴は尻尾の無い絵・翼は借りている翼）。描写だけ DESIGNS_V5 を使う
        DESIGNS_V4[species] = DESIGNS_V5[species]
    v3 = species in DESIGNS_V3
    if v4_edit:
        ref = os.path.join("design_candidates", f"dragon_{species}_{part}.png")   # 見せた絵を直す
    elif v4 and part == "wing":
        ref = f"dragon_{SOURCE_V3[species][1]}_wing.png"
    elif v4:
        ref = f"dragon_{SOURCE_V3[species][0]}_body.png"   # 砲塔も胴の見本（尻尾の無い絵）を絵柄の見本に
    elif v3:
        ref = f"dragon_{SOURCE_V3[species][0 if part == 'body' else 1]}_{part}.png"
    elif v2 and species in EDITS_V2:
        ref = f"dragon_{species}_{part}.png"   # いまの絵を直す
    elif v2:
        ref = f"dragon_{SOURCE_V2[part] or species}_{part}.png"
    else:
        ref = f"dragon_{SOURCE[species]}_{part}.png"
    src = Image.open(os.path.join(ASSETS, ref)).convert("RGBA")
    pad = int(max(src.size) * PAD_RATIO)
    canvas = Image.new("RGBA", (src.width + pad * 2, src.height + pad * 2), GREEN + (255,))
    canvas.alpha_composite(src, (pad, pad))
    scale = 1024 / max(canvas.size)
    canvas = canvas.resize((round(canvas.width * scale), round(canvas.height * scale)), Image.LANCZOS).convert("RGB")
    if v4_edit:
        prompt = EDITS_V4[species][part] + " Same art style. Solid flat pure green background (#00FF00), no shadow, no text."
    elif v4 and part == "turret":
        prompt = ("Use the input sprite ONLY as a reference for the art style (flat cel-shaded, thick dark ink outline). Draw "
                  + DESIGNS_V4[species][part] + OPAQUE + " " + STYLE)
    elif v4:
        tail = NO_TAIL if part == "body" and species not in TAILED_IN_BODY else ""   # 翼の描写に「尻尾なし」は要らない
        prompt = FRAME[part] + DESIGNS_V4[species][part] + tail + OPAQUE + " " + STYLE
    elif v3:
        tail = NO_TAIL if part == "body" and species not in TAILED_IN_BODY else ""
        prompt = FRAME[part] + DESIGNS_V3[species][part] + tail + OPAQUE + " " + os.environ.get("DESIGN_EXTRA", "") + STYLE
    elif v2 and species in EDITS_V2:
        prompt = EDITS_V2[species][part] + " Same art style. Solid flat pure green background (#00FF00), no shadow, no text."
    elif v2:
        prompt = FRAME[part] + DESIGNS_V2[species][part] + (NO_TAIL if part == "body" else "") + " " + STYLE
    else:
        prompt = FRAME[part] + DESIGNS[species][part] + " " + STYLE
    raw = generate(prompt, canvas)
    if os.environ.get("GEM_RAW_DIR"):
        raw.save(os.path.join(os.environ["GEM_RAW_DIR"], f"design_{species}_{part}.png"))
    out = key_green(raw)
    out = out.crop(bbox(np.array(out)[..., 3]))
    # 胴は高さ 320、翼は幅 320（砲塔は高さ 200。胴に重ねる大きさは見本ページで決める）（ほかの竜種の絵と同じ決まり。DRAGON_PART_SPRITES の bodyDrawH・wingDrawW はこの寸法が前提）
    k = (200 / out.height) if part == "turret" else 320 / (out.height if part == "body" else out.width)
    out = out.resize((max(1, round(out.width * k)), max(1, round(out.height * k))), Image.LANCZOS)
    dest_dir = os.path.join(ASSETS, "design_candidates") if v2 or v3 or v4 or v4_edit or v5 else ASSETS
    os.makedirs(dest_dir, exist_ok=True)
    dest = os.path.join(dest_dir, f"dragon_{species}_{part}.png")
    out.save(dest, optimize=True)
    alpha = np.array(out)[..., 3]
    # 胴の絵は輪郭の中が不透明であること（v3.251.0 の蛙竜の教訓。中央値が255近いか）
    print(dest, out.size, "alpha median", int(np.median(alpha[alpha > 40])))


if __name__ == "__main__":
    main()
