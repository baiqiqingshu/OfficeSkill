#!/usr/bin/env python3
"""Create, inspect and edit offline UCD SVG artboards."""
import argparse
import json
import sys

sys.dont_write_bytecode = True
import canvas
from canvas_io import local_root, require


def load_spec(source):
    if source == '-':
        return json.loads(sys.stdin.buffer.read().decode('utf-8-sig'))
    if source.lstrip().startswith('{'):
        return json.loads(source)
    path = local_root(source)
    require(path.stat().st_size <= 1024 * 1024, 'JSON 超过 1 MB')
    return json.loads(path.read_text(encoding='utf-8-sig'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('canvas',help='生成 SVG 设计工作区或从工作区提取 JSON')
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument('--from-spec',help='画布 JSON 文件、内联 JSON 或 -')
    source.add_argument('--html',help='从画布 HTML 提取配置')
    p.add_argument('--out',help='新文件 .html / .json / .svg；省略时查看摘要或指定图层')
    p.add_argument('--node',help='按 id 查看或修改图层')
    p.add_argument('--board', help='按画板 id 查询、编辑或导出当前页')
    p.add_argument('--set',action='append',default=[],help='字段路径=值；可重复')
    p.add_argument('--append',action='append',default=[])
    p.add_argument('--remove',action='append',default=[])
    p.add_argument('--offset',type=int,default=0,help='摘要起始图层或表格起始行')
    args = parser.parse_args()
    spec = canvas.extract(local_root(args.html)) if args.html else load_spec(args.from_spec)
    print(json.dumps(canvas.run(spec, args), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
