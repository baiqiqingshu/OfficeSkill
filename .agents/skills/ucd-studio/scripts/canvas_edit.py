"""Compile reusable layer trees and apply ordered JSON edits without file I/O."""
import json
from copy import deepcopy
from types import SimpleNamespace

from canvas_io import apply_mutations, require
from canvas_templates import CONTAINERS, compose, layers


def _name(value, field):
    require(isinstance(value, str) and value.strip(), f'{field} 应为非空字符串')
    return value


def _index(nodes):
    result = {}
    for node in layers(nodes):
        key = node['id']
        require(key not in result, f'图层 id 重复：{key}')
        result[key] = node
    return result


def _rename(root, new_id, overrides):
    """Rename a private tree in two passes so forward references also work."""
    _name(new_id, '实例 id')
    local = _index([root])
    require(isinstance(overrides, dict), '实例 overrides 应为图层 ID 到属性的映射')
    for key, props in overrides.items():
        require(key in local, f'实例覆盖项找不到图层：{key}')
        require(isinstance(props, dict) and not props.keys() & {'id', 'type', 'children', 'use'},
                f'{key}: 实例不能覆盖结构字段')
        local[key].update(deepcopy(props))
    names = {key: new_id if node is root else f'{new_id}-{key}' for key, node in local.items()}

    def link(obj, field):
        if isinstance(obj, dict) and isinstance(obj.get(field), str) and obj[field] in names:
            obj[field] = names[obj[field]]

    for key, node in local.items():
        node['id'] = names[key]
        link(node, 'tableId')
        link(node.get('visibleWhen'), 'target')
        events = node.get('events', [])
        require(isinstance(events, list), f'{key}.events 应为数组')
        for event in events:
            if isinstance(event, dict) and event.get('action') in ('open', 'close', 'setTab'):
                link(event, 'target')
    return root


def expand_fragments(source) -> dict:
    """Replace {use, id, overrides?} with ordinary nodes; definitions have one root."""
    require(isinstance(source, dict), '画布配置应为对象')
    result = deepcopy(source)
    shared = result.pop('fragments', {})
    pages = result.get('artboards', [result])
    require(isinstance(shared, dict) and isinstance(pages, list), 'fragments 应为对象，artboards 应为数组')
    count = 0

    def build(node, stack=(), depth=0):
        nonlocal count
        require(isinstance(node, dict), '片段和图层应为对象')
        require(depth <= 12, '容器最多嵌套 12 层')
        if 'use' in node:
            name = _name(node['use'], 'use')
            require(node.keys() <= {'use', 'id', 'overrides'}, '片段实例仅支持 use、id 和 overrides')
            require(name in definitions, f'未找到片段：{name}')
            require(name not in stack, f'片段循环引用：{" -> ".join((*stack, name))}')
            require(len(stack) < 32, '片段最多嵌套 32 层')
            root = build(deepcopy(definitions[name]), (*stack, name), depth)
            return _rename(root, node.get('id'), node.get('overrides', {}))
        if stack:
            count += 1
            require(count <= 10000, '片段展开超过 10000 个图层')
        if 'children' in node:
            require(isinstance(node['children'], list), 'children 应为数组')
            node['children'] = [build(child, stack, depth+1) for child in node['children']]
        return node

    for page in pages:
        require(isinstance(page, dict), '画板应为对象')
        local = page.pop('fragments', {})
        require(isinstance(local, dict), 'fragments 应为对象')
        definitions = {**shared, **local}
        insertions = page.get('insertions', {})
        require(isinstance(insertions, dict), 'insertions 应为对象')
        for group in (page.get('nodes', []), *insertions.values()):
            require(isinstance(group, list), 'nodes / insertions 项应为数组')
            group[:] = [build(node) for node in group]
    return result


def _pairs(values):
    require(isinstance(values, dict), 'set / append 应为字段路径到 JSON 值的映射')
    pairs = []
    for path, value in values.items():
        require('=' not in _name(path, '字段路径'), '字段路径不能含 =')
        pairs.append(f'{path}={json.dumps(value, ensure_ascii=False, allow_nan=False)}')
    return pairs


