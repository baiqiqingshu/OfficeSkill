"""Expand compact page descriptions into ordinary UCD layers."""
from copy import deepcopy

from canvas_io import require as check

CONTAINERS = {'panel', 'grid', 'split', 'form-group', 'modal', 'drawer'}
TITLES = {'admin-list': '记录管理', 'dashboard': '数据概览', 'form': '信息填报', 'detail': '记录详情'}


def bindings(source):
    """Keep direct business data in one place, including large editable tables."""
    fields = {'heading': {'text': 'title'}, 'action': {'text': 'action'}}
    if 'nav' in source:
        fields['nav'] = {'items': 'nav', 'active': 'active', 'text': 'product'}
    if source['template'] == 'admin-list':
        fields['table'] = {key: key for key in ('columns', 'rows', 'badges', 'linkColumn')}
        if not isinstance(source.get('search'), bool):
            fields['search'] = {'text': 'search'}
    return {name: {key: path for key, path in props.items()
                   if path in source and key not in source.get('overrides', {}).get(name, {})}
            for name, props in fields.items()}


def layers(nodes, depth=0):
    check(depth <= 12, '容器最多嵌套 12 层')
    check(isinstance(nodes, list), 'nodes / children 应为数组')
    for n in nodes:
        check(isinstance(n, dict) and isinstance(n.get('type'), str), '图层需要 type')
        check(isinstance(n.get('id'), str) and n['id'].strip(), '图层需要非空 id')
        check(not depth or n['type'] != 'sidebar', '侧栏仅支持画布顶层')
        yield n
        if n['type'] in CONTAINERS:
            children = n.get('children', [])
            check(isinstance(children, list) and (children or n['type'] in ('modal', 'drawer') or 'height' in n),
                  f'{n["id"]}: 容器需要 children 或固定高度')
            if children:
                yield from layers(children, depth+1)
        else:
            check('children' not in n, f'{n["id"]}: 非容器不能声明 children')


def node(name, kind, **props):
    return {'id': name, 'type': kind, **props}


def listing(source):
    columns = source.get('columns')
    rows = source.get('rows', [])
    check(isinstance(columns, list) and columns and isinstance(rows, list), 'admin-list 需要 columns，rows 应为数组')
    filters = source.get('filters', [])
    check(isinstance(filters, list) and all(isinstance(v, str) for v in filters), 'filters 应为字符串数组')
    children = []
    search = source.get('search', True)
    if search is not False and search is not None:
        children.append(node('search', 'search', text=f'搜索{columns[0]}' if search is True else search,
                             row='filters', minWidth=200, grow=2))
    for i, name in enumerate(filters):
        children.append(node(f'filter-{i+1}', 'select', text=name, row='filters', minWidth=144))
    table = node('table', 'table', columns=columns, rows=rows, badges=source.get('badges', {}), radius=9)
    if 'linkColumn' in source:
        table['linkColumn'] = source['linkColumn']
    children.append(table)
    total = source.get('total', len(rows))
    check(type(total) is int and total >= len(rows), 'total 不能小于已展示行数')
    if rows:
        count = (total+len(rows)-1)//len(rows)
        pages = list(range(1, min(5, count)+1))
        if count > 5:
            pages.extend(['...', count])
        children.append(node('pages', 'pagination', text=f'共 {total} 条，每页 {len(rows)} 条', items=pages, size=13))
    return node('list', 'panel', children=children)


def sections(source, readonly):
    groups = source.get('sections', {'基本信息': source.get('fields')})
    check(isinstance(groups, dict) and groups, '请提供 fields 或 sections')
    for i, (title, fields) in enumerate(groups.items(), 1):
        check(isinstance(fields, dict) and fields, f'{title}: 需要字段名到值的映射')
        children = []
        for j, (name, value) in enumerate(fields.items(), 1):
            check(isinstance(value, (str, int, float)), f'{name}: 请输入文字或数字')
            children.append(node(f'field-{i}-{j}', 'field', text=name, value=value, readonly=readonly))
        # Trade two pixels of header gap for a stronger section title.
        yield node(f'section-{i}', 'form-group', text=title, columns=source.get('formColumns', 2),
                   size=16, gap=14, minCell=220, children=children)


