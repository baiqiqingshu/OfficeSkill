"""Package a data-only artboard with its offline SVG editor."""
import json
import math
import re
from pathlib import Path

from canvas_review import review_pages
from canvas_templates import CONTAINERS, bindings, compose, expand, layers
from canvas_io import apply_mutations, local_root, require

ROOT = Path(__file__).resolve().parents[1]
MARKER = '<script type="application/json" id="ucd-canvas">'
ASSETS = ROOT / 'assets'
ITEM_TYPES = {'tabs', 'sidebar', 'pagination', 'line-chart', 'bar-chart', 'tree', 'steps', 'timeline',
              'person-picker'}
TYPES = ITEM_TYPES | CONTAINERS | {'text', 'rect', 'button', 'input', 'stat', 'table', 'badge', 'field',
                      'switch', 'progress', 'date', 'select', 'search', 'upload'}


def read_json(value):
    path = local_root(value)
    require(path.stat().st_size <= 32 * 1024 * 1024, 'JSON 超过 32 MB')
    return json.loads(path.read_text(encoding='utf-8-sig'))


def extract(path):
    _, start, rest = path.read_text(encoding='utf-8-sig').partition(MARKER)
    data, end, _ = rest.partition('</script>')
    if not start or not end:
        raise ValueError('未找到 UCD SVG 画布配置，请传入画布 HTML')
    return json.loads(data)


def validate_interactions(nodes, board_ids):
    """Resolve references only after the entire composed layer tree is valid."""
    def check_tab(binding, path):
        target, index = binding.get('target'), binding.get('index')
        require(isinstance(target, str) and target in nodes and nodes[target]['type'] == 'tabs',
                f'{path}.target 应指向本板 tabs 图层：{target}')
        require(type(index) is int and 0 <= index < len(nodes[target]['items']),
                f'{path}.index 缺失或超出标签范围')

    for name, node in nodes.items():
        if node['type'] in ('search', 'select', 'pagination') and 'tableId' in node:
            target = node['tableId']
            require(isinstance(target, str) and target in nodes and nodes[target]['type'] == 'table',
                    f'{name}.tableId 应指向本板 table 图层：{target}')
            if node['type'] == 'select' and 'filterColumn' in node:
                require(node['filterColumn'] < len(nodes[target]['columns']),
                        f'{name}.filterColumn 超出表格 {target} 的列范围')
        if 'visibleWhen' in node:
            condition = node['visibleWhen']
            require(isinstance(condition, dict) and condition.keys() == {'target', 'index'},
                    f'{name}.visibleWhen 需要 target 和 index')
            check_tab(condition, f'{name}.visibleWhen')
        events = node.get('events', [])
        require(isinstance(events, list), f'{name}.events 应为数组')
        for i, event in enumerate(events):
            path = f'{name}.events[{i}]'
            require(isinstance(event, dict) and event.keys() <= {'on', 'action', 'target', 'index', 'part'},
                    f'{path} 应为有效的事件对象')
            require(event.get('on') == 'click', f'{path}.on 仅支持 click')
            action, target = event.get('action'), event.get('target')
            require(action in ('navigate', 'open', 'close', 'setTab', 'back'), f'{path}.action 不支持：{action}')
            if 'part' in event:
                require(type(event['part']) is int and event['part'] >= 0, f'{path}.part 应为非负整数')
            require(action == 'setTab' or 'index' not in event, f'{path}.index 仅适用于 setTab')
            if action == 'back':
                require('target' not in event, f'{path}.back 不接受 target')
            elif action == 'navigate':
                require(isinstance(target, str) and target in board_ids, f'{path}.target 画板不存在：{target}')
            elif action == 'setTab':
                check_tab(event, path)
            else:
                require(isinstance(target, str) and target in nodes and nodes[target]['type'] in ('modal', 'drawer'),
                        f'{path}.target 应指向本板 modal 或 drawer：{target}')


