"""只读查询本地图标库，按完整 ID 导出 SVG。"""

import argparse
import json
import sqlite3
import sys
from contextlib import closing
from difflib import SequenceMatcher
from pathlib import Path


HERE = Path(__file__).resolve().parent
DATABASE = HERE.parent / "icons.sqlite"
ALIASES = HERE / "aliases.json"


def alias_targets(query: str) -> dict[str, int]:
    try:
        aliases = json.loads(ALIASES.read_text(encoding="utf-8-sig"))
    except (UnicodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"无法解析 {ALIASES}: {exc}") from exc
    if not isinstance(aliases, dict):
        raise ValueError("aliases.json 顶层应为对象")

    targets = {}
    for key, names in aliases.items():
        if not isinstance(names, list) or not all(
            isinstance(name, str) and name.strip() for name in names
        ):
            raise ValueError(f"aliases.json 中 {key!r} 的值应为名称数组")
        if key.strip().casefold() == query:
            for name in names:
                targets.setdefault(name.strip().casefold(), len(targets))
    return targets


def search(db: sqlite3.Connection, args: argparse.Namespace) -> None:
    query = args.query.strip().casefold()
    targets = alias_targets(query)
    sql = "SELECT id, name, collection FROM icons"
    params = ()
    if args.collection:
        sql += " WHERE collection = ?"
        params = (args.collection,)

    matches = []
    candidates = []
    for icon_id, name, collection in db.execute(sql, params):
        if not all(isinstance(field, str) for field in (icon_id, name, collection)):
            raise ValueError("图标库中的 id、name 和 collection 必须是文本")
        key = name.casefold()
        if query in (icon_id.casefold(), key):
            rank = (0, 0)
        elif key in targets:
            rank = (1, targets[key])
        elif key.startswith(query):
            rank = (2, len(key))
        elif query in key:
            rank = (3, len(key))
        else:
            if len(query) >= 3 and query.isascii():
                candidates.append((icon_id, name, collection))
            continue
        matches.append((rank, icon_id, name, collection))

    # 只有未命中时才纠错，避免将相似拼写的其他品牌混入结果。
    if not matches:
        for icon_id, name, collection in candidates:
            similarity = SequenceMatcher(None, query, name.casefold()).ratio()
            if similarity >= 0.7:
                matches.append(((4, -similarity), icon_id, name, collection))

    results = [
        {"id": icon_id, "name": name, "collection": collection}
        for _, icon_id, name, collection in sorted(matches)[:args.limit]
    ]
    if args.json:
        print(json.dumps(results, ensure_ascii=False))
    else:
        for icon in results:
            print(icon["id"])


def export(db: sqlite3.Connection, icon_id: str, output: Path | None) -> None:
    row = db.execute("SELECT svg FROM icons WHERE id = ?", (icon_id,)).fetchone()
    if row is None:
        raise ValueError(f"找不到图标：{icon_id}")
    svg = row[0]
    if not isinstance(svg, str) or not svg.strip():
        raise ValueError(f"图标 {icon_id} 缺少 SVG 文本")
    if output is None:
        sys.stdout.write(svg)
    else:
        with output.open("x", encoding="utf-8", newline="") as file:
            file.write(svg)


def stats(db: sqlite3.Connection) -> None:
    total = 0
    for collection, count in db.execute(
        "SELECT collection, COUNT(*) FROM icons GROUP BY collection ORDER BY collection"
    ):
        print(f"{collection}: {count}")
        total += count
    print(f"total: {total}")


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", newline="")
    sys.stderr.reconfigure(encoding="utf-8", errors="backslashreplace")
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    find = commands.add_parser("search", help="按名称、ID 或别名搜索")
    find.add_argument("query", metavar="QUERY")
    find.add_argument("--collection", choices=("devicon", "lucide"), type=str.lower)
    find.add_argument("--limit", type=int, default=20, metavar="N", help="默认 20 条")
    find.add_argument("--json", action="store_true", help="输出 JSON 数组")
    save = commands.add_parser("export", help="按完整 ID 导出 SVG")
    save.add_argument("id", metavar="ID")
    save.add_argument("-o", type=Path, metavar="路径", help="写入新文件，默认输出到 stdout")
    commands.add_parser("stats", help="显示各集合数量及总数")
    args = parser.parse_args()
    if args.command == "search":
        if not args.query.strip():
            find.error("QUERY 不能为空")
        if args.limit < 1:
            find.error("--limit 必须是正整数")

    try:
        with closing(sqlite3.connect(DATABASE.as_uri() + "?mode=ro", uri=True)) as db:
            if args.command == "search":
                search(db, args)
            elif args.command == "export":
                export(db, args.id, args.o)
            else:
                stats(db)
    except sqlite3.Error as exc:
        print(f"无法读取图标库 {DATABASE}: {exc}", file=sys.stderr)
        return 1
    except FileExistsError as exc:
        print(f"文件已存在，拒绝覆盖：{exc.filename}", file=sys.stderr)
        return 1
    except (OSError, ValueError) as exc:
        print(f"错误：{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