def expand(source):
    kind = source.get('template')
    if kind is None:
        return source
    check(isinstance(kind, str) and kind in TITLES, 'template 可选：' + ', '.join(TITLES))
    title = source.get('title', TITLES[kind])
    nodes = []
    if 'nav' in source:
        nodes.append(node('nav', 'sidebar', text=source.get('product', title), items=source['nav'],
                          active=source.get('active', 0)))
    nodes.append(node('heading', 'text', text=title, row='header', size=26))
    action = source.get('action', {'admin-list': '新增', 'form': '提交', 'detail': '编辑'}.get(kind))
    if action is not False and action is not None:
        nodes.append(node('action', 'button', text=action, row='header', width=116, radius=9))
    stats = source.get('stats', {})
    check(isinstance(stats, dict), 'stats 应为指标名到值的映射')
    if stats:
        cards = [node(f'stat-{i}', 'stat', text=k, value=v, radius=12) for i, (k, v) in enumerate(stats.items(), 1)]
        nodes.append(node('metrics', 'grid', columns=min(len(cards), 4), minCell=180, children=cards))
    if kind == 'admin-list':
        nodes.append(listing(source))
    elif kind == 'dashboard':
        charts = source.get('charts', [])
        check(isinstance(charts, list) and (charts or stats), 'dashboard 需要 stats 或 charts')
        children = []
        for i, chart in enumerate(charts, 1):
            check(isinstance(chart, dict) and chart.get('type', 'line') in ('line', 'bar'), 'charts 类型为 line 或 bar')
            values = chart.get('data')
            check(isinstance(values, dict), '图表 data 需要标签到数值的映射')
            children.append(node(f'chart-{i}', chart.get('type', 'line')+'-chart',
                                 text=chart.get('title', ''), items=list(values), values=list(values.values()),
                                 grow=chart.get('grow', 1), minWidth=300,
                                 **{k: deepcopy(chart[k]) for k in ('events', 'visibleWhen') if k in chart}))
        if children:
            nodes.append(node('charts', 'split', children=children))
    else:
        nodes.extend(sections(source, kind == 'detail'))
    extra = source.get('nodes', [])
    check(isinstance(extra, list), 'nodes 应为数组')
    return {'title': title, 'width': source.get('width', 1200), 'nodes': nodes+deepcopy(extra),
            **{k: source[k] for k in ('style', 'height', 'layout', 'fill') if k in source}}


def compose(source):
    """Expand a page and replay the structural and property edits kept beside its template."""
    if 'template' not in source:
        return expand(source)
    extra = source.get('nodes', [])
    overrides = source.get('overrides', {})
    removed = source.get('removed', [])
    insertions = source.get('insertions', {})
    check(isinstance(extra, list), 'nodes 应为数组')
    check(isinstance(overrides, dict), 'overrides 应为图层 ID 到属性的映射')
    check(isinstance(removed, list) and all(isinstance(v, str) for v in removed), 'removed 应为图层 ID 数组')
    check(isinstance(insertions, dict) and all(isinstance(v, list) for v in insertions.values()),
          'insertions 应为容器 ID 到图层数组的映射')
    spec = deepcopy(expand({**source, 'nodes': []}))
    extra, insertions = deepcopy(extra), deepcopy(insertions)
    by_id = {n['id']: n for n in layers(spec['nodes'])}
    generated = set(by_id)
    for name in removed:
        check(name in generated, f'删除项找不到模板图层：{name}')
    for name in insertions:
        check(name in generated and by_id[name]['type'] in CONTAINERS, f'插入目标不是模板容器：{name}')
    for group in (extra, *insertions.values()):
        for n in layers(group):
            check(n['id'] not in by_id, f'图层 id 重复：{n["id"]}')
            by_id[n['id']] = n
    for name, props in overrides.items():
        check(name in by_id, f'覆盖项找不到图层：{name}')
        check(isinstance(props, dict) and not {'id', 'type', 'children'} & props.keys(),
              f'{name}: 不能覆盖结构字段')
        by_id[name].update(props)

    def assemble(group):
        group[:] = [n for n in group if n['id'] not in removed]
        for n in group:
            if n['id'] in generated:
                if 'children' in n:
                    assemble(n['children'])
                if n['id'] in insertions:
                    n.setdefault('children', []).extend(insertions[n['id']])

    assemble(spec['nodes'])
    spec['nodes'].extend(extra)
    return spec
