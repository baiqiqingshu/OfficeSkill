"""Standalone artboards and offline canvas delivery packages."""
import json
import subprocess
from copy import deepcopy
from html import escape
from urllib.parse import quote

import canvas
from canvas_io import local_root, require
from canvas_templates import layers


def single_board(source, pages, index) -> dict:
    """Keep the editable template, including overrides that mask template events."""
    page = deepcopy(pages[index][0])
    page.pop('activeArtboard', None)
    page['style'] = canvas.board_style(page, source)
    page.setdefault('number', f'{index + 1:02d}')
    if 'customStyles' in source:
        page['customStyles'] = deepcopy(source['customStyles'])
    if 'meta' in source and 'artboards' in source:
        if isinstance(source['meta'], dict) and isinstance(page.get('meta'), dict):
            page['meta'] = {**deepcopy(source['meta']), **page['meta']}
        else:
            page.setdefault('meta', deepcopy(source['meta']))

    def local_events(node):
        if 'events' in node:
            node['events'] = [e for e in node['events'] if e.get('action') not in ('navigate', 'back')]

    for node in layers(page.get('nodes', [])):
        local_events(node)
    if 'template' in page:
        for group in page.get('insertions', {}).values():
            for node in layers(group):
                local_events(node)
        for props in page.get('overrides', {}).values():
            local_events(props)
        if page['template'] == 'dashboard':
            for chart in page.get('charts', []):
                local_events(chart)
    return page


def render_svg(source, page, spec, themes) -> str:
    tokens = themes[canvas.board_style(page, source)]['tokens']
    if 'artboards' in source:
        spec = {'title': page['id'], **spec}
    try:
        proc = subprocess.run(['node', str(canvas.ASSETS / 'canvas-render.js')],
                              input=json.dumps([spec, tokens], allow_nan=False),
                              encoding='utf-8', capture_output=True)
    except FileNotFoundError:
        raise ValueError('命令行 SVG 导出需 Node.js；也可生成 HTML 后在浏览器导出') from None
    require(proc.returncode == 0, proc.stderr[:500])
    return proc.stdout


def _interaction_review(issues, board_links):
    groups = {level: [] for level in ('P1', 'P2', 'P3')}
    for issue in issues:
        if issue.get('code', '').startswith('ux-'):
            groups[issue['severity']].append(issue)

    note = '<p class="review-note">交互静态检查不等于实测，零交互提示也不代表通过。请在演示中验证关键流程。</p>'
    counts, rows = [], []
    for level, items in groups.items():
        if not items:
            continue
        counts.append(f'<span class="{level}">{level} · {len(items)}</span>')
        for item in items:
            board = board_links[item['board']]
            node = '画板级' if item['node'] is None else f'节点 <code>{escape(str(item["node"]))}</code>'
            rows.append(f'''<li>
<div><span class="{level}">{level}</span>{board}<small>{node}</small></div>
<p><b>证据：</b>{escape(item["message"])}</p>
<p><b>原则：</b>{escape(item["principle"])}</p>
<p><b>建议：</b>{escape(item["suggestion"])}</p>
</li>''')
    if not rows:
        return note
    return f'''<details>
<summary><strong>交互审查 · {len(rows)} 条提示</strong> {''.join(counts)} 问题与建议</summary>
<ul>{''.join(rows)}</ul>
</details>{note}'''