def validate(spec, themes, board_ids=()):
    check = require
    check(isinstance(spec, dict) and isinstance(spec.get('nodes'), list), '需要 nodes 数组')
    check(isinstance(spec.get('title', ''), str) and spec.get('style', 'ocean') in themes, '标题或主题不正确')
    layout = spec.get('layout', {})
    check(isinstance(layout, dict), 'layout 必须是对象')
    for key in ('padding', 'gap'):
        value = layout.get(key, 0)
        check(type(value) is int and 0 <= value <= 16384, f'layout.{key} 应为非负整数')
    sidebar = 0
    nodes = {}
    for i, node in enumerate([spec, *layers(spec['nodes'])]):
        check(isinstance(node, dict), f'节点 {i} 应为对象')
        for key in ('width', 'height', 'x', 'y', 'size', 'radius', 'minWidth', 'grow'):
            if key in node:
                low = 0 if key in ('x', 'y', 'radius') else 1
                check(type(node[key]) is int and low <= node[key] <= 16384, f'节点 {i} 的 {key} 超出范围')
        for key in ('fill', 'color'):
            if key in node:
                check(re.fullmatch('#[0-9a-fA-F]{6}', str(node[key])), f'{key} 应为 #rrggbb')
        if not i:
            continue
        name = node.get('id')
        check(isinstance(name, str) and name.strip() and name not in nodes, f'节点 {i} 缺少或重复 id')
        nodes[name] = node
        kind = node.get('type')
        check(isinstance(kind, str) and kind in TYPES, f'{name}: 未知类型 {kind}')
        check(isinstance(node.get('text', ''), str), f'{name}: text 应为字符串')
        check(isinstance(node.get('floating', False), bool), f'{name}: floating 应为布尔值')
        if kind in ('modal', 'drawer'):
            check(isinstance(node.get('mask', False), bool), f'{name}: mask 应为布尔值')
            for key in ('value', 'action', 'cancel'):
                check(isinstance(node.get(key, ''), str), f'{name}: {key} 应为字符串')
        if kind == 'upload':
            check(isinstance(node.get('value', ''), str), f'{name}: value 应为字符串')
        if kind in CONTAINERS:
            for key in ('padding', 'gap', 'columns', 'minCell'):
                if key in node:
                    low = 0 if key in ('padding', 'gap') else 1
                    check(type(node[key]) is int and low <= node[key] <= 16384, f'{name}: {key} 超出范围')
        if kind == 'field':
            check(isinstance(node.get('value'), (str, float, int)), f'{name}: 需要字段值')
            check(isinstance(node.get('readonly', False), bool), f'{name}: readonly 应为布尔值')
        if kind in ('field', 'input', 'select', 'date'):
            options = node.get('options', [])
            check(isinstance(options, list) and all(isinstance(v, str) for v in options),
                  f'{name}: options 应为字符串数组')
            check(isinstance(node.get('required', False), bool), f'{name}: required 应为布尔值')
            check(node.get('inputType', 'text') in ('text', 'number', 'email', 'date'),
                  f'{name}: inputType 仅支持 text/number/email/date')
            for key in ('min', 'max'):
                value = node.get(key, 0)
                check(type(value) is int or (type(value) is float and math.isfinite(value)),
                      f'{name}: {key} 应为数字')
        if kind == 'button':
            check(isinstance(node.get('validate', False), bool), f'{name}: validate 应为布尔值')
        if kind == 'select' and 'filterColumn' in node:
            check(type(node['filterColumn']) is int and node['filterColumn'] >= 0,
                  f'{name}: filterColumn 应为非负整数')
        if 'row' in node:
            check(isinstance(node['row'], str) and node['row'].strip(), f'{name}: row 应为非空字符串')
        if kind == 'sidebar' and not node.get('floating'):
            check(not sidebar and 'row' not in node, '仅支持一个独立侧栏')
            sidebar = node.get('width', 196)
        if kind in ITEM_TYPES:
            items = node.get('items')
            check(isinstance(items, list) and items and all(isinstance(v, (str, int, float)) for v in items),
                  f'{name}: items 应为非空标签数组')
            active = node.get('active', 0)
            check(type(active) is int and 0 <= active < len(items), f'{name}: active 超出范围')
            if kind.endswith('-chart'):
                values = node.get('values')
                check(isinstance(values, list) and len(items) == len(values)
                      and all(type(v) in (int, float) and 0 <= v <= 1e15 for v in values),
                      f'{name}: values 需为与 items 等长的非负数数组')
                check(kind != 'line-chart' or len(items) >= 2, f'{name}: 折线图至少需要两点')
        if kind == 'progress':
            check(type(node.get('value')) in (int, float) and 0 <= node['value'] <= 100, f'{name}: value 需为 0 到 100')
        if kind == 'switch':
            check(isinstance(node.get('checked', False), bool), f'{name}: checked 应为布尔值')
        if kind == 'stat':
            check(isinstance(node.get('value'), (str, int, float)), f'{name}: 缺少 value')
        if kind == 'table':
            columns, rows = node.get('columns'), node.get('rows')
            check(isinstance(columns, list) and columns and isinstance(rows, list), f'{name}: 需要 columns 和 rows')
            badges = node.get('badges', {})
            check(isinstance(badges, dict) and all(v in ('success', 'warning', 'danger') for v in badges.values()),
                  f'{name}: badges 应为状态到 success/warning/danger 的映射')
            for key in ('linkColumn', 'actionColumn'):
                if key in node:
                    check(type(node[key]) is int and 0 <= node[key] < len(columns), f'{name}: {key} 越界')
            check(isinstance(node.get('readonly', False), bool), f'{name}: readonly 应为布尔值')
            if 'columnWidths' in node:
                widths = node['columnWidths']
                check(isinstance(widths, list) and len(widths) == len(columns)
                      and all(type(w) is int and 1 <= w <= 16384 for w in widths),
                      f'{name}: columnWidths 需与 columns 等长，每列为 1 到 16384 的整数像素')
            for key, low, high in (('pageSize', 1, 200), ('rowHeight', 26, 60)):
                if key in node:
                    check(type(node[key]) is int and low <= node[key] <= high,
                          f'{name}: {key} 应为 {low} 到 {high} 的整数')
            for row in [columns, *rows]:
                check(isinstance(row, list) and len(row) == len(columns)
                      and all(isinstance(cell, (str, int, float)) for cell in row), f'{name}: 请检查表格列数和内容')
        if kind in ('tree', 'table') and 'levels' in node:
            key = 'items' if kind == 'tree' else 'rows'
            levels = node['levels']
            check(isinstance(levels, list) and len(levels) == len(node[key])
                  and all(type(v) is int and 0 <= v <= 12 for v in levels) and (not levels or levels[0] == 0)
                  and all(b <= a+1 for a, b in zip(levels, levels[1:])),
                  f'{name}: levels 需与 {key} 等长，从 0 开始且每项最多加深一级')
    if sidebar or layout:
        check(sidebar + 2*layout.get('padding', 32) < spec.get('width', 960), '侧栏或边距过宽')
    validate_interactions(nodes, board_ids)


