"""Dragon Tide の絵（assets/*.png）から、ゲームが読む軽い写し（assets/webp/*.webp）を作る。

    python tools/gen_dt_webp.py          # 変わった絵だけ作り直す
    python tools/gen_dt_webp.py --all    # 全部作り直す

元の絵は PNG のまま残す（仕上げの道具はこれまでどおり PNG を読み書きする）。写しは約4分の1の大きさで、
起動のときに読む量が約24MBから約6MBになる。どの絵に写しがあるかは js/defs-webp.js に書き出し、ゲームはそれを見て
写しを読む（読めなければ PNG に戻る）。PNG を差し替えたら、この道具をもう一度動かす。
動かし忘れて古い写しが残ると、差し替える前の絵が出てしまうので、tools/check.mjs が PNG の中身の印（ハッシュ）を比べて止める。
"""
import hashlib
import json
import re
import sys
from pathlib import Path

from PIL import Image

GAME_DIR = Path(__file__).resolve().parent.parent / "prototypes" / "dragon-tide"
ASSET_DIR = GAME_DIR / "assets"
WEBP_DIR = ASSET_DIR / "webp"
MANIFEST = GAME_DIR / "js" / "defs-webp.js"
QUALITY = 90            # 絵の細かさ。ゲームでは縮めて描くので、これで元の絵と見分けがつかない
ENCODE_METHOD = 4       # 縮め方の丁寧さ（0〜6）。6 は5%軽くなるだけで、1枚に数秒かかる
KEEP_RATIO = 0.8        # 写しがこれより軽くならない絵は、写しを作らない
HASH_LENGTH = 10

HEADER = '''"use strict";

// -----------------------------------------------------------------
// Dragon Tide の絵の軽い写し（assets/webp/）の一覧。tools/gen_dt_webp.py が書き出す（手で直さない）
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------

// 絵の名前（assets/<名前>.png）→ 元の PNG の中身の印。写しの URL に付けて、絵を差し替えたときに古い写しが残らないようにする
const WEBP_IMAGES = '''


FOOTER = ''';
/** 絵の URL。軽い写しがあればそれ、無ければ元の PNG のまま */
function gameImageUrl(src) {
  const name = /^assets\\/([^/?]+)\\.png/.exec(src || "")?.[1];
  return name && WEBP_IMAGES[name] ? `assets/webp/${name}.webp?h=${WEBP_IMAGES[name]}` : src;
}
'''


def png_hash(path: Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()[:HASH_LENGTH]


def read_manifest() -> dict:
    if not MANIFEST.exists():
        return {}
    match = re.search(r"const WEBP_IMAGES = (\{.*?\});", MANIFEST.read_text(encoding="utf-8"), re.S)
    return json.loads(match.group(1)) if match else {}


def main() -> None:
    rebuild_all = "--all" in sys.argv
    WEBP_DIR.mkdir(exist_ok=True)
    before, after = read_manifest(), {}
    made, png_bytes, webp_bytes = 0, 0, 0
    for png in sorted(ASSET_DIR.glob("*.png")):
        name, digest, webp = png.stem, png_hash(png), WEBP_DIR / f"{png.stem}.webp"
        if rebuild_all or before.get(name) != digest or not webp.exists():
            with Image.open(png) as image:
                has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
                image.convert("RGBA" if has_alpha else "RGB").save(webp, format="WEBP", quality=QUALITY, method=ENCODE_METHOD, alpha_quality=100)
            made += 1
        if webp.stat().st_size > png.stat().st_size * KEEP_RATIO:
            webp.unlink()
            continue
        after[name] = digest
        png_bytes += png.stat().st_size
        webp_bytes += webp.stat().st_size
    for webp in WEBP_DIR.glob("*.webp"):   # 元の PNG が無くなった写し
        if webp.stem not in after:
            webp.unlink()
    MANIFEST.write_text(HEADER + json.dumps(after, ensure_ascii=False, indent=2) + FOOTER, encoding="utf-8", newline="\n")
    print(f"作った写し {made} 枚／全 {len(after)} 枚  PNG {png_bytes / 1e6:.1f}MB → WebP {webp_bytes / 1e6:.1f}MB")


if __name__ == "__main__":
    main()
