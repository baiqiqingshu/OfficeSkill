"""Check validated canvas.boards() results using the SVG renderer's layout."""
import json
import subprocess


def check_pages(source, pages, themes) -> list[dict]:
    from canvas import ASSETS, board_style

    payload = [
        {'board': page.get('id') or f'artboard-{i}', 'spec': spec,
         'theme': themes[board_style(page, source)]['tokens']}
        for i, (page, spec) in enumerate(pages, 1)
    ]
    try:
        result = subprocess.run(
            ['node', str(ASSETS / 'canvas-check.cjs')],
            input=json.dumps(payload, allow_nan=False), encoding='utf-8', capture_output=True,
        )
    except OSError as exc:
        raise ValueError('画布检查无法启动 Node.js，请确认已安装且 PATH 中的 node 可执行') from exc
    if result.returncode:
        raise ValueError(f'Node.js 画布检查失败：{result.stderr[:500]}')
    try:
        return json.loads(result.stdout)
    except json.JSONDecodeError as exc:
        raise ValueError('Node.js 画布检查未返回有效的 JSON') from exc
