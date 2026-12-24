"""Local file safeguards and JSON edits shared by the SVG tools."""
import json
import os
import tempfile
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def local_root(value):
    require(not str(value).startswith(('\\\\', '//')) and '://' not in str(value), '仅支持本地磁盘目录')
    path = Path(value).absolute()
    for part in [path, *path.parents]:
        require(not part.is_symlink() and not (hasattr(part, 'is_junction') and part.is_junction()), f'工程路径不能经过链接：{part}')
    return path


def atomic_write(path, data):
    path = local_root(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, name = tempfile.mkstemp(prefix='.ucd-', dir=path.parent)
    try:
        with os.fdopen(handle, 'wb') as output:
            output.write(data)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def parse_scalar(raw):
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


def navigate_parent(root, path):
    parts = [p for p in path.strip().split('.') if p]
    require(bool(parts), f'无效字段路径：{path}')
    cursor = root
    for part in parts[:-1]:
        if isinstance(cursor, list):
            require(part.isdigit() and int(part) < len(cursor), f'数组索引不存在：{path}')
            cursor = cursor[int(part)]
        else:
            require(isinstance(cursor, dict), f'路径经过非对象值：{path}')
            cursor = cursor.setdefault(part, {})
    return cursor, parts[-1]


def apply_sets(value, pairs):
    """Set object paths and existing array indexes without replacing whole arrays."""
    result = json.loads(json.dumps(value, ensure_ascii=False))
    for pair in pairs:
        require('=' in pair, '--set 需要 path=value')
        key, raw = pair.split('=', 1)
        parsed = parse_scalar(raw)
        cursor, last = navigate_parent(result, key)
        if isinstance(cursor, list):
            require(last.isdigit() and int(last) < len(cursor), f'数组索引不存在：{key}')
            cursor[int(last)] = parsed
        else:
            require(isinstance(cursor, dict), f'路径经过非对象值：{key}')
            cursor[last] = parsed
    return result


def apply_mutations(value, sets=None, appends=None, removes=None):
    result = apply_sets(value, sets or [])
    for pair in appends or []:
        require('=' in pair, '--append 需要 path=value')
        key, raw = pair.split('=', 1)
        parsed = parse_scalar(raw)
        cursor, last = navigate_parent(result, key)
        if isinstance(cursor, list):
            require(last.isdigit() and int(last) < len(cursor), f'数组索引不存在：{key}')
            target = cursor[int(last)]
        else:
            require(isinstance(cursor, dict), f'路径经过非对象值：{key}')
            target = cursor.setdefault(last, [])
        require(isinstance(target, list), f'--append 目标不是数组：{key}')
        target.append(parsed)
    for key in removes or []:
        cursor, last = navigate_parent(result, key)
        if isinstance(cursor, list):
            if last.isdigit():
                idx = int(last)
                require(idx < len(cursor), f'数组索引不存在：{key}')
                cursor.pop(idx)
            else:
                require(last in cursor, f'数组中找不到元素：{key}')
                cursor.remove(last)
        else:
            require(isinstance(cursor, dict) and last in cursor, f'字段不存在：{key}')
            del cursor[last]
    return result
