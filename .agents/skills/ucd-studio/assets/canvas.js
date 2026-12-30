const $ = id => document.getElementById(id);
const themes = /*theme*/;
const models = /*model*/;
const source = JSON.parse($('ucd-canvas').textContent);
const workspace = createWorkspace(source, models);
let boardIndex = linkedBoardIndex();
// Capture the untouched shell once: saved copies must not accumulate rendered SVG or editor state.
const shell = '<!doctype html>\n' + document.documentElement.outerHTML;
const board = $('board'), stage = $('stage');
const inlineEditor = $('inline-editor');
const fields = document.querySelectorAll('#fields [data-key]');
const alignButtons = document.querySelectorAll('#align button');
const panelTabs = document.querySelectorAll('#panel-tabs button');
// Only the canonical entry (key === type) names the underlying layer type.
const names = new Map(componentCatalog.filter(c => c.key === c.node.type).map(c => [c.key, c.name]));
const containers = new Set(['panel','grid','split','form-group','modal','drawer']);
const states = new WeakMap();
let page, state, spec, entries, groups, drag, clipboard = [], fitWindow = true;
let inlineEdit;
board.setAttribute('font-family', fontFamily);

function report(message='点击或拖入组件，双击文字原位编辑', error=false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function commit() {
  if (document.activeElement?.matches('input,select')) document.activeElement.blur();
}
function perform(action) {
  if (drag) endDrag(true);
  commit();
  try { action(); }
  catch (error) { report(error.message, true); }
}
function bind(id, action) {
  $(id).onclick = () => perform(action);
}
function showPanel(id) {
  $('editor').dataset.panel = id;
  for (const tab of panelTabs) tab.setAttribute('aria-pressed', tab.getAttribute('aria-controls') === id);
}
for (const tab of panelTabs) tab.onclick = () => perform(() => showPanel(tab.getAttribute('aria-controls')));
const pressed = id => $(id).getAttribute('aria-pressed') === 'true';
for (const id of ['multi','snap']) bind(id, () => $(id).setAttribute('aria-pressed', !pressed(id)));

// Keep selection outlines in each layer's stacking context, below any dialog above it.
function overlay(name) {
  const path = document.createElementNS(board.namespaceURI, 'path');
  path.setAttribute('class', `overlay ${name}`);
  return path;
}
const guides = overlay('guides');
function nextSelection(id, additive) {
  if (!id) return [];
  if (!additive) return [id];
  return state.ids.includes(id) ? state.ids.filter(other => other !== id) : [...state.ids, id];
}
function select(ids, part=0) {
  if (state.ids[0] !== ids[0]) $('inspector').scrollTop = 0;
  state.ids = ids.filter(id => entries.has(id));
  const count = state.ids.length;
  $('copy-png').title = count ? '复制所选图层为 PNG，按 Esc 取消选择后可复制整板' : '复制当前画板为 PNG';
  for (const g of board.querySelectorAll('g.active')) {
    g.classList.remove('active');
    g.querySelectorAll(':scope > .overlay').forEach(path => path.remove());
  }
  for (const id of state.ids) {
    const g = groups.get(id), {box} = entries.get(id);
    g.classList.add('active');
    for (const kind of ['backing', 'selection']) {
      const path = overlay(kind);
      path.setAttribute('d', `M0 0h${box.width}v${box.height}H0Z`);
      g.append(path);
    }
  }
  for (const el of document.querySelectorAll('.count')) el.textContent = `已选 ${count} 项`;
  $('layers').value = count === 1 ? state.ids[0] : '';
  $('duplicate').disabled = $('delete').disabled = !count;
  const canAlign = count > 1 && selectionRoots(entries, state.ids).length > 1;
  for (const button of alignButtons) button.disabled = !canAlign;
  $('fields').hidden = count !== 1;
  $('interactions').hidden = count !== 1;
  $('hint').hidden = count === 1;
  if (count !== 1) {
    state.part = 0;
    $('hint').textContent = canAlign ? '拖动选区一起移动，或使用上方工具对齐。'
      : count ? '子图层会跟随所选容器一起移动。'
      : entries.size ? '选择图层编辑属性，开启多选可一起移动和对齐。' : '从组件库添加第一个组件。';
    return;
  }

  const n = entries.get(state.ids[0]).box, parts = labels(n);
  state.part = part = parts[part] ? part : 0;
  interactionPanel(entries.get(n.id).node, n);
  $('part').replaceChildren(...parts.map(({title}) => new Option(title)));
  $('part').selectedIndex = part;
  $('part').parentElement.hidden = parts.length < 2;
  $('content').parentElement.hidden = !parts.length;
  if (parts.length) $('content').value = parts[part].obj[parts[part].key] ?? '';
  const chart = n.type.endsWith('-chart') && part > 0;
  $('number').parentElement.hidden = !chart && n.type !== 'progress';
  $('number').value = chart ? n.values[part-1] : n.type === 'progress' ? n.value : '';
  $('number').max = chart ? 1e15 : 100;
  const toggle = n.type === 'switch';
  const list = ['tabs','sidebar','pagination','tree','steps','timeline','person-picker'].includes(n.type);
  const options = toggle ? ['关闭','开启'] : list ? n.items ?? [] : [];
  $('active').parentElement.hidden = !options.length;
  $('active').replaceChildren(...options.map(item => new Option(item)));
  $('active').selectedIndex = toggle ? Number(!!n.checked) : n.active ?? 0;
  for (const el of fields) {
    const k = el.dataset.key;
    el.value = n[k];
    el.parentElement.hidden = n.type === 'text' && ['fill','radius'].includes(k)
      || ['rect','split','grid'].includes(n.type) && ['color','size'].includes(k);
  }
}
function render() {
  const tab = $('boards').children[boardIndex];
  const label = boardLabel(page, boardIndex);
  if (tab.textContent !== label) tab.textContent = tab.title = label;
  const title = source.artboards ? source.title || page.title : workspace.boards[0].title;
  if ($('name').textContent !== title) document.title = $('name').textContent = title;
  // Layout is derived: only hand edits enter history and the saved JSON.
  const theme = themes[page.style];
  spec = structuredClone(page.data);
  layout(spec, theme);
  entries = layerEntries(page, spec);
  board.setAttribute('viewBox', `0 0 ${spec.width} ${spec.height}`);
  board.innerHTML = scene(spec, theme, true);
  groups = new Map(Array.from(board.querySelectorAll('g[data-id]'), g => [g.dataset.id, g]));
  $('empty').hidden = !!entries.size;
  $('layers').disabled = !entries.size;
  $('layers').replaceChildren(new Option(entries.size ? '选择图层' : '暂无图层', ''),
    ...Array.from(entries, ([id, {node, depth}]) =>
      new Option(`${'　'.repeat(depth)}${names.get(node.type) ?? node.type} · ${id}`, id)));
  select(state.ids, state.part);
  zoom();
}
function zoom(fit=fitWindow) {
  fitWindow = fit;
  const {width, height} = spec;
  const pad = parseFloat(getComputedStyle(stage).paddingLeft)*2;
  const scale = fit ? Math.max(.01, Math.min(2, (stage.clientWidth-pad)/width, (stage.clientHeight-pad)/height)) : 1;
  board.setAttribute('width', width*scale);
  board.setAttribute('height', height*scale);
  $('scale').textContent = `${Math.round(scale*100)}%`;
  $('fit').setAttribute('aria-pressed', fit);
  $('actual').setAttribute('aria-pressed', !fit);
  if (inlineEdit) positionEditor();
}
bind('fit', () => zoom(true));
bind('actual', () => zoom(false));

function snapshot() {
  return {data:JSON.stringify(page.data), ids:[...state.ids], part:state.part};
}
function load(saved) {
  page.data = JSON.parse(saved.data);
  state.ids = saved.ids;
  state.part = saved.part;
  render();
}
function historyButtons() {
  $('undo').disabled = !state.past.length;
  $('redo').disabled = !state.future.length;
}
function edit(change) {
  const before = snapshot();
  try {
    // Structural changes return the selection to use after rebuilding the ID map.
    const ids = change();
    if (ids) {
      state.ids = ids;
      state.part = 0;
      $('inspector').scrollTop = 0;
    }
    render();
  } catch (error) {
    load(before);
    report(error.message, true);
    return;
  }
  if (before.data === JSON.stringify(page.data)) return;
  state.past.push(before);
  if (state.past.length > 60) state.past.shift();
  state.future.length = 0;
  historyButtons();
  report('有修改，请保存 HTML 副本。');
}
function restore(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  load(from.pop());
  historyButtons();
  report('请保存当前版本。');
}
bind('undo', () => restore(state.past, state.future));
bind('redo', () => restore(state.future, state.past));

function openBoard(index) {
  boardIndex = index;
  page = workspace.boards[boardIndex];
  syncBoardHash(page);
  if (!states.has(page)) {
    states.set(page, {ids:[], part:0, past:[], future:[]});
  }
  state = states.get(page);
  const tabs = $('boards');
  workspace.boards.forEach((item, i) => {
    let tab = tabs.children[i];
    if (!tab) {
      tab = document.createElement('button');
      tab.textContent = tab.title = boardLabel(item, i);
      tab.onclick = () => perform(() => openBoard(i));
      tabs.append(tab);
    }
    if (index === i) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  tabs.children[index].scrollIntoView({block:'nearest', inline:'nearest'});
  stage.scrollTo(0, 0);
  $('inspector').scrollTop = 0;
  report();
  historyButtons();
  render();
}
bind('add-board', () => {
  openBoard(workspace.addBoard());
  showPanel('library');
  report('已添加画板，请保存 HTML 副本。');
});
$('layers').onchange = e => select(nextSelection(e.target.value, pressed('multi')));
function textBinding(n, part, numeric) {
  if (!numeric) return labels(n)[part];
  return n.type === 'progress' ? {obj:n, key:'value', title:'进度百分比'}
    : {obj:n.values, key:part-1, title:'图表数值'};
}
$('fields').addEventListener('change', ({target:el}) => {
  if (state.ids.length !== 1) return;
  if (el === $('part')) return select(state.ids, el.selectedIndex);
  edit(() => {
    const n = entries.get(state.ids[0]).node, key = el.dataset.key;
    if (el === $('content') || el === $('number')) {
      const numeric = el === $('number');
      if (numeric && (!el.value || !el.validity.valid)) return;
      const cell = textBinding(n, state.part, numeric);
      cell.obj[cell.key] = numeric ? +el.value : el.value;
    } else if (el === $('active')) {
      if (n.type === 'switch') n.checked = !!el.selectedIndex;
      else n.active = el.selectedIndex;
    } else if (el.type === 'color') n[key] = el.value;
    else if (el.value) {
      const low = ['x','y','radius'].includes(key) ? 0 : 1;
      const high = key === 'width' && n.type === 'sidebar' && !n.floating
        ? spec.width - 2*(spec.layout?.padding ?? 32) - 1 : 16384;
      n[key] = Math.min(high, Math.max(low, Math.round(+el.value)));
    }
  });
});

function point(e) {
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(board.getScreenCTM().inverse());
}
const topOnly = node => dialogLayer(node) || node.type === 'sidebar';
function insert(node, parentId, position) {
  edit(() => [insertLayer(page, spec, node, parentId, position)]);
}
const sections = new Map();
let incoming, dropTarget;
function markDrop(target) {
  if (dropTarget === target) return;
  dropTarget?.classList.remove('drop-target');
  dropTarget = target;
  target?.classList.add('drop-target');
}
function dropParent(target) {
  if (topOnly(incoming)) return null;
  let id = target.closest('g[data-id]')?.dataset.id;
  while (id) {
    const entry = entries.get(id);
    if (containers.has(entry.node.type)) return id;
    id = entry.parentId;
  }
  return null;
}
const componentIndex = new Map();
for (const {key, group, groupEn, name, scene, sceneEn, keywords, icon, node} of componentCatalog) {
  if (!key || componentIndex.has(key)) throw new Error(`组件 key 缺失或重复：${key}`);
  componentIndex.set(key, [key, name, node.type, group, groupEn, scene, sceneEn, ...keywords].join(' ').toLowerCase());
  if (!sections.has(group)) {
    const section = document.createElement('section'), list = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = group;
    section.append(heading, list);
    $('catalog').append(section);
    sections.set(group, list);
  }
  const button = document.createElement('button');
  button.dataset.key = key;
  button.dataset.type = node.type;
  button.title = `${scene} · ${key} · 点击添加${name}，或拖到画板`;
  button.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${xml(icon)}"/></svg>`;
  button.append(name);
  button.onclick = () => perform(() => {
    const [id] = state.ids;
    const nested = !topOnly(node) && state.ids.length === 1 && containers.has(entries.get(id).node.type);
    insert(node, nested ? id : null, null);
  });
  button.draggable = true;
  button.ondragstart = e => {
    commit();
    incoming = node;
    e.dataTransfer.setData('application/x-ucd-component', key);
    e.dataTransfer.effectAllowed = 'copy';
  };
  button.ondragend = () => { incoming = null; markDrop(null); };
  sections.get(group).append(button);
}
$('search').oninput = e => {
  const terms = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
  let found = false;
  for (const list of sections.values()) {
    for (const button of list.children) {
      const text = componentIndex.get(button.dataset.key);
      button.hidden = !terms.every(term => text.includes(term));
    }
    list.parentElement.hidden = !list.querySelector('button:not([hidden])');
    if (!list.parentElement.hidden) found = true;
  }
  $('no-results').hidden = found;
  $('catalog').scrollTop = 0;
};
board.ondragover = e => {
  if (!incoming) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  markDrop(groups.get(dropParent(e.target)) ?? board);
};
board.ondragleave = e => { if (!board.contains(e.relatedTarget)) markDrop(null); };
board.ondrop = e => {
  if (!incoming) return;
  e.preventDefault();
  markDrop(null);
  perform(() => insert(incoming, dropParent(e.target), point(e)));
  incoming = null;
};

const roots = () => selectionRoots(entries, state.ids).map(id => entries.get(id));
const dimension = {x:'width', y:'height'};
function limit(item, axis) {
  const parent = entries.get(item.parentId)?.box ?? spec;
  return Math.max(0, parent[dimension[axis]] - item.box[dimension[axis]]);
}
function anchors(items, axis) {
  const min = Math.min(...items.map(item => item[axis]));
  const max = Math.max(...items.map(item => item[axis]+item.box[dimension[axis]]));
  return [min, (min+max)/2, max];
}
function align(direction) {
  const index = ['left','center','right','top','middle','bottom'].indexOf(direction);
  const axis = index < 3 ? 'x' : 'y', edge = index % 3;
  const items = roots(), target = anchors(items, axis)[edge];
  for (const item of items) {
    const position = item.box[axis] + target - anchors([item], axis)[edge];
    const value = Math.max(0, Math.min(limit(item, axis), Math.round(position)));
    if (value !== item.box[axis]) item.node[axis] = value;
  }
}
for (const button of alignButtons) button.onclick = () => perform(() => edit(() => align(button.dataset.align)));

// Move only roots. Intersect their local ranges so a constrained child never splits the group.
function dragAxis(items, axis, scale) {
  const min = Math.max(...items.map(item => -item.box[axis]));
  const max = Math.min(...items.map(item => limit(item, axis)-item.box[axis]));
  const size = dimension[axis], targets = new Set([0, spec[size]/2, spec[size]]);
  const moving = new Set(items.map(item => item.node.id));
  for (const [id, item] of entries) {
    if (moving.has(item.parentId)) moving.add(id);
    if (!moving.has(id)) targets.add(item[axis]).add(item[axis]+item.box[size]/2).add(item[axis]+item.box[size]);
  }
  const edges = anchors(items, axis);
  return delta => {
    if (min > max) return {shift:0};
    const raw = Math.max(min, Math.min(max, delta));
    let shift = raw, guide, nearest = 6/scale;
    if (pressed('snap')) for (const edge of edges) for (const target of targets) {
      const distance = target-edge, gap = Math.abs(distance-raw);
      if (distance < min || distance > max || gap > nearest) continue;
      nearest = gap;
      shift = distance;
      guide = target;
    }
    return {shift:Math.round(shift), guide};
  };
}
stage.onpointerdown = e => {
  if (e.target === inlineEditor || e.button !== 0 || drag) return;
  // Blurring a field may redraw the SVG. Keep only the hit ID and label index.
  const id = e.target.closest('g[data-id]')?.dataset.id;
  const part = +(e.target.dataset.part ?? 0);
  commit();
  if (!entries.has(id)) return select([]);
  const after = nextSelection(id, pressed('multi') || e.shiftKey || e.ctrlKey || e.metaKey);
  // Defer removing a selected item until pointer-up: dragging it moves the whole selection.
  if (!state.ids.includes(id)) select(after, part);
  else if (state.ids.length === 1) select(state.ids, part);
  drag = {pointer:e.pointerId, cx:e.clientX, cy:e.clientY, start:point(e), after, part:after[0] === id ? part : 0};
  board.setPointerCapture(e.pointerId);
};
function previewDrag(e) {
  if (drag?.pointer !== e.pointerId) return;
  if (!drag.items) {
    if (Math.hypot(e.clientX-drag.cx, e.clientY-drag.cy) < 3) return;
    const m = board.getScreenCTM();
    drag.items = roots();
    drag.x = dragAxis(drag.items, 'x', Math.hypot(m.a, m.b));
    drag.y = dragAxis(drag.items, 'y', Math.hypot(m.c, m.d));
    board.append(guides);
  }
  const p = point(e), x = drag.x(p.x-drag.start.x), y = drag.y(p.y-drag.start.y);
  drag.dx = x.shift;
  drag.dy = y.shift;
  for (const {node, box} of drag.items) {
    groups.get(node.id).setAttribute('transform', `translate(${box.x+x.shift} ${box.y+y.shift})`);
  }
  guides.setAttribute('d', (x.guide == null ? '' : `M${x.guide} 0V${spec.height}`) +
    (y.guide == null ? '' : `M0 ${y.guide}H${spec.width}`));
}
function endDrag(cancel) {
  const d = drag;
  drag = null;
  if (board.hasPointerCapture(d.pointer)) board.releasePointerCapture(d.pointer);
  guides.remove();
  if (!d.items) {
    if (!cancel) {
      select(d.after, d.part);
      if (state.ids.length) showPanel('inspector');
    }
  } else if (cancel) render();
  else edit(() => {
    for (const {node, box} of d.items) {
      if (d.dx) node.x = box.x+d.dx;
      if (d.dy) node.y = box.y+d.dy;
    }
  });
}
board.onpointermove = previewDrag;
board.onpointerup = e => {
  if (drag?.pointer !== e.pointerId) return;
  previewDrag(e);
  endDrag(false);
};
board.onpointercancel = e => { if (drag?.pointer === e.pointerId) endDrag(true); };
board.onlostpointercapture = e => {
  if (drag?.pointer === e.pointerId && e.target === board) endDrag(true);
};
// SVG text uses a central baseline. Follow its anchor through nested transforms and zoom.
function positionEditor() {
  if (!inlineEdit) return;
  const {text} = inlineEdit;
  const matrix = text.getScreenCTM();
  if (!matrix) return;
  const p = new DOMPoint(+text.getAttribute('x'), +text.getAttribute('y')).matrixTransform(matrix);
  const frame = stage.getBoundingClientRect();
  const anchor = text.getAttribute('text-anchor');
  const font = +text.getAttribute('font-size') * Math.hypot(matrix.c, matrix.d);
  const css = inlineEditor.style;
  css.fontSize = `${Math.max(16, Math.min(64, font))}px`;
  css.fontWeight = text.getAttribute('font-weight');
  css.textAlign = anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left';
  css.width = '1px';
  const width = Math.min(stage.clientWidth-12, Math.max(80, inlineEditor.scrollWidth+8,
    Math.ceil(text.getBoundingClientRect().width)+18));
  css.width = `${width}px`;
  const height = inlineEditor.offsetHeight;
  const inset = anchor === 'middle' ? width/2 : anchor === 'end' ? width-7 : 7;
  const clamp = (pos, room) => Math.max(6, Math.min(pos, room-6));
  css.left = `${stage.scrollLeft+clamp(p.x-frame.left-inset, stage.clientWidth-width)}px`;
  css.top = `${stage.scrollTop+clamp(p.y-frame.top-height/2, stage.clientHeight-height)}px`;
}
function finishInline(accept) {
  if (!inlineEdit) return;
  const {text, cell, initial, numeric, owner} = inlineEdit;
  inlineEdit = null;
  text.classList.remove('editing');
  inlineEditor.hidden = true;
  let value = inlineEditor.value;
  if (!accept || value === initial || owner !== page) return report();
  if (numeric) {
    const max = cell.key === 'value' ? 100 : 1e15;
    if (!value.trim() || !Number.isFinite(+value) || +value < 0 || +value > max) {
      report(max === 100 ? '请输入 0 到 100 的进度值。' : '图表数值无效，已保留原值。', true);
      return;
    }
    value = +value;
  }
  edit(() => { cell.obj[cell.key] = value; });
}
inlineEditor.oninput = positionEditor;
inlineEditor.onblur = () => finishInline(true);
inlineEditor.onkeydown = e => {
  if (e.isComposing || e.keyCode === 229 || !['Enter','Escape'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  finishInline(e.key === 'Enter');
  stage.focus({preventScroll:true});
};
board.ondblclick = e => {
  const target = e.target === board ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
  const group = target?.closest('g[data-id]');
  const id = group?.dataset.id;
  if (!entries.has(id)) return;
  let text = target;
  if (target.localName !== 'text') {
    const choices = group.querySelectorAll(':scope > text[data-edit]');
    text = choices.length === 1 ? choices[0]
      : Array.from(choices).find(t => t.dataset.part === target.dataset.part && t.dataset.edit === 'text');
  }
  if (!text?.dataset.edit) return;
  e.preventDefault();
  const part = +text.dataset.part, numeric = text.dataset.edit === 'number';
  const cell = textBinding(entries.get(id).node, part, numeric);
  select([id], part);
  showPanel('inspector');
  const initial = numeric ? String(cell.obj[cell.key]) : text.textContent;
  inlineEdit = {text, cell, initial, numeric, owner:page};
  inlineEditor.value = initial;
  inlineEditor.inputMode = numeric ? 'decimal' : 'text';
  inlineEditor.setAttribute('aria-label', `原位编辑：${cell.title}`);
  inlineEditor.hidden = false;
  text.classList.add('editing');
  report('Enter 确认，Esc 取消');
  positionEditor();
  inlineEditor.focus({preventScroll:true});
  inlineEditor.select();
};

bind('duplicate', () => edit(() => pasteLayers(page, spec, copyLayers(page, spec, state.ids))));
bind('delete', () => edit(() => {
  deleteLayers(page, spec, state.ids);
  return [];
}));
document.addEventListener('keydown', e => {
  if ($('png-preview').open || $('prototype').open) return;
  if (e.isComposing || e.keyCode === 229 || e.altKey) return;
  if (e.target.closest?.('input,select,textarea,[contenteditable]')) {
    if (e.key === 'Enter' && e.target.matches('#fields input:not([type=color])')) e.target.blur();
    return;
  }
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    if (drag) endDrag(true);
    else select([]);
  } else if (e.ctrlKey || e.metaKey) {
    if (key === 'z') $(e.shiftKey ? 'redo' : 'undo').click();
    else if (key === 'y') $('redo').click();
    else if (key === 'd') $('duplicate').click();
    else if (key === 'c' && state.ids.length) perform(() => {
      clipboard = copyLayers(page, spec, state.ids);
      report('已复制，可在其他画板粘贴。');
    });
    else if (key === 'v' && clipboard.length) perform(() => edit(() => pasteLayers(page, spec, clipboard)));
    else return;
  } else if (key === 'delete' || key === 'backspace') $('delete').click();
  else return;
  e.preventDefault();
});

function download(blob, ext, title=document.title) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${title}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  report(`已请求下载 ${ext.toUpperCase()} 副本。`);
}
bind('json', () => download(new Blob([JSON.stringify(workspace.compact(boardIndex),null,2)], {type:'application/json'}), 'json'));
bind('demo', () => {
  const template = '/*demo*/';
  const boards = workspace.boards.map(({id, number, title, style, data}, index) => ({
    id, number:number == null ? String(index + 1).padStart(2, '0') : String(number),
    title, style, meta:data.meta, data
  }));
  const payload = JSON.stringify({boards, initialIndex:boardIndex, meta:source.meta}).replaceAll('<', '\\u003c');
  const html = template.replace('<!--demo-data-->', () => payload);
  download(new Blob([html], {type:'text/html;charset=utf-8'}), 'html', `${page.title}-演示`);
});
bind('save', () => {
  const json = JSON.stringify(workspace.compact(boardIndex)).replaceAll('<', '\\u003c');
  const html = shell.replace(/(<script type="application\/json" id="ucd-canvas">)[\s\S]*?(?=<\/script>)/,
    (_, tag) => tag + json);
  download(new Blob([html], {type:'text/html;charset=utf-8'}), 'html');
});
function vector(frame=spec) {
  return new Blob([vectorSource(frame, themes[page.style])], {type:'image/svg+xml'});
}
bind('vector', () => download(vector(), 'svg', page.title));
async function pngBlob(frame) {
  const image = new Image();
  const url = URL.createObjectURL(vector(frame));
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = frame.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function previewPng(blob) {
  const dialog = $('png-preview'), img = new Image();
  img.alt = '待复制的 PNG';
  img.src = URL.createObjectURL(blob);
  dialog.querySelector('form').before(img);
  dialog.onclose = () => {
    URL.revokeObjectURL(img.src);
    img.remove();
    report();
  };
  dialog.showModal();
  report('未写入剪贴板，请从预览手动复制。', true);
}
async function outputPng(copy) {
  const button = $(copy ? 'copy-png' : 'png'), title = page.title;
  const selected = copy && state.ids.length > 0;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  report(copy ? '正在复制 PNG…' : '正在导出 PNG…');
  try {
    const pending = pngBlob(selected ? selectionFrame(roots()) : spec);
    if (!copy) return download(await pending, 'png', title);
    try {
      // Start writing in the click handler, before decoding loses user activation.
      await navigator.clipboard.write([new ClipboardItem({'image/png':pending})]);
    } catch {
      return previewPng(await pending);
    }
    report(selected ? '已复制选区 PNG。' : '已复制当前画板 PNG。');
  } catch {
    report('PNG 渲染失败，请缩小范围或导出 SVG。', true);
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}
bind('png', () => outputPng(false));
bind('copy-png', () => outputPng(true));

openBoard(boardIndex);
window.addEventListener('hashchange', () => {
  if ($('prototype').open) return;
  const index = linkedBoardIndex();
  if (index !== boardIndex) perform(() => openBoard(index));
  else syncBoardHash(page);
});
new ResizeObserver(() => zoom()).observe(stage);
