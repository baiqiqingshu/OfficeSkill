'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Load the browser functions without starting the renderer's standalone SVG CLI.
const renderer = {document:{}};
const filename = path.join(__dirname, 'canvas-render.js');
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), renderer, {filename});
const {draw, svg, layout, dialogLayer, labelWidth} = renderer;

function overlaps(a, b) {
  const dx = Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x);
  const dy = Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
  if (dx <= 2 || dy <= 2) return false;
  const area = dx*dy;
  // A rectangle behind a label or control is commonly its background.
  if ((a.type === 'rect' || b.type === 'rect') && a.type !== b.type) return false;
  return area >= .1*Math.min(a.width*a.height,b.width*b.height);
}

function check({board, spec, theme}) {
  const warnings = [];
  function warn(node, code, message) {
    warnings.push({board, node, code, message});
  }
  function visit(nodes, frame) {
    const siblings = [];
    for (const n of nodes) {
      if (n.x < 0 || n.y < 0 || n.x+n.width > frame.width || n.y+n.height > frame.height) {
        const target = frame === spec ? '画板' : `容器 ${frame.id}`;
        warn(n.id, 'overflow', `节点超出${target}边界`);
      }
      if (!dialogLayer(n)) {
        const other = siblings.find(a => overlaps(a,n));
        if (other) warn(n.id, 'overlap', `与同层节点 ${other.id} 重叠`);
        siblings.push(n);
      }
      if (n.children) visit(n.children,n);
    }
  }

  layout(spec,theme);
  if (!spec.nodes.length) warn(null, 'empty', '画板没有节点');
  visit(spec.nodes,spec);

  // Observe actual clip paths and text slots, including individual visible cells.
  // Mild textLength adjustments are normal; report only the first issue per node.
  const truncated = new Set();
  let current;
  function truncate(message) {
    if (truncated.has(current.id)) return;
    truncated.add(current.id);
    warn(current.id, 'truncation', message);
  }
  renderer.draw = function(n, cursor, palette, clipId) {
    const parent = current;
    current = n;
    if (clipId) truncate(`内容被 ${parent.id} 的可视区域裁切`);
    draw(n,cursor,palette,clipId);
    current = parent;
    return '';
  };
  renderer.svg = function(group, tag, attrs, content) {
    if (tag === 'text' && String(content).trim()) {
      const font = attrs['font-size'];
      if (attrs.textLength != null && attrs.textLength < .75*labelWidth(content,font)) {
        truncate(`文字「${Array.from(String(content)).slice(0,24).join('')}」被明显压缩，可能截断`);
      } else if (attrs.y-font/2 < -2 || attrs.y+font/2 > current.height+2) {
        truncate('文字超出节点高度，可能截断');
      }
    }
    return svg(group,tag,attrs,content);
  };
  const cursor = {index:0};
  for (const n of spec.nodes) renderer.draw(n,cursor,theme);
  return warnings;
}

// Drain the Windows subprocess pipe asynchronously and decode across chunk boundaries.
async function main() {
  process.stdin.setEncoding('utf8');
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const pages = JSON.parse(chunks.join(''));
  process.stdout.write(JSON.stringify(pages.flatMap(check)));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