def model(page):
    if 'template' not in page:
        return None
    base = expand({**page, 'nodes': []})
    base['bindings'] = bindings(page)
    for n in layers(base['nodes']):
        for key in base['bindings'].get(n['id'], {}):
            n.pop(key, None)
    return base


def raw(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False).replace('<', r'\u003c')


def asset(name):
    return (ASSETS / name).read_text(encoding='utf-8')


def demo_template(shell, renderer, preview, palette):
    """Share the preview DOM and runtime, but never include inspector or workspace code."""
    prototype, install, _ = preview.partition('\ninstallPrototype();')
    require(install, '缺少交互预览入口')
    header = shell[:shell.index('<title>')]
    controls = shell[shell.index('/*controls*/'):shell.index('/*end-controls*/')]
    styles = shell[shell.index('#prototype{'):shell.index('#interactions{')]
    dialog = shell[shell.index('<dialog id="prototype"'):shell.index('<dialog id="png-preview"')]
    dialog = dialog.replace('id="preview-exit" autofocus>返回设计', 'id="preview-exit" hidden>')
    setup = asset('canvas-demo.js').replace('/*theme*/', raw(palette))
    return f'''{header}<title>交互演示</title>
<style>
{controls}
nav{{display:flex;align-items:center;gap:6px}}
{styles}
</style></head><body>
<button hidden id="preview"></button>
{dialog}
<script type="application/json" id="ucd-demo"><!--demo-data--></script>
<script>
{renderer}
{setup}
{prototype}{install}
$('preview').click();
</script></body></html>'''


