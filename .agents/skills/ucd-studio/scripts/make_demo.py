"""Rebuild the bundled SVG workspaces and standalone demos using only the Python standard library."""
import argparse
import json
import sys

sys.dont_write_bytecode = True
import canvas
from canvas_io import atomic_write, local_root, require

DEMOS = {
    'index': 'workspace',
    'admin-list': 'admin-list',
    'factory-tree': 'factory-tree',
    'dashboard': 'dashboard-template',
    'form': 'form-template',
    'detail': 'detail-template',
    'engineering': 'engineering',
    'operations': 'operations',
}
STANDALONE = {'admin-list', 'operations'}


def make(out):
    out = local_root(out)
    themes = json.loads((canvas.ROOT / 'data/styles.json').read_text(encoding='utf-8'))
    pages = {}
    for name, example in DEMOS.items():
        source = canvas.ROOT / 'examples' / f'{example}.json'
        design = json.loads(source.read_text(encoding='utf-8'))
        boards = canvas.boards(design, themes)
        target = local_root(out / f'{name}.html')
        require(not target.exists() or canvas.extract(target) == design,
                f'目标包含不同的设计，请使用新的 --out 目录：{target}')
        pages[target] = canvas.document(design, themes).encode('utf-8')
        if name in STANDALONE:
            target = local_root(out / f'{name}-demo.html')
            index = canvas.select(design, boards, None)
            demo = canvas.document(design, themes, demo_pages=boards, index=index).encode('utf-8')
            require(not target.exists() or target.read_bytes() == demo,
                    f'目标演示文件内容不同，请使用新的 --out 目录：{target}')
            pages[target] = demo
    for target, data in pages.items():
        atomic_write(target, data)
    print(f'Generated {len(DEMOS)} SVG workspaces and {len(STANDALONE)} standalone demos: {out}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', default=canvas.ROOT / 'demo')
    make(parser.parse_args().out)
