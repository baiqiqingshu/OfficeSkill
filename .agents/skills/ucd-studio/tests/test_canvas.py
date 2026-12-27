import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class CanvasTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.spec = json.loads((ROOT / 'examples/canvas.json').read_text(encoding='utf-8'))

    def cli(self, *args, ok=True):
        proc = subprocess.run([sys.executable, ROOT / 'scripts/ucd.py', 'canvas', *args],
                              cwd=self.base, input=json.dumps(self.spec), capture_output=True, encoding='utf-8')
        self.assertEqual(proc.returncode, 0 if ok else 1, proc.stderr)
        return json.loads(proc.stdout if ok else proc.stderr)

    def test_local_edit_roundtrip(self):
        value = '</script><script>alert(1)</script> $&'
        self.spec['nodes'][0]['text'] = value
        self.cli('--from-spec', '-', '--out', 'a.html')
        self.assertNotIn(value, (self.base / 'a.html').read_text(encoding='utf-8'))
        self.cli('--html', 'a.html', '--node', 'requests', '--set', 'rows.0.1=新设备', '--out', 'b.html')
        self.assertEqual(self.cli('--html', 'a.html', '--node', 'requests')['rows'][0][1], '实验室工作站')
        self.cli('--html', 'b.html', '--out', 'b.json')
        self.spec['nodes'][-1]['rows'][0][1] = '新设备'
        self.assertEqual(json.loads((self.base / 'b.json').read_text(encoding='utf-8')), self.spec)

    def test_demo_build_only_ships_svg_workspaces(self):
        subprocess.run([sys.executable, ROOT / 'scripts/make_demo.py', '--out', self.base],
                       check=True, capture_output=True)
        expected = {'index.html', 'dashboard.html', 'admin-list.html', 'detail.html', 'form.html', 'engineering.html'}
        self.assertEqual({p.name for p in self.base.iterdir()}, expected)
        self.assertEqual({p.name for p in (ROOT / 'demo').rglob('*.html')}, expected)
        for name in expected:
            generated = (self.base / name).read_text(encoding='utf-8')
            self.assertEqual(generated, (ROOT / 'demo' / name).read_text(encoding='utf-8'))
            self.assertIn('<svg id="board"', generated)
            self.assertGreater(self.cli('--html', name)['total'], 0)

    def test_invalid_change_preserves_source(self):
        self.cli('--from-spec', '-', '--out', 'a.html')
        before = (self.base / 'a.html').read_bytes()
        for change in ('id=heading', 'fill=url(https://example.org)', 'width=-1'):
            self.cli('--html', 'a.html', '--node', 'new', '--set', change, '--out', 'b.html', ok=False)
        self.assertFalse((self.base / 'b.html').exists())
        self.cli('--html', 'a.html', '--node', 'new', '--set', 'x=1', '--out', 'a.html', ok=False)
        self.assertEqual(before, (self.base / 'a.html').read_bytes())

    def test_invalid_layout_and_chart(self):
        self.spec = json.loads((ROOT / 'examples/purchase.json').read_text(encoding='utf-8'))
        for node, change in [('trend', 'values=[1]'), ('nav', 'active=8'), ('budget', 'value=102'),
                             ('trend', 'grow=0'), ('requests', 'linkColumn=10')]:
            with self.subTest(change=change):
                self.cli('--from-spec', '-', '--node', node, '--set', change, '--out', 'invalid.html', ok=False)
        self.cli('--from-spec', '-', '--set', 'layout.gap=-1', '--out', 'invalid.html', ok=False)
        self.assertFalse((self.base / 'invalid.html').exists())

    def test_template_edits_keep_compact_source(self):
        self.spec = json.loads((ROOT / 'examples/admin-list.json').read_text(encoding='utf-8'))
        self.cli('--from-spec', '-', '--out', 'a.html')
        self.assertEqual(self.cli('--html', 'a.html', '--node', 'list')['children'],
                         ['search', 'filter-1', 'filter-2', 'table', 'pages'])
        self.cli('--html', 'a.html', '--node', 'table', '--set', 'rows.1.1=新显示器', '--set', 'size=16',
                 '--out', 'b.html')
        self.cli('--html', 'b.html', '--set', 'width=820', '--set', 'rows.0.2=小周', '--out', 'c.html')
        self.cli('--html', 'c.html', '--out', 'c.json')
        self.spec.update(width=820, overrides={'table': {'size': 16}})
        self.spec['rows'][0][2] = '小周'
        self.spec['rows'][1][1] = '新显示器'
        self.assertEqual(json.loads((self.base / 'c.json').read_text(encoding='utf-8')), self.spec)
        self.assertEqual(self.cli('--html', 'c.html', '--node', 'table')['size'], 16)

    def test_nested_layer_lookup_and_constraints(self):
        self.spec = {'nodes': [{'id': 'p', 'type': 'panel', 'children': [
            {'id': 'g', 'type': 'grid', 'children': [{'id': 'a', 'type': 'text', 'text': '旧'}]}]}]}
        self.cli('--from-spec', '-', '--node', 'a', '--set', 'text=新', '--out', 'new.html')
        self.assertEqual(self.cli('--html', 'new.html', '--node', 'a')['text'], '新')
        for name, patch in [('a','id=p'), ('g','columns=0'), ('p','children=[]'), ('a','type=sidebar')]:
            self.cli('--from-spec', '-', '--node', name, '--set', patch, '--out', 'bad.json', ok=False)

    @unittest.skipUnless(shutil.which('node'), 'CLI SVG needs Node')
    def test_templates_reflow_inside_parent(self):
        for name in ('admin-list','dashboard-template','form-template','detail-template'):
            self.spec = json.loads((ROOT / f'examples/{name}.json').read_text(encoding='utf-8'))
            for width in (1200, 540):
                with self.subTest(name=name, width=width):
                    out = f'{name}-{width}.svg'
                    self.cli('--from-spec', '-', '--set', f'width={width}', '--out', out)
                    root = ET.parse(self.base / out).getroot()
                    for parent in [root, *root.findall('.//{*}g')]:
                        bounds = parent[0]
                        boxes = []
                        for child in parent.findall('{*}g'):
                            x, y = map(int, child.get('transform')[10:-1].split())
                            right = x+int(child[0].get('width'))
                            bottom = y+int(child[0].get('height'))
                            self.assertLessEqual(right, int(bounds.get('width')))
                            self.assertLessEqual(bottom, int(bounds.get('height')))
                            for a,b,c,d in boxes:
                                self.assertTrue(right <= a or c <= x or bottom <= b or d <= y, child.get('data-id'))
                            boxes.append((x,y,right,bottom))
                    if name == 'detail-template':
                        record = root.find('.//{*}g[@data-id="info"]')
                        self.assertEqual(record.get('transform').startswith('translate(0 '), width == 540)

    @unittest.skipUnless(shutil.which('node'), 'CLI SVG needs Node')
    def test_purchase_reflow(self):
        self.spec = json.loads((ROOT / 'examples/purchase.json').read_text(encoding='utf-8'))
        self.assertFalse(any('x' in n or 'y' in n for n in self.spec['nodes']))
        self.cli('--from-spec', '-', '--out', 'demo.html')
        for width in (1360, 960, 760):
            with self.subTest(width=width):
                self.cli('--html', 'demo.html', '--set', f'width={width}', '--out', f'{width}.svg')
                root = ET.parse(self.base / f'{width}.svg').getroot()
                boxes = {}
                for node, group in zip(self.spec['nodes'], root.findall('{*}g'), strict=True):
                    x, y = map(int, group.get('transform')[10:-1].split())
                    w, h = int(group[0].get('width')), int(group[0].get('height'))
                    self.assertLessEqual(x+w, width)
                    self.assertLessEqual(y+h, int(root.get('height')))
                    for other, (a, b, c, d) in boxes.items():
                        self.assertTrue(x+w <= a or a+c <= x or y+h <= b or b+d <= y, (node['id'], other))
                    boxes[node['id']] = x, y, w, h
                self.assertEqual(boxes['nav'][3], int(root.get('height')))
                self.assertEqual(boxes['stage'][1] == boxes['queue'][1], width == 1360)
                self.assertEqual(boxes['trend'][1] == boxes['departments'][1], width >= 960)
                self.assertEqual(boxes['new'][0]+boxes['new'][2], width-28)

    @unittest.skipUnless(shutil.which('node'), 'CLI SVG needs Node')
    def test_svg(self):
        self.cli('--from-spec', '-', '--node', 'new', '--set', 'text=A&B <申请>', '--out', 'a.svg')
        root = ET.parse(self.base / 'a.svg').getroot()
        self.assertEqual(root.get('viewBox'), '0 0 960 576')
        self.assertIn('A&B <申请>', list(root.itertext()))
        self.assertEqual(len(root.findall('{*}g')), len(self.spec['nodes']))
        self.assertFalse(root.findall('.//{*}script'))
