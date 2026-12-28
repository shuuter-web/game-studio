"""Dragon Tide: ChatGPT に頼んだ絵（依頼票）の受け取りと仕上げ（DT-688）。

  python3 tools/finish_sprite_requests.py                 # 依頼票ごとの状態と次の番・届いた絵の一覧（origin を fetch して全ブランチを見る）
  python3 tools/finish_sprite_requests.py finish [DT-xxx ...] [--no-fetch]   # 届いた絵を仕上げて assets/ に置く（status: received）
  python3 tools/finish_sprite_requests.py done DT-xxx vX.Y.Z               # ゲームに組み込んで master に反映した（status: done）

依頼票の状態（`- status:` の1行。12/5 DT-659 で決めた。ChatGPT 側の README.md と同じ）:
  open（依頼中・ChatGPT の番）→ partial（一部届いた・ChatGPT の番）→ delivered（全部届いた・Claude の番）
  → received（Claude が仕上げて assets/ に置いた・組み込みは Claude の番）→ done（ゲームに組み込んで master に反映した・おしまい）
  作り直しは新しい依頼票 DT-xxx-2.md（`- redo-of: DT-xxx`）で頼む（incoming のフォルダを分けて、ブランチに残った古い絵を拾い直さないため）。
  状態を変えた側は、見出しの上の `- log:` に1行足す（日本時間・誰が・何をした・置いた場所）。
  ChatGPT がブランチに置くと master の依頼票は open のままなので、一覧はブランチ側の依頼票の status と、
  絵が実際に届いているかの両方から「次の番」を決める（status の書き忘れ・書き違いがあっても絵の有無で判断できるように）。

流れ（くわしくは docs/process/dragon-tide-tools.md の「ChatGPT に絵を頼む」）:
  Claude が prototypes/dragon-tide/assets/requests/DT-xxx.md（依頼票）を置く
  → ChatGPT が絵を prototypes/dragon-tide/assets/incoming/DT-xxx/<ファイル名> にコミット（master でもブランチでもよい）
  → このスクリプトの finish が 透過（届いた絵が透過ならそのまま・緑地なら緑抜き・黒地なら明るさ抜き）
    → 余白詰め → 長辺px に縮小 → assets/<ファイル名> に置き、incoming の元の絵を消し、全部済んだ依頼票を status: received にする。
  → ゲームに組み込んで master に反映したら done で status: done にする。
仕上げは gen_sprite_cloud.py（Gemini で作る道具）と同じ関数を使う（同じ見え方の絵にそろえるため）。
"""
import sys, os, re, io, subprocess, datetime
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
    header = re.split(r"^## ", text, flags=re.M)[0]
    redo_match = re.search(r"^- redo-of:\s*(\S+)", header, re.M)
    return {"id": request_id, "path": path, "text": text,
            "status": status_match.group(1) if status_match else "?", "images": images,
            "log": re.findall(r"^- log:\s*(.*)$", header, re.M),
            "redo_of": redo_match.group(1) if redo_match else None}


def parse_request_text(text, request_id):
    """ブランチ側の依頼票（ChatGPT が status・log を書き換えた版）を読む"""
    status_match = re.search(r"^- status:\s*(\S+)", text, re.M)
    header = re.split(r"^## ", text, flags=re.M)[0]
    return {"status": status_match.group(1) if status_match else "?",
            "log": re.findall(r"^- log:\s*(.*)$", header, re.M)}


def branch_versions(request, refs):
    """ChatGPT がブランチ側の依頼票に書いた進み具合（master が open・partial のまま、ブランチで partial・delivered のもの）。
    [(ブランチ, {status, log})]。Claude の作業ブランチに残った古い写しを並べないように、ChatGPT が書く状態だけを見る"""
    if request["status"] not in ("open", "partial"):
        return []
    relative = f"{REQUEST_DIR}/{request['id']}.md"
    found = []
    for ref in refs:
        if ref == "origin/master":
            continue
        shown = git("show", f"{ref}:{relative}", check=False)
        if shown.returncode != 0:
            continue
        other = parse_request_text(shown.stdout.decode("utf-8", errors="replace"), request["id"])
        if other["status"] in ("partial", "delivered") and other["status"] != request["status"]:
            found.append((ref, other))
    return found


def now_jst():
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d %H:%M JST")


def add_log(request, line):
    """見出しの上（最後の - log: の後、無ければ - requested: の後）に「- log: 日本時間 claude …」を1行足す"""
    entry = f"- log: {now_jst()} claude {line}"
    header, sep, rest = request["text"].partition("\n## ")
    lines = header.split("\n")
    anchor = max((i for i, l in enumerate(lines) if re.match(r"- (log|requested|status|ticket|redo-of):", l)), default=0)
    lines.insert(anchor + 1, entry)
    request["text"] = "\n".join(lines) + sep + rest
    request["log"].append(entry[len("- log: "):])


