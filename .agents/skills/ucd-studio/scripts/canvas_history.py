"""Structural JSON comparisons and guarded canvas output."""
import os
import shutil
import tempfile
from itertools import zip_longest
from pathlib import Path

import canvas_io


def diff_sources(old, new) -> dict:
    """Compare JSON values by key and array index, using JSON Pointer paths."""
    result = {'added': [], 'removed': [], 'changed': []}
    missing = object()

    def visit(before, after, path):
        if before is missing:
            result['added'].append({'path': path, 'new': after})
        elif after is missing:
            result['removed'].append({'path': path, 'old': before})
        elif isinstance(before, dict) and isinstance(after, dict):
            for key in sorted(before.keys() | after.keys()):
                token = key.replace('~', '~0').replace('/', '~1')
                visit(before.get(key, missing), after.get(key, missing), f'{path}/{token}')
        elif isinstance(before, list) and isinstance(after, list):
            for index, (left, right) in enumerate(zip_longest(before, after, fillvalue=missing)):
                visit(left, right, f'{path}/{index}')
        elif type(before) is not type(after) or before != after:
            result['changed'].append({'path': path, 'old': before, 'new': after})

    visit(old, new, '')
    return result


def write_output(path, data_bytes, overwrite=False) -> str | None:
    """Return the unique backup path on replacement, or None on creation."""
    path = canvas_io.local_root(path)
    if not path.exists():
        # Publish without replacing a file created concurrently after the check.
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=path.parent, prefix='.ucd-') as folder:
            staged = Path(folder) / 'output'
            canvas_io.atomic_write(staged, data_bytes)
            if os.name == 'nt':
                os.rename(staged, path)
            else:
                os.link(staged, path)
        return None

    if not overwrite:
        raise FileExistsError(f'输出文件已存在，需显式允许覆盖：{path}')
    with path.open('rb') as source:
        backup = tempfile.NamedTemporaryFile(
            dir=path.parent, prefix=f'{path.stem}.', suffix=f'.bak{path.suffix}', delete=False
        )
        try:
            with backup:
                shutil.copyfileobj(source, backup)
        except BaseException:
            Path(backup.name).unlink(missing_ok=True)
            raise

    canvas_io.atomic_write(path, data_bytes)
    return backup.name
