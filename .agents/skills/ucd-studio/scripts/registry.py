"""Read the offline editor's JSON catalog without executing JavaScript."""
import json
from pathlib import Path


CATALOG = Path(__file__).resolve().parents[1] / 'assets' / 'canvas-components.js'


def load_catalog():
    source = CATALOG.read_text(encoding='utf-8-sig').strip()
    prefix = 'const componentCatalog ='
    if not source.startswith(prefix) or not source.endswith(';'):
        raise ValueError('组件目录格式错误')
    entries = json.loads(source[len(prefix):-1])
    seen = set()
    for entry in entries:
        key = entry.get('key')
        if not key or key in seen:
            raise ValueError(f'组件 key 缺失或重复：{key}')
        seen.add(key)
    return entries


def search_components(query='', *, key=None, group=None, scene=None, node_type=None, include_node=False):
    terms = query.lower().split()
    items = []
    for entry in load_catalog():
        fields = ('key', 'name', 'group', 'groupEn', 'scene', 'sceneEn', 'keywords')
        item = {field: entry[field] for field in fields}
        item['type'] = entry['node']['type']
        if key and key != item['key']:
            continue
        if node_type and node_type.lower() != item['type']:
            continue
        if group and group.lower() not in (item['group'], item['groupEn']):
            continue
        if scene and scene.lower() not in (item['scene'], item['sceneEn']):
            continue
        text = ' '.join([item['key'], item['name'], item['type'], item['group'], item['groupEn'],
                         item['scene'], item['sceneEn'], *item['keywords']]).lower()
        if all(term in text for term in terms):
            if include_node or key:
                item['node'] = entry['node']
            items.append(item)
    return {'count': len(items), 'items': items}
