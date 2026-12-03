"""Dragon Tide: ChatGPT に頼んだ絵（依頼票）の受け取りと仕上げ（DT-688）。

  python3 tools/finish_sprite_requests.py                 # 依頼票と、届いた絵の一覧（origin を fetch して全ブランチを見る）
  python3 tools/finish_sprite_requests.py finish [DT-xxx ...] [--no-fetch]   # 届いた絵を仕上げて assets/ に置く

流れ（くわしくは docs/process/dragon-tide-tools.md の「ChatGPT に絵を頼む」）:
  Claude が prototypes/dragon-tide/assets/requests/DT-xxx.md（依頼票）を置く
  → ChatGPT が絵を prototypes/dragon-tide/assets/incoming/DT-xxx/<ファイル名> にコミット（master でもブランチでもよい）
  → このスクリプトの finish が 透過（届いた絵が透過ならそのまま・緑地なら緑抜き・黒地なら明るさ抜き）
    → 余白詰め → 長辺px に縮小 → assets/<ファイル名> に置き、incoming の元の絵を消し、全部済んだ依頼票を status: done にする。
仕上げは gen_sprite_cloud.py（Gemini で作る道具）と同じ関数を使う（同じ見え方の絵にそろえるため）。
"""
import sys, os, re, io, subprocess
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True  # tools/__pycache__ に追跡外のファイルを増やさないため
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_sprite_cloud import key_green, key_black, trim_and_resize

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True,
                      cwd=os.path.dirname(os.path.abspath(__file__))).stdout.strip()
ASSET_DIR = "prototypes/dragon-tide/assets"
REQUEST_DIR = ASSET_DIR + "/requests"
INCOMING_DIR = ASSET_DIR + "/incoming"
# ChatGPT が png 以外で保存してきても拾う（同じ名前で拡張子だけ違う絵）
IMAGE_EXTENSIONS = (".png", ".webp", ".jpg", ".jpeg")
DEFAULT_SIZE = 128
# 「もう透過している」とみなす目安：半分より透けた画素が画面の何割あるか。
# 透過で届いた絵に緑抜きをかけると、緑っぽい部分（草・竜の鱗）まで抜けるので分けている
TRANSPARENT_PIXEL_SHARE = 0.05
# 緑地の確かめ：四隅の緑が赤青より強い量。ChatGPT が白地や模様の背景で返したときに、気づかず抜き損ねないため
GREEN_CORNER_EXCESS = 60
BLACK_CORNER_MAX = 40


def git(*args, check=True):
    result = subprocess.run(["git", *args], capture_output=True, cwd=ROOT)
    if check and result.returncode != 0:
        raise SystemExit("git " + " ".join(args) + " が失敗: " + result.stderr.decode(errors="replace"))
    return result


def parse_request(path):
    """依頼票（TEMPLATE.md の書式）を読む。見出し「## <ファイル名>」ごとに1枚"""
    text = open(path, encoding="utf-8").read()
    request_id = os.path.splitext(os.path.basename(path))[0]
    status_match = re.search(r"^- status:\s*(\S+)", text, re.M)
    images = []
    for block in re.split(r"^## ", text, flags=re.M)[1:]:
        lines = block.splitlines()
        file_name = lines[0].strip().strip("`")
        if not file_name or file_name.startswith("("):
            continue
        fields = dict(re.findall(r"^- (\w+):\s*(.*)$", block, re.M))
        images.append({
            "file": file_name,
            "size": int(fields.get("size", DEFAULT_SIZE)),
            "background": fields.get("background", "green").strip(),
            "done": fields.get("done", "").strip() == "yes",
        })
    return {"id": request_id, "path": path, "text": text,
            "status": status_match.group(1) if status_match else "?", "images": images}


def load_requests(only_ids):
    directory = os.path.join(ROOT, REQUEST_DIR)
    names = sorted(n for n in os.listdir(directory) if re.match(r"DT-\d+.*\.md$", n))
    requests = [parse_request(os.path.join(directory, n)) for n in names]
    return [r for r in requests if not only_ids or r["id"] in only_ids]


def remote_refs():
    """届いた絵を探すブランチ。master を先に見る（ChatGPT がブランチやプルリクエストで置くこともあるため全部見る）"""
    refs = git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin").stdout.decode().split()
    refs = [r for r in refs if r != "origin/HEAD"]
    return sorted(refs, key=lambda r: r != "origin/master")


