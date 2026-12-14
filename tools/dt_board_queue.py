#!/usr/bin/env python3
# -----------------------------------------------------------------
# Dragon Tide 案帳の「Claude の番の一覧」（meta/queue）を作り直す（2026-12-15 Shooter と合意）。
#
#   python3 tools/dt_board_queue.py <ArtifactData の query の out_dir> <書き出す JSON>
#
# 定時チェックは、まず meta/queue の1件だけを読んで処理するものがあるかを決める（チケットを全部取って
# 見分けると往復が増えて重くなるため）。ふだんは案帳のページが、開いている間にチケットが変わるたびに書く。
# 案帳を閉じている間に Claude が動かした分を直すため、処理をした回の終わりに、司令塔が
# tickets を Claude の番の状態で query して out_dir に落とし、これで JSON を作って meta/queue に set する。
# 中身の形は案帳のページの claudeQueueItems() と同じにする（食い違うと定時チェックの判断がずれる）。
# -----------------------------------------------------------------
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

# 案帳の STATUS_DEFS で turn が "claude" の状態。古い「採用」は「実装待ち」として読む
CLAUDE_TURN = {"要修正", "実装待ち", "実装中", "手直し", "絵待ち"}
LEGACY = {"採用": "実装待ち"}


def ticket_files(out_dir: Path):
    # out_dir/<collection>/<id>.json（collection は tickets）。念のため下の階層を全部見る
    return sorted(p for p in out_dir.rglob("*.json") if p.is_file())


def item_of(doc: dict):
    data = doc.get("data", doc) if isinstance(doc.get("data"), dict) else doc
    status = LEGACY.get(data.get("status"), data.get("status"))
    if status not in CLAUDE_TURN:
        return None
    thread = data.get("thread") if isinstance(data.get("thread"), list) else []
    last = thread[-1] if thread and isinstance(thread[-1], dict) else {}
    item = {"status": status, "statusAt": str(data.get("statusAt") or ""), "lastAt": str(last.get("at") or "")}
    if data.get("imageRequest"):
        item["imageRequest"] = str(data["imageRequest"])
    return item


def main():
    if len(sys.argv) != 3:
        print("使い方: python3 tools/dt_board_queue.py <query の out_dir> <書き出す JSON>", file=sys.stderr)
        sys.exit(1)
    out_dir, out_file = Path(sys.argv[1]), Path(sys.argv[2])
    items = {}
    for path in ticket_files(out_dir):
        doc = json.loads(path.read_text(encoding="utf-8"))
        item = item_of(doc)
        if item:
            items[path.stem] = item
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    out_file.write_text(json.dumps({"items": items, "count": len(items), "at": now, "by": "claude"},
                                   ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Claude の番: {len(items)}件 " + ", ".join(f"{k}({v['status']})" for k, v in sorted(items.items())))


if __name__ == "__main__":
    main()