def next_turn(request, delivered_count, missing_count):
    """依頼票の次の番（ChatGPT／Claude／なし）と、何をするか"""
    undone = [i for i in request["images"] if not i["done"]]
    if not undone:
        if request["status"] == "done":
            return "なし", "ゲームに組み込み済み"
        return "Claude", "仕上げ済み。ゲームに組み込んで反映し、done DT-xxx vX.Y.Z を走らせる"
    if missing_count == 0:
        return "Claude", f"全部届いた（{delivered_count}枚）。finish で仕上げて組み込む"
    if delivered_count:
        return "ChatGPT", f"残り{missing_count}枚が未着（届いた{delivered_count}枚は先に finish で仕上げてよい）"
    return "ChatGPT", f"{missing_count}枚とも未着"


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


def finish_full_texture(img, size):
    """画面いっぱいの地面の模様（background: full・DT-886）：背景を抜かず余白も詰めず、真ん中を正方形に切って size px にする。
    緑抜きに通すと芝の緑まで透けるため、ほかの絵と道を分ける。透けた所があれば模様に穴が空くので断る"""
    if np.array(img)[..., 3].min() < 250:
        return None, "画面いっぱいの模様の依頼なのに透けた所がある（描き直しを頼む）"
    side = min(img.size)
    left, top = (img.width - side) // 2, (img.height - side) // 2
    return img.convert("RGB").crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS), "模様をそのまま縮めた"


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


def mark_done(request_id, version):
    """ゲームに組み込んで master に反映した依頼票を status: done にし、log に版を書く"""
    requests = load_requests({request_id})
    if not requests:
        raise SystemExit(f"依頼票 {request_id} がありません")
    request = requests[0]
    undone = [i["file"] for i in request["images"] if not i["done"]]
    if undone:
        raise SystemExit(f"{request_id} にまだ仕上げていない絵があります: {', '.join(undone)}")
    add_log(request, f"done: ゲームに組み込んで master に反映した（{version}）")
    save_request(request, "done")
    print(f"{request_id} を status: done にした（{version}）")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    if args and args[0] == "done":
        if len(args) != 3:
            raise SystemExit("使い方: python3 tools/finish_sprite_requests.py done DT-xxx vX.Y.Z")
        mark_done(args[1], args[2])
        return
    finishing = bool(args) and args[0] == "finish"
    only_ids = set(args[1:] if finishing else args)
    if "--no-fetch" not in flags:
        git("fetch", "origin", "--prune", "-q")
    refs = remote_refs()
    requests = load_requests(only_ids)
    if not requests:
        print("依頼票がありません（" + REQUEST_DIR + "）")
        return
    claude_turn = []
    for request in requests:
        redo = f"・{request['redo_of']} の作り直し" if request["redo_of"] else ""
        print(f"{request['id']}  status: {request['status']}  （{len(request['images'])}枚{redo}）")
        if request["status"] == "done" and not only_ids:
            continue
        for ref, other in branch_versions(request, refs):
            print(f"  （{ref} の依頼票では status: {other['status']}）")
            for line in other["log"]:
                if line not in request["log"]:
                    print(f"    log: {line}")
        for line in request["log"][-3:]:
            print(f"  log: {line}")
        finished = 0
        delivered_count = missing_count = 0
        for image in request["images"]:
            if image["done"]:
                print(f"  - {image['file']}: 済み")
                continue
            delivery = find_delivery(request["id"], image["file"], refs)
            target = os.path.join(ROOT, ASSET_DIR, image["file"])
            if delivery is None:
                missing_count += 1
                print(f"  - {image['file']}: まだ届いていない")
                continue
            delivered_count += 1
            where, relative, data = delivery
            if not finishing:
                print(f"  - {image['file']}: 届いている（{where}: {relative}）")
                continue
            img = Image.open(io.BytesIO(data)).convert("RGBA")
            is_full = image["background"] == "full"
            keyed, note = finish_full_texture(img, image["size"]) if is_full else make_transparent(img, image["background"])
            if keyed is None:
                print(f"  - {image['file']}: 仕上げられない：{note}（{where}: {relative}）")
                continue
            result = keyed if is_full else trim_and_resize(keyed, image["size"])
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
                add_log(request, f"received: {finished}枚を仕上げて assets/ に置いた（組み込みはこれから）")
                save_request(request, "received")
                request["status"] = "received"
                print(f"  → 全部そろったので {request['id']} を status: received にした（組み込んで反映したら done）")
            else:
                add_log(request, f"partial: {finished}枚を仕上げた（残りは ChatGPT の番）")
                save_request(request, "partial")
                request["status"] = "partial"
                print("  → 一部だけ仕上げた（status: partial。残りは届いたら同じ手順で）")
            delivered_count -= finished
        turn, what = next_turn(request, delivered_count, missing_count)
        print(f"  次の番: {turn}（{what}）")
        if turn == "Claude":
            claude_turn.append(request["id"])
    # 定時チェックの司令塔はこの1行だけ見ればよい（DT-659）
    print("Claude の番の依頼票: " + (", ".join(claude_turn) if claude_turn else "なし"))


if __name__ == "__main__":
    main()
