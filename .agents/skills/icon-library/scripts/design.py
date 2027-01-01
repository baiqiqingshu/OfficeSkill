"""搜索图标墙的原创案例，导出 SVG 或生成离线改稿对照页。"""

import argparse
import base64
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from preview import SIZES, SvgBuilder


STYLES = Path(__file__).resolve().parents[1] / "web" / "styles.json"


def load_styles() -> list[dict]:
    styles = json.loads(STYLES.read_text(encoding="utf-8-sig"))
    if not isinstance(styles, list):
        raise ValueError("styles.json 顶层应为数组")
    fields = ("id", "scene", "group", "name", "title", "use", "idea", "tip", "svg")
    for index, item in enumerate(styles, 1):
        if not (
            isinstance(item, dict)
            and all(isinstance(item.get(k), str) and item[k].strip() for k in fields)
            and isinstance(item.get("palette"), list)
            and all(isinstance(color, str) for color in item["palette"])
        ):
            raise ValueError(f"styles.json 第 {index} 条案例格式错误")
    return styles


def list_styles(query: str, as_json: bool) -> None:
    terms = query.casefold().split()
    matches = []
    for item in load_styles():
        del item["svg"]
        text = " ".join(str(value) for value in item.values()).casefold()
        if all(term in text for term in terms):
            matches.append(item)
    if as_json:
        print(json.dumps(matches, ensure_ascii=False, indent=2))
    elif not matches:
        print("未找到匹配的案例")
    else:
        for item in matches:
            print("{id}\t{scene} · {group}\t{use} · {title}\t{name}".format(**item))


def checked_svg(data: bytes) -> bytes:
    root = ET.fromstring(data, parser=ET.XMLParser(target=SvgBuilder()))
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        raise ValueError("输入必须是带 SVG 命名空间的 <svg> 文档")
    return data


def example(style_id: str) -> bytes:
    for item in load_styles():
        if item["id"] == style_id:
            return checked_svg(item["svg"].encode("utf-8"))
    raise ValueError(f"未找到案例 ID：{style_id}，请用 styles 查看当前图标墙。")


def compare(paths: list[Path]) -> bytes:
    if not 2 <= len(paths) <= 3:
        raise ValueError("请按 A、B、C 顺序提供 2 或 3 个 SVG 文件")
    # 文件名和 SVG 标记均不写入页面，按输入顺序标识方案。
    images = []
    for path in paths:
        data = checked_svg(path.read_bytes())
        images.append("data:image/svg+xml;base64," + base64.b64encode(data).decode("ascii"))

    labels = "ABC"[:len(images)]
    headings = "".join(f"<th>方案 {label}</th>" for label in labels)
    rows = []
    for size in SIZES:
        cells = "".join(
            f'<td><img src="{uri}" width="{size}" height="{size}" alt="方案 {label}"></td>'
            for label, uri in zip(labels, images)
        )
        rows.append(f"<tr><th>{size} px · 原色</th>{cells}</tr>")
        rows.append(f'<tr class="gray"><th>{size} px · 灰度</th>{cells}</tr>')
    table = f"<table><thead><tr><th>尺寸</th>{headings}</tr></thead><tbody>{''.join(rows)}</tbody></table>"
    return f"""<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>图标方案对照</title>
<style>
body {{ margin: 0; font: 14px system-ui, sans-serif; }}
section {{ padding: 16px; background: #f7f9fc; color: #24334a; }}
.dark {{ background: #121722; color: #d3dcea; }}
table {{ width: 100%; max-width: 1100px; margin: auto; border-spacing: 0; }}
th, td {{ padding: 10px; text-align: center; white-space: nowrap; }}
thead {{ position: sticky; top: 0; z-index: 1; background: #e2e8f0; }}
.dark thead {{ background: #24334a; }}
.gray img {{ filter: grayscale(100%); }}
.gray > * {{ border-bottom: 1px solid #8795aa55; }}
img {{ display: block; margin: auto; }}
</style>
<body>
<section><h2>浅色背景 · 按输入顺序排列</h2>{table}</section>
<section class="dark"><h2>深色背景 · 按输入顺序排列</h2>{table}</section>
</body></html>
""".encode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    styles = commands.add_parser("styles", help="列出或搜索图标墙案例")
    styles.add_argument("query", nargs="?", default="", help='场景、画法或用途，例如 "效率工具 线性"')
    styles.add_argument("--json", action="store_true", help="输出案例信息，不含 SVG")
    export = commands.add_parser("example", help="按 ID 导出原创 SVG")
    export.add_argument("id", metavar="ID")
    review = commands.add_parser("compare", help="并排对照两个或三个 SVG")
    review.add_argument("inputs", nargs="+", type=Path, metavar="SVG")
    for command in (export, review):
        command.add_argument("-o", "--output", required=True, type=Path, help="新建输出文件")
    args = parser.parse_args()
    try:
        if args.command == "styles":
            return list_styles(args.query, args.json)
        data = example(args.id) if args.command == "example" else compare(args.inputs)
        with args.output.open("xb") as output:
            output.write(data)
    except FileExistsError:
        parser.error(f"输出已存在，拒绝覆盖：{args.output}")
    except (OSError, ValueError, LookupError, ET.ParseError) as exc:
        parser.error(f"处理失败：{exc}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", newline="")
    sys.stderr.reconfigure(encoding="utf-8", errors="backslashreplace")
    main()