def _index(manifest):
    title = escape(manifest['title'])
    cards = []
    board_links = {}
    for board in manifest['boards']:
        label = escape(f'{board["number"]} · {board["title"]}')
        demo, clean, svg = (escape(board[key]) for key in ('demo', 'clean', 'svg'))
        board_links[board['id']] = f'<a href="{demo}">{label}</a>'
        cards.append(f'''<article>
<a href="{demo}"><img src="{svg}" alt="" loading="lazy"><h2>{label}</h2></a>
<nav><a href="{demo}">交互演示</a><a href="{clean}">纯净预览</a><a href="{svg}">SVG</a></nav>
</article>''')
    return f'''<!doctype html>
<html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
body{{margin:4vw;background:#f4f6fa;color:#192b45;font:16px/1.5 system-ui;overflow-wrap:anywhere}}
nav{{display:flex;gap:1rem;flex-wrap:wrap}}
a{{color:#2056a7}}
main{{margin-top:2rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem}}
article,details{{background:white;border-radius:12px;padding:1rem}}
details{{margin-top:1.5rem}}
summary{{cursor:pointer;color:#2056a7}}
details span{{display:inline-block;margin:.2rem;padding:.1rem .55rem;border-radius:1rem;font-size:.875rem;font-weight:600}}
.P1{{color:#a42727;background:#ffeded}}
.P2{{color:#864700;background:#fff2d9}}
.P3{{color:#2056a7;background:#eaf2ff}}
details ul{{list-style:none;margin:0;padding:0}}
details li{{margin-top:1rem;padding-top:1rem;border-top:1px solid #e2e8f0}}
details div{{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}}
details p,.review-note{{margin:.4rem 0 0}}
details small,.review-note{{color:#536681;font-size:.9rem}}
img{{width:100%;aspect-ratio:16/9;object-fit:contain;background:#f4f6fa}}
h2{{font-size:1.1rem}}
</style>
<h1>{title}</h1>
<nav><a href="demo.html">开始演示</a><a href="workspace.html">编辑工作区</a>
<a href="source.json">源 JSON</a><a href="manifest.json">交付清单 · {len(manifest['issues'])} 条校验提示</a></nav>
{_interaction_review(manifest['issues'], board_links)}
<main>{''.join(cards)}</main></html>'''


def deliver(path, source, pages, themes, index, issues) -> dict:
    root = local_root(path)
    require(not root.exists() or (root.is_dir() and not any(root.iterdir())),
            '交付目标应为新目录或空目录')
    if 'artboards' in source:
        source = {**source, 'activeArtboard': pages[index][0]['id']}

    boards = []
    for i, (page, spec) in enumerate(pages, 1):
        key = page.get('id') or f'artboard-{i}'
        demo = 'demo.html#board=' + quote(str(key), safe='')
        # Never derive a filesystem path from a user-supplied ID, number or title.
        boards.append({'id': key, 'number': page.get('number', f'{i:02d}'),
                       'title': spec.get('title') or f'画板 {i}',
                       'style': canvas.board_style(page, source), 'meta': page.get('meta', {}),
                       'demo': demo, 'clean': demo + '&clean=1', 'svg': f'svg/{i:02d}.svg'})
    manifest = {'title': source.get('title') or pages[index][1].get('title') or '画布交付',
                'meta': source.get('meta', {}), 'activeArtboard': boards[index]['id'],
                'index': 'index.html', 'demo': 'demo.html', 'workspace': 'workspace.html',
                'source': 'source.json', 'boards': boards, 'issues': issues}
    files = {'source.json': json.dumps(source, ensure_ascii=False, indent=2, allow_nan=False),
             'manifest.json': json.dumps(manifest, ensure_ascii=False, indent=2, allow_nan=False),
             'demo.html': canvas.document(source, themes, pages, index),
             'workspace.html': canvas.document(source, themes),
             'index.html': _index(manifest)}
    for board, (page, spec) in zip(boards, pages):
        files[board['svg']] = render_svg(source, page, spec, themes)

    # Render everything before writing; exclusive creation also protects against races.
    root.mkdir(parents=True, exist_ok=True)
    (root / 'svg').mkdir()
    for name, content in files.items():
        with local_root(root / name).open('xb') as output:
            output.write(content.encode('utf-8'))
    return {'ok': True, 'out': str(root), 'index': str(root / 'index.html'),
            'manifest': str(root / 'manifest.json'), 'boards': len(boards), 'issues': issues}