def _update(page, target, op):
    from canvas import edit_node

    removes = op.get('remove', [])
    require(isinstance(removes, list) and all(isinstance(p, str) and p.strip() for p in removes),
            'remove 应为字段路径数组')
    args = SimpleNamespace(node=op.get('node'), set=_pairs(op.get('set', {})),
                           append=_pairs(op.get('append', {})), remove=removes)
    require(args.set or args.append or removes, 'update 需要 set、append 或 remove')
    if target is not None:
        edit_node(page, target, args)
    else:
        updated = apply_mutations(page, args.set, args.append, removes)
        page.clear()
        page.update(updated)


def _locations(group):
    for node in group:
        yield node['id'], (group, node)
        yield from _locations(node.get('children', []))


def _structure(page, nodes, op):
    """Keep generated template layers separate from editable lists in source."""
    kind = op['op']
    groups = [page.get('nodes', []), *page.get('insertions', {}).values()]
    custom = dict(pair for group in groups for pair in _locations(group))
    if kind == 'insert':
        item = deepcopy(op.get('value'))
        _index([item])
    else:
        key = op['node']
        item = nodes[key]
        if kind == 'copy':
            item = _rename(deepcopy(item), op.get('newId'), {})
        else:
            subtree = _index([item])
            if key in custom:
                group, item = custom[key]
                group.remove(item)
            else:
                require(kind == 'delete', '不能移动模板生成的图层')
                page.setdefault('removed', []).append(key)
            if kind == 'delete':
                for name in subtree:
                    page.get('overrides', {}).pop(name, None)
                    page.get('insertions', {}).pop(name, None)
                return
            require(op.get('parent') not in subtree, '不能移入自身或后代')

    parent = op.get('parent')
    if parent is None:
        dest = page.setdefault('nodes', [])
    else:
        require(parent in nodes and nodes[parent]['type'] in CONTAINERS, f'未找到容器：{parent}')
        if parent in custom:
            dest = custom[parent][1].setdefault('children', [])
        else:
            dest = page.setdefault('insertions', {}).setdefault(parent, [])
    index = op.get('index', len(dest))
    require(type(index) is int and 0 <= index <= len(dest), 'index 超出目标数组范围')
    dest.insert(index, item)


_FIELDS = {
    'update': {'node', 'set', 'append', 'remove'},
    'insert': {'value', 'parent', 'index'},
    'delete': {'node'},
    'copy': {'node', 'newId', 'parent', 'index'},
    'move': {'node', 'parent', 'index'},
}


def batch_edit(source, operations, themes) -> dict:
    """Edit a private document. The caller validates the final result with boards."""
    from canvas import boards, select

    require(isinstance(operations, list), 'operations 应为 JSON 数组')
    result = expand_fragments(source)
    pages = boards(result, themes)
    for i, op in enumerate(operations):
        try:
            require(isinstance(op, dict), '操作应为对象')
            kind = _name(op.get('op', 'update'), 'op')
            require(kind in _FIELDS, f'未知操作：{kind}')
            extra = op.keys() - _FIELDS[kind] - {'op', 'board'}
            require(not extra, f'{kind} 不支持字段：{sorted(extra)}')
            for field in ('board', 'node', 'parent'):
                if field in op and not (field == 'parent' and op[field] is None):
                    _name(op[field], field)
            page = pages[select(result, pages, op.get('board'))][0]
            if kind == 'update' and 'node' not in op:
                _update(page, None, op)
                continue
            # Recompose without validating references between dependent operations.
            nodes = _index(compose(page)['nodes'])
            key = op.get('node')
            require(kind == 'insert' or key in nodes, f'未找到图层：{key}')
            if kind == 'update':
                _update(page, nodes[key], op)
            else:
                _structure(page, nodes, op)
        except ValueError as exc:
            raise ValueError(f'operations[{i}]: {exc}') from exc
    return result
