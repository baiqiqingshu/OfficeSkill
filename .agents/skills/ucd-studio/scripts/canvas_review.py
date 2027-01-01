"""Static interaction review of validated, composed canvas.boards() pages."""


def _layers(nodes, inherited=False):
    for node in nodes:
        parts = {event.get('part') for event in node.get('events', ())}
        # canvas-preview.js clears the part when a click bubbles to a parent.
        whole = inherited or None in parts
        yield node, parts, whole
        yield from _layers(node.get('children', ()), whole)


def _part_count(node):
    kind = node['type']
    if kind == 'table':
        return (len(node['rows']) + 1) * len(node['columns'])
    if kind == 'button':
        return 1
    if kind in ('modal', 'drawer'):
        return 4
    if kind in ('tabs', 'sidebar'):
        return len(node['items']) + (kind == 'sidebar')
    return None


def _row_numbers(rows):
    """Show up to eight runs of original row numbers, even for large tables."""
    ranges = []
    start = end = rows[0]
    for row in rows[1:]:
        if row != end + 1:
            ranges.append(str(start) if start == end else f'{start}–{end}')
            if len(ranges) == 8:
                return '、'.join(ranges) + '…'
            start = row
        end = row
    ranges.append(str(start) if start == end else f'{start}–{end}')
    return '、'.join(ranges)


def _table(node, parts, report):
    rows, columns = node['rows'], node['columns']
    for key in ('linkColumn', 'actionColumn'):
        if key not in node:
            continue
        col = node[key]
        if key == 'linkColumn' and col == node.get('actionColumn'):
            continue
        # Badges replace link styling, but never replace an action.
        badges = node.get('badges', {}) if key == 'linkColumn' else {}
        total = 0
        missing = []
        for r, row in enumerate(rows, 1):
            text = str(row[col])
            if not text.strip() or text in badges:
                continue
            total += 1
            # Source row, not the row's current position after paging/filtering.
            if r * len(columns) + col not in parts:
                missing.append(r)
        if not missing:
            continue
        first = missing[0]
        report(node, 'ux-table-unbound' if len(missing) == total else 'ux-table-partial',
               'P1', '一致性与标准',
               f'第 {col+1} 列「{columns[col]}」（{key}={col}）：共 {len(rows)} 行，'
               f'{total} 个非空操作中 {len(missing)} 个未绑定（原表第 {_row_numbers(missing)} 行），'
               '看似可点击却无响应。',
               f'按原表逐行绑定对应记录的点击目标，例如第 {first} 行 part={first * len(columns) + col}；'
               '不要把不同记录都指向同一单据。仅展示时去掉该列的链接或操作样式。')


def _dialog(node, report):
    # In preview, cancel and an unbound primary action both dismiss the layer.
    primary = [e for e in node.get('events', ()) if e.get('part') in (None, 2)]
    label = node.get('action', '')
    if (label.startswith(('确认', '提交', '保存', '批准', '通过', '驳回', '下发', '删除', '应用', '发布'))
            and all(e['action'] == 'close' and e['target'] == node['id'] for e in primary)):
        report(node, 'ux-dialog-feedback', 'P2', '系统状态可见性',
               f'「{label}」和取消一样只关闭浮层，用户可能无法判断操作是否完成。',
               '为主操作 part=2 设计可辨认的结果，如显示对应单号和处理状态；若仅展示，说明演示止点。')


def _review_board(spec, board, issues):
    def report(node, code, severity, principle, message, suggestion):
        issues.append(dict(board=board, node=node['id'], code=code, severity=severity,
                           principle=principle, message=message, suggestion=suggestion))

    layers = list(_layers(spec['nodes']))
    has_table = any(n['type'] == 'table' for n, _, _ in layers)
    validates = any(n['type'] == 'button' and n.get('validate') for n, _, _ in layers)
    targets = set()
    for node, parts, whole in layers:
        kind = node['type']
        label = node.get('text') or node['id']
        count = _part_count(node)
        stopped = set()
        for i, event in enumerate(node.get('events', ())):
            part = event.get('part')
            if count is not None and part is not None and part >= count:
                report(node, 'ux-invalid-part', 'P1', '错误预防',
                       f'events[{i}].part={part} 超出区域范围 0–{count-1}，点击无法触发该动作。',
                       '改绑实际点击区域；表格用原表数据行号（从 1 起）× 列数 + 列下标（从 0 起）。'
                       if kind == 'table' else '核对点击区域编号，改绑到存在的区域。')
                continue
            # Cancel always dismisses. navigate/back return before later actions.
            if kind in ('modal', 'drawer') and part == 3:
                if event['action'] != 'close' or event['target'] != node['id']:
                    report(node, 'ux-cancel-ignored', 'P1', '用户控制与自由',
                           f'取消按钮只关闭当前浮层，不会执行 events[{i}] 的 {event["action"]} 动作。',
                           '保留取消退出；把其他动作移到独立按钮，避免用户误解退出的后果。')
                continue
            if part in stopped or None in stopped:
                continue
            if event['action'] == 'navigate':
                targets.add(event['target'])
            if event['action'] in ('navigate', 'back'):
                stopped.add(part)

        if kind == 'table' and not whole:
            _table(node, parts, report)
        elif kind in ('modal', 'drawer'):
            _dialog(node, report)
        elif kind == 'button' and not (whole or parts or node.get('validate')):
            report(node, 'ux-button-unbound', 'P1', '系统状态可见性',
                   f'按钮「{label}」没有点击事件、祖先整层事件或校验动作，点击后没有反馈。',
                   '绑定符合按钮文案的点击动作；若仅用于校验，设置 validate:true。')
        elif (has_table and not (whole or parts or node.get('tableId'))
              and (kind in ('search', 'pagination') or
                   kind == 'select' and ('filterColumn' in node or node.get('row') == 'filters'))):
            report(node, 'ux-table-control-unbound', 'P2', '系统状态可见性',
                   f'同板有表格，但 {kind}「{label}」未设置 tableId，不能自动更新表格结果。',
                   '若用于表格，设置 tableId 指向本板目标表格；下拉筛选再核对 filterColumn。')
        if (not validates and kind in ('field', 'input', 'select', 'date', 'switch')
                and node.get('required') is True and not (node.get('readonly') or node.get('tableId'))):
            report(node, 'ux-required-unvalidated', 'P2', '错误预防',
                   f'「{label}」标为必填，但本板没有 validate:true 按钮，漏填时可能直接进入下一步。',
                   '在同一表单可见的提交按钮上设置 validate:true，留空后点击提交并核对错误提示。')
    return targets


def review_pages(pages, index) -> list[dict]:
    """Check all boards; start navigation reachability at the selected board."""
    issues = []
    graph = {}
    for i, (page, spec) in enumerate(pages, 1):
        board = page.get('id') or f'artboard-{i}'
        graph[board] = _review_board(spec, board, issues)
    if not any(targets - {board} for board, targets in graph.items()):
        return issues

    entry = pages[index][0]['id']
    seen = {entry}
    pending = [entry]
    while pending:
        for target in graph[pending.pop()] - seen:
            seen.add(target)
            pending.append(target)
    for board in graph:
        if board not in seen:
            issues.append(dict(board=board, node=None, code='ux-board-unreachable', severity='P2',
                               principle='用户控制与自由',
                               message=f'从入口「{entry}」沿 navigate 无法到达「{board}」，用户可能漏掉此页。',
                               suggestion='若属于主流程，从已可达画板增加指向此板的导航，并从入口复测。'))
    return issues
