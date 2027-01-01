"""生成可离线查看的程序图标尺寸对照页。"""

import argparse
import base64
from pathlib import Path
from xml.etree import ElementTree as ET


SIZES = (16, 20, 24, 32, 48, 64, 128, 256)


class SvgBuilder(ET.TreeBuilder):
    def doctype(self, name, pubid, system):
        raise ValueError("不支持含 DOCTYPE 的 SVG")


def render(svg: bytes) -> str:
    root = ET.fromstring(svg, parser=ET.XMLParser(target=SvgBuilder()))
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        raise ValueError("输入必须是带 SVG 命名空间的 <svg> 文档")

    # 不将 SVG 标记或文件名插入页面；仅在图片上下文中加载原始字节。
    uri = "data:image/svg+xml;base64," + base64.b64encode(svg).decode("ascii")
    figures = "\n".join(
        f'<figure><img src="{uri}" width="{size}" height="{size}" alt="图标">'
        f"<figcaption>{size} px</figcaption></figure>"
        for size in SIZES
    )
    return f"""<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>程序图标尺寸对照</title>
<style>
body {{ margin: 0; font: 14px system-ui, sans-serif; }}
section {{ padding: 24px; background: #f7f9fc; color: #24334a; }}
.dark {{ background: #121722; color: #d3dcea; }}
h2 {{ font-size: 16px; margin: 0 0 20px; }}
div {{ display: flex; flex-wrap: wrap; gap: 24px; align-items: end; }}
figure {{ margin: 0; text-align: center; min-width: 44px; }}
img {{ display: block; margin: 0 auto 12px; }}
</style>
<body>
<section><h2>浅色背景</h2><div>{figures}</div></section>
<section class="dark"><h2>深色背景</h2><div>{figures}</div></section>
</body>
</html>
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="输入 SVG 文件")
    parser.add_argument("-o", "--output", type=Path, required=True, help="新建的 HTML 文件")
    args = parser.parse_args()
    try:
        page = render(args.input.read_bytes())
        with args.output.open("x", encoding="utf-8") as output:
            output.write(page)
    except FileExistsError:
        parser.error(f"输出已存在，拒绝覆盖：{args.output}")
    except (OSError, ET.ParseError, ValueError, LookupError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
