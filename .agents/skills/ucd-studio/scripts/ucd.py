#!/usr/bin/env python3
"""Create, inspect and edit offline UCD SVG artboards."""
import argparse
import json
import sys

sys.dont_write_bytecode = True
import canvas
from canvas_io import local_root
from registry import search_components


def load_spec(source):
    if source == '-':
        return json.loads(sys.stdin.buffer.read().decode('utf-8-sig'))
    if source.lstrip().startswith('{'):
        return json.loads(source)
    return canvas.read_json(source)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    components = sub.add_parser('components', help='离线检索画布组件')
    components.add_argument('terms', nargs='*', help='中英文关键词，多个词须全部匹配')
    components.add_argument('--query', '-q', default='', help='附加检索词')
    components.add_argument('--key', help='精确匹配唯一键并返回节点原型')
    components.add_argument('--group', help='精确匹配中英文分组')
    components.add_argument('--scene', help='精确匹配中英文场景')
    components.add_argument('--type', help='精确匹配原生节点类型')
    components.add_argument('--include-node', action='store_true', help='包含可编辑节点原型')
    p = sub.add_parser('canvas',help='生成 SVG 设计工作区或从工作区提取 JSON')
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument('--from-spec',help='画布 JSON 文件、内联 JSON 或 -')
    source.add_argument('--html',help='从画布 HTML 提取配置')
    output = p.add_mutually_exclusive_group()
    output.add_argument('--out', help='输出 .html / .json / .svg；省略时查看摘要或指定图层')
    output.add_argument('--deliver', metavar='DIR', help='检查并生成离线交付目录（需 Node.js）')
    p.add_argument('--overwrite', action='store_true', help='备份已有文件后覆盖 --out')
    p.add_argument('--demo', action='store_true', help='导出离线交互演示，不含编辑器（需 --out 文件.html）')
    p.add_argument('--node',help='按 id 查看或修改图层')
    p.add_argument('--board', '--borad', help='按画板 id 查询或编辑；未修改时 HTML 默认仅导出此板')
    scope = p.add_mutually_exclusive_group()
    scope.add_argument('--single', action='store_true', help='HTML 仅导出当前画板，即使有修改')
    scope.add_argument('--workspace', action='store_true', help='HTML 保留全部画板')
    p.add_argument('--batch', metavar='FILE', help='依次执行 JSON 数组中的编辑操作')
    p.add_argument('--review', action='store_true', help='静态审查画板交互并给出改进建议（无需 Node.js）')
    p.add_argument('--check', action='store_true', help='检查画板布局与交互，包含 --review（需 Node.js）')
    p.add_argument('--diff', metavar='FILE', help='与旧 JSON 或可编辑 HTML 比较')
    p.add_argument('--set',action='append',default=[],help='字段路径=值；可重复')
    p.add_argument('--append',action='append',default=[])
    p.add_argument('--remove',action='append',default=[])
    p.add_argument('--offset',type=int,default=0,help='摘要起始图层或表格起始行')
    args = parser.parse_args()
    if args.command == 'components':
        result = search_components(' '.join([*args.terms, args.query]), key=args.key,
                                   group=args.group, scene=args.scene, node_type=args.type,
                                   include_node=args.include_node)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return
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