def board_style(page, source):
    default = 'plum' if page.get('template') == 'dashboard' else 'ocean'
    return page.get('style', source.get('style', default))


COLOR_TOKENS = {
    'primary', 'primary-ink', 'link', 'action', 'soft', 'bg', 'sidebar', 'navActive',
    'surface', 'surface-2', 'ink', 'muted', 'border', 'line-strong', 'ring',
    'success', 'success-soft', 'warning', 'warning-soft', 'danger', 'danger-soft',
}


def merge_themes(source, themes):
    """Rebuild custom entries after edits without modifying the shared built-ins."""
    require(isinstance(source, dict), '画布配置应为对象')
    custom = source.get('customStyles', {})
    require(isinstance(custom, dict), 'customStyles 应为对象')
    builtin = {k: v for k, v in themes.items() if not v.get('custom')}
    result = builtin.copy()
    for name, definition in custom.items():
        require(isinstance(name, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', name)
                and name not in builtin and name not in {'constructor', 'prototype', 'toString', 'valueOf'},
                f'自定义主题名无效或重复：{name}')
        require(isinstance(definition, dict), f'customStyles.{name} 应为对象')
        base = definition.get('base', 'ocean')
        require(isinstance(base, str) and base in builtin, f'{name}.base 需为内置主题')
        tokens = builtin[base]['tokens'].copy()
        for key, value in definition.items():
            if key == 'base':
                continue
            valid = (key in COLOR_TOKENS and isinstance(value, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', value)
                     or key == 'radius' and isinstance(value, str) and re.fullmatch(r'[0-9]{1,2}px', value)
                     or key == 'scheme' and value in ('light', 'dark')
                     or key == 'summaryBand' and isinstance(value, bool))
            require(valid, f'customStyles.{name}.{key} 不支持或值无效')
            tokens[key] = value
        # Ocean has separate accents; a brand primary should also recolor its controls.
        if 'primary' in definition:
            for key in ('action', 'link', 'navActive'):
                if key in tokens and key not in definition:
                    tokens[key] = definition['primary']
        result[name] = {'title': name, 'tokens': tokens, 'custom': True}
    return result


def board_number(page, index):
    value = page.get('number', f'{index+1:02d}')
    require(type(value) in (str, int) and str(value).strip(), 'number 应为非空字符串或整数')
    return value


def document(source, themes, demo_pages=None, index=0):
    pages = source.get('artboards', [source])
    themes = merge_themes(source, themes)
    palette = {name: entry['tokens'] for name, entry in themes.items()}
    shell = asset('canvas.html')
    renderer = asset('canvas-table.js') + '\n' + asset('canvas-render.js')
    preview = asset('canvas-preview.js')
    demo = demo_template(shell, renderer, preview, palette)
    if demo_pages is not None:
        data = [{'id': page.get('id') or f'artboard-{i}',
                 'number': board_number(page, i-1),
                 'title': spec.get('title') or f'画板 {i}',
                 'style': board_style(page, source), 'data': spec,
                 **({'meta': page['meta']} if 'meta' in page else {})}
                for i, (page, spec) in enumerate(demo_pages, 1)]
        payload = {'boards': data, 'initialIndex': index}
        if 'meta' in source:
            payload['meta'] = source['meta']
        return demo.replace('<!--demo-data-->', raw(payload), 1)
    inserts = {'/*theme*/': raw(palette), "'/*demo*/'": raw(demo),
               '/*model*/': 'JSON.parse(' + raw(raw([model(p) for p in pages])) + ')'}
    editor = re.sub('|'.join(map(re.escape, inserts)), lambda m: inserts[m[0]], asset('canvas.js'))
    code = '\n'.join((renderer, asset('canvas-model.js'), asset('canvas-components.js'), editor, preview))
    parts = {'/*runtime*/': code, '<!--spec-->': raw(source)}
    return re.sub(r'/\*runtime\*/|<!--spec-->', lambda m: parts[m[0]], shell)


def prepare(source, themes, board_ids=()):
    require(isinstance(source, dict), '画布配置应为对象')
    spec = compose(source)
    validate(spec, themes, board_ids)
    return spec


def boards(source, themes):
    themes = merge_themes(source, themes)
    require(isinstance(source.get('meta', {}), dict), 'meta 应为对象')
    multiple = 'artboards' in source
    pages = source.get('artboards', [source])
    require(isinstance(pages, list) and pages, 'artboards 应为非空数组')
    names = set()
    if multiple:
        require(not {'nodes', 'template'} & source.keys(), '工作区请将页面配置放进 artboards')
        require(isinstance(source.get('title', ''), str) and source.get('style', 'ocean') in themes, '标题或主题不正确')
        for page in pages:
            require(isinstance(page, dict) and 'artboards' not in page, '画板应为单页对象')
            require('customStyles' not in page, 'customStyles 只能配置在工作区根对象')
            require(isinstance(page.get('meta', {}), dict), '画板 meta 应为对象')
            key = page.get('id')
            require(isinstance(key, str) and key.strip() and key not in names, '画板 id 缺失或重复')
            names.add(key)
        active = source.get('activeArtboard', pages[0]['id'])
        require(isinstance(active, str) and active in names, 'activeArtboard 指向的画板不存在')
    for i, page in enumerate(pages):
        board_number(page, i)
    return [(page, prepare(page, themes, names)) for page in pages]


def select(source, pages, board):
    if board is None:
        if 'artboards' not in source:
            return 0
        board = source.get('activeArtboard', pages[0][0]['id'])
    index = next((i for i, (page, _) in enumerate(pages) if page.get('id') == board), None)
    require(index is not None, f'未找到画板：{board}')
    return index


def edit_node(page, target, args):
    updated = apply_mutations(target, args.set, args.append, args.remove)
    if 'template' not in page:
        target.clear()
        target.update(updated)
        return
    custom = [page.get('nodes', []), *page.get('insertions', {}).values()]
    original = next((n for group in custom for n in layers(group) if n['id'] == args.node), None)
    overrides = page.get('overrides', {})
    if original is not None:
        for n in layers([target]):
            overrides.pop(n['id'], None)
        original.clear()
        original.update(updated)
        return
    original = next(n for n in layers(expand({**page, 'nodes': []})['nodes']) if n['id'] == args.node)
    require(all(target.get(k) == updated.get(k) for k in ('id', 'type', 'children')), '模板结构请从根配置修改')
    edits = {k: v for k, v in updated.items() if k != 'children' and (k not in original or v != original[k])}
    for key, path in bindings(page).get(args.node, {}).items():
        if key in edits:
            page[path] = edits.pop(key)
    if edits:
        page.setdefault('overrides', {})[args.node] = edits
    else:
        overrides.pop(args.node, None)


def run(source, args):
    from canvas_edit import expand_fragments

    demo = getattr(args, 'demo', False)
    batch = getattr(args, 'batch', None)
    delivery = getattr(args, 'deliver', None)
    diff = getattr(args, 'diff', None)
    single = getattr(args, 'single', False)
    workspace = getattr(args, 'workspace', False)
    overwrite = getattr(args, 'overwrite', False)
    edits = args.set or args.append or args.remove
    modified = bool(edits) or batch is not None
    html_output = args.out and Path(args.out).suffix.lower() == '.html'
    require(not (single and workspace), '--single 与 --workspace 不能同时使用')
    require(not (single or workspace) or (html_output and delivery is None),
            '--single 或 --workspace 需指定 --out 文件.html，不能与 --deliver 同用')
    require(not demo or html_output, '--demo 需指定 --out 文件.html')
    require(not overwrite or args.out, '--overwrite 需指定 --out')
    require(not modified or args.out or delivery, '修改画布需指定 --out 或 --deliver')
    builtin = json.loads((ROOT / 'data/styles.json').read_text(encoding='utf-8'))
    source = expand_fragments(source)
    themes = merge_themes(source, builtin)
    if batch is not None:
        from canvas_edit import batch_edit
        operations = read_json(batch)
        require(isinstance(operations, list), '--batch 需要 JSON 数组')
        source = batch_edit(source, operations, themes)
        themes = merge_themes(source, builtin)
    pages = boards(source, themes)
    index = select(source, pages, args.board)
    page, spec = pages[index]
    target = spec
    if args.node is not None:
        target = next((n for n in layers(spec['nodes']) if n['id'] == args.node), None)
        require(target is not None, f'未找到图层：{args.node}')
    if edits:
        if args.node is not None:
            edit_node(page, target, args)
        elif args.board is not None and 'artboards' in source:
            source['artboards'][index] = apply_mutations(page, args.set, args.append, args.remove)
        else:
            source = apply_mutations(source, args.set, args.append, args.remove)
        themes = merge_themes(source, builtin)
        pages = boards(source, themes)
        index = select(source, pages, None) if args.board is None else min(index, len(pages)-1)
        page, spec = pages[index]
    multiple = 'artboards' in source
    # Validate the entire workspace above, then report on the exact document being exported.
    if multiple and html_output and (single or (args.board is not None and not modified and not workspace)):
        from canvas_delivery import single_board
        source = single_board(source, pages, index)
        pages = boards(source, themes)
        index = 0
        page, spec = pages[index]
    elif multiple and args.board is not None and (args.out or delivery):
        source['activeArtboard'] = page['id']
    nodes = list(layers(spec['nodes']))
    report = {}
    if diff is not None:
        from canvas_history import diff_sources
        old_path = local_root(diff)
        old = extract(old_path) if old_path.suffix.lower() in ('.html', '.htm') else read_json(old_path)
        report['diff'] = diff_sources(expand_fragments(old), source)
    check_layout = getattr(args, 'check', False) or delivery
    if check_layout:
        from canvas_check import check_pages
        report['issues'] = check_pages(source, pages, themes)
    if check_layout or getattr(args, 'review', False):
        report.setdefault('issues', []).extend(review_pages(pages, index))
    if delivery:
        from canvas_delivery import deliver
        return {**deliver(local_root(delivery), source, pages, themes, index, report['issues']), **report}
    if not args.out:
        if report:
            return {'ok': True, **report}
        start = args.offset
        require(start >= 0, '--offset 不能为负')
        if args.node is None:
            result = {'title': spec.get('title', page['id'] if multiple else None),
                      'number': board_number(page, index),
                      'meta': (source if args.board is None else page).get('meta', {}),
                      'total': len(nodes), 'offset': start,
                      'nodes': [{k: n[k] for k in ('id', 'type', 'text') if k in n}
                                for n in nodes[start:start+30]]}
            if multiple and args.board is None:
                result['artboards'] = [{'id': p['id'], 'title': s.get('title', p['id']),
                                        'number': board_number(p, i), 'meta': p.get('meta', {}),
                                        'total': sum(1 for _ in layers(s['nodes']))}
                                       for i, (p, s) in enumerate(pages)]
                result['activeArtboard'] = page['id']
            return result
        if target['type'] == 'table':
            result = {**target, 'totalRows': len(target['rows']), 'offset': start,
                      'rows': target['rows'][start:start+10]}
            if 'levels' in target:
                result['levels'] = target['levels'][start:start+10]
            return result
        if target['type'] in CONTAINERS:
            children = target.get('children', [])
            return {**target, 'children': [child['id'] for child in children[start:start+30]],
                    'totalChildren': len(children)}
        return target

    path = local_root(args.out)
    suffix = path.suffix.lower()
    require(suffix in ('.html', '.json', '.svg'), '输出应为 .html、.json 或 .svg')
    if suffix == '.html':
        data = document(source, themes, pages if demo else None, index)
    elif suffix == '.svg':
        from canvas_delivery import render_svg
        data = render_svg(source, page, spec, themes)
    else:
        data = json.dumps(source, ensure_ascii=False, indent=2, allow_nan=False)
    from canvas_history import write_output
    backup = write_output(path, data.encode('utf-8'), overwrite)
    if backup:
        report['backup'] = backup
    return {'ok': True, 'out': str(path), 'nodes': len(nodes), **report}
