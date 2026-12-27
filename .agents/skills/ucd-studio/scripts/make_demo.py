"""Rebuild the bundled SVG workspaces using only the Python standard library."""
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


def make(out):
    out = local_root(out)
    themes = json.loads((canvas.ROOT / 'data/styles.json').read_text(encoding='utf-8'))
    pages = {}
    for name, example in DEMOS.items():
        source = canvas.ROOT / 'examples' / f'{example}.json'
        design = json.loads(source.read_text(encoding='utf-8'))
        canvas.boards(design, themes)
        target = local_root(out / f'{name}.html')
        require(not target.exists() or canvas.extract(target) == design,
                f'目标包含不同的设计，请使用新的 --out 目录：{target}')
        pages[target] = canvas.document(design, themes)
    for target, html in pages.items():
        atomic_write(target, html.encode('utf-8'))
    print(f'Generated {len(pages)} SVG workspaces: {out}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', default=canvas.ROOT / 'demo')
    make(parser.parse_args().out)