def find_delivery(request_id, file_name, refs):
    """届いた絵の場所。作業ツリー（master を pull 済み）→ origin の各ブランチの順。(場所, 中身のbytes) か None"""
    stem = os.path.splitext(file_name)[0]
    for ext in IMAGE_EXTENSIONS:
        relative = f"{INCOMING_DIR}/{request_id}/{stem}{ext}"
        local = os.path.join(ROOT, relative)
        if os.path.exists(local):
            return ("作業ツリー", relative, open(local, "rb").read())
    for ref in refs:
        for ext in IMAGE_EXTENSIONS:
            relative = f"{INCOMING_DIR}/{request_id}/{stem}{ext}"
            shown = git("show", f"{ref}:{relative}", check=False)
            if shown.returncode == 0:
                return (ref, relative, shown.stdout)
    return None


def make_transparent(img, background):
    """届いた絵を透過にする。既に透過ならそのまま。理由のある失敗は文字列で返す"""
    alpha = np.array(img)[..., 3]
    if (alpha < 128).mean() > TRANSPARENT_PIXEL_SHARE:
        return img, "透過のまま"
    rgb = np.array(img)[..., :3].astype(np.int32)
    corner = 8
    corners = np.concatenate([rgb[:corner, :corner].reshape(-1, 3), rgb[:corner, -corner:].reshape(-1, 3),
                              rgb[-corner:, :corner].reshape(-1, 3), rgb[-corner:, -corner:].reshape(-1, 3)])
    if background == "black":
        if corners.max(axis=1).mean() > BLACK_CORNER_MAX:
            return None, "黒地の依頼なのに四隅が黒くない（描き直しを頼む）"
        return key_black(img), "黒地を抜いた"
    green_excess = (corners[:, 1] - np.maximum(corners[:, 0], corners[:, 2])).mean()
    if green_excess < GREEN_CORNER_EXCESS:
        return None, "透過でも緑一色の背景でもない（描き直しを頼む）"
    return key_green(img), "緑を抜いた"


def mark_image_done(request, file_name):
    """仕上げた絵の見出しのすぐ下に「- done: yes」を足す（ChatGPT が描き直さないように・次の回が二重に仕上げないように）"""
    heading = re.compile(r"^## `?" + re.escape(file_name) + r"`?\s*$", re.M)
    request["text"] = heading.sub(lambda m: m.group(0) + "\n- done: yes", request["text"], count=1)


def save_request(request, status):
    request["text"] = re.sub(r"^- status:\s*\S+", f"- status: {status}", request["text"], count=1, flags=re.M)
    open(request["path"], "w", encoding="utf-8").write(request["text"])


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    finishing = bool(args) and args[0] == "finish"
    only_ids = set(args[1:] if finishing else args)
    if "--no-fetch" not in flags:
        git("fetch", "origin", "--prune", "-q")
    refs = remote_refs()
    requests = load_requests(only_ids)
    if not requests:
        print("依頼票がありません（" + REQUEST_DIR + "）")
        return
    for request in requests:
        print(f"{request['id']}  status: {request['status']}  （{len(request['images'])}枚）")
        if request["status"] == "done" and not only_ids:
            continue
        finished = 0
        for image in request["images"]:
            if image["done"]:
                print(f"  - {image['file']}: 済み")
                continue
            delivery = find_delivery(request["id"], image["file"], refs)
            target = os.path.join(ROOT, ASSET_DIR, image["file"])
            if delivery is None:
                print(f"  - {image['file']}: まだ届いていない")
                continue
            where, relative, data = delivery
            if not finishing:
                print(f"  - {image['file']}: 届いている（{where}: {relative}）")
                continue
            img = Image.open(io.BytesIO(data)).convert("RGBA")
            keyed, note = make_transparent(img, image["background"])
            if keyed is None:
                print(f"  - {image['file']}: 仕上げられない：{note}（{where}: {relative}）")
                continue
            result = trim_and_resize(keyed, image["size"])
            os.makedirs(os.path.dirname(target), exist_ok=True)
            result.save(target, optimize=True)
            finished += 1
            image["done"] = True
            mark_image_done(request, image["file"])
            # 元の絵は大きいので、master に置かれたものは消す（ブランチのものはそのブランチに残る）
            if where == "作業ツリー":
                os.remove(os.path.join(ROOT, relative))
            print(f"  - {image['file']}: 仕上げた（{note}・{img.size[0]}x{img.size[1]} → {result.size[0]}x{result.size[1]}・{where}）→ {ASSET_DIR}/{image['file']}")
        if finished:
            if all(i["done"] for i in request["images"]):
                save_request(request, "done")
                print(f"  → 全部そろったので {request['id']} を status: done にした")
            else:
                save_request(request, "partial")
                print("  → 一部だけ仕上げた（status: partial。残りは届いたら同じ手順で）")


if __name__ == "__main__":
    main()
