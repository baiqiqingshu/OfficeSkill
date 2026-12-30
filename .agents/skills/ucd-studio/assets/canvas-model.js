'use strict';

// History replaces page.data, but never the page or its reserved template IDs.
const ucdPageContexts = new WeakMap();

function createWorkspace(source, models) {
  const context = {reserved:new Set()}, templates = new Map();
  const settings = ['id', 'title', 'style', 'width', 'height', 'layout', 'fill', 'meta', 'number'];
  const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined;
  const differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

  function open(input, model, index) {
    const page = {
      id:input.id || `artboard-${index+1}`,
      get number() { return this.data.number; },
      get title() {
        const edited = model?.bindings?.heading?.text === 'title'
          ? this.data?.nodes.find(n => n.id === 'heading')?.text : undefined;
        return (edited ?? input.title ?? model?.title) || `画板 ${index+1}`;
      },
      style:input.style ?? (source.artboards ? source.style : undefined)
        ?? (input.template === 'dashboard' ? 'plum' : 'ocean')
    };
    let data = input;
    if (model) {
      const {bindings, ...base} = model;
      const originals = new Map(), removed = new Set(input.removed);
      // A saved HTML copy reuses the original models, not the old business values.
      for (const key of settings) if (Object.hasOwn(input, key)) base[key] = input[key];
      for (const n of flatLayers(base.nodes)) {
        const fields = Object.entries(own(bindings, n.id) ?? {});
        const values = Object.fromEntries(fields.map(([key, path]) => [key, own(input, path)]));
        const original = {...n, ...values};
        // A saved copy keeps the original embedded model, but the user may
        // have cleared a dashboard chart's original visibility condition.
        if (input.template === 'dashboard' && n.type.endsWith('-chart')) {
          const chart = input.charts[Number(n.id.slice(6))-1];
          for (const key of ['events','visibleWhen']) {
            if (Object.hasOwn(chart, key)) original[key] = chart[key];
            else delete original[key];
          }
        }
        originals.set(n.id, original);
        context.reserved.add(n.id);
      }
      function expand(nodes) {
        return nodes.filter(n => !removed.has(n.id)).map(n => {
          const patch = own(input.overrides, n.id);
          if (patch && ['id', 'type', 'children'].some(k => Object.hasOwn(patch, k)))
            throw new Error(`${n.id}：不能覆盖结构字段`);
          const node = {...(originals.get(n.id) ?? n), ...patch};
          // Reopening a saved HTML reuses template controls even after their table was removed.
          if (removed.has(node.tableId)) updateTableLink(node, null);
          const extra = own(input.insertions, n.id);
          if (n.children || extra) node.children = expand([...(n.children ?? []), ...(extra ?? [])]);
          return node;
        });
      }
      data = {...base, nodes:expand([...base.nodes, ...(input.nodes ?? [])])};
      templates.set(page, {input, base, bindings, originals});
    }
    page.data = structuredClone(data);
    page.data.nodes ??= [];
    for (const n of flatLayers(page.data.nodes)) context.reserved.add(n.id);
    ucdPageContexts.set(page, context);
    return page;
  }

  function serialize(page) {
    const {data} = page;
    if (!templates.has(page)) return data;
    const {input, base, bindings, originals} = templates.get(page);
    const result = {...input};
    for (const key of ['nodes', 'removed', 'insertions', 'overrides']) delete result[key];
    for (const key of settings) {
      if (Object.hasOwn(data, key) && differs(data[key], base[key])) result[key] = data[key];
    }
    const current = new Map(flatLayers(data.nodes).map(n => [n.id, n]));
    if (input.template === 'dashboard' && input.charts) {
      result.charts = input.charts.map((chart, i) => {
        if (!chart.visibleWhen || current.get(`chart-${i+1}`)?.visibleWhen) return chart;
        const {visibleWhen, ...rest} = chart;
        return rest;
      });
    }
    const custom = nodes => nodes.filter(n => !originals.has(n.id));
    // Traverse the original tree: a missing parent removes its entire branch.
    function visit(nodes) {
      for (const {id, children} of nodes) {
        const n = current.get(id);
        if (!n) {
          (result.removed ??= []).push(id);
          continue;
        }
        const original = originals.get(id), fields = own(bindings, id);
        for (const [key, value] of Object.entries(n)) {
          if (['id', 'type', 'children'].includes(key) || !differs(value, own(original, key))) continue;
          const path = own(fields, key);
          if (path != null) result[path] = value;
          else {
            const overrides = result.overrides ??= Object.create(null);
            (overrides[id] ??= Object.create(null))[key] = value;
          }
        }
        const extra = custom(n.children ?? []);
        if (extra.length) (result.insertions ??= Object.create(null))[id] = extra;
        if (children) visit(children);
      }
    }
    visit(base.nodes);
    const extra = custom(data.nodes);
    if (extra.length) result.nodes = extra;
    return result;
  }

  const boards = (source.artboards ?? [source]).map((input, i) => open(input, models?.[i], i));
  const initialIndex = Math.max(0, boards.findIndex(p => p.id === source.activeArtboard));
  context.current = boards[initialIndex];
  function addBoard() {
    let n = boards.length + 1;
    while (boards.some(p => p.id === `artboard-${n}` || p.title === `画板 ${n}`)) n++;
    const input = {id:`artboard-${n}`, title:`画板 ${n}`, nodes:[]};
    context.current = open(input, null, boards.length);
    return boards.push(context.current)-1;
  }
  function compact(index=boards.indexOf(context.current)) {
    if (!source.artboards && boards.length === 1) {
      const single = structuredClone(serialize(boards[0]));
      if (templates.has(boards[0]) && Object.hasOwn(source, 'id')) single.id = boards[0].id;
      return single;
    }
    const artboards = boards.map(page => ({...serialize(page), id:page.id}));
    const root = source.artboards ? source : {title:artboards[0].title || boards[0].title};
    if (!source.artboards && Object.hasOwn(source, 'meta')) root.meta = source.meta;
    if (!source.artboards && Object.hasOwn(source, 'customStyles')) {
      root.customStyles = artboards[0].customStyles;
      delete artboards[0].customStyles;
    }
    context.current = boards[index] ?? boards[0];
    return structuredClone({...root, activeArtboard:context.current.id, artboards});
  }
  return {boards, initialIndex, addBoard, compact};
}

function layerEntries(page, spec) {
  const boxes = new Map(flatLayers(spec.nodes).map(n => [n.id, n]));
  // The painter stacks dialogs last; their editable lists remain in source order.
  const entries = new Map(flatLayers(page.data.nodes).map(n => [n.id, null]));
  function visit(list, parentId, depth, x, y) {
    for (const node of list) {
      const box = boxes.get(node.id);
      if (!box) throw new Error(`找不到图层布局：${node.id}`);
      const entry = {node, box, list, parentId, depth, x:x+box.x, y:y+box.y};
      entries.set(node.id, entry);
      if (node.children) visit(node.children, node.id, depth+1, entry.x, entry.y);
    }
  }
  visit(page.data.nodes, null, 0, 0, 0);
  // The UI builds this index on every board switch. Inherit its theme on addBoard().
  const context = ucdPageContexts.get(page);
  if (context) context.current = page;
  return entries;
}

function selectionRoots(entries, ids) {
  const selected = new Set(ids), covered = new Set(), roots = [];
  for (const [id, {parentId}] of entries) {
    if (covered.has(parentId)) covered.add(id);
    else if (selected.has(id)) {
      covered.add(id);
      roots.push(id);
    }
  }
  return roots;
}

function ucdVisibleFrame(spec, entries, parentId, fixedBottom=Infinity) {
  const parent = entries.get(parentId);
  const x = parent?.x ?? 0, y = parent?.y ?? 0;
  let right = spec.width, bottom = spec.height;
  for (let p = parent; p; p = entries.get(p.parentId)) {
    right = Math.min(right, p.x+p.box.width);
    bottom = Math.min(bottom, p.y+p.box.height);
    if (p.node.floating && p.node.height) fixedBottom = Math.min(fixedBottom, p.y+p.box.height);
  }
  if (right <= x || bottom <= y) throw new Error('请先将目标容器移入画板');
  return {x, y, width:right-x, height:bottom-y, grow:fixedBottom-bottom};
}

function ucdPixel(value, max) {
  return Math.max(0, Math.min(16384, max, Math.round(value)));
}

function ucdPositionNew(page, node, parentId, point, frame) {
  if (point) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new Error('拖放坐标无效');
    node.floating = true;
    if (node.width > frame.width) node.width = frame.width;
  } else if (['modal', 'drawer'].includes(node.type)) return;
  if (node.type === 'sidebar' && !node.floating) {
    if (page.data.nodes.some(n => n.type === 'sidebar' && !n.floating))
      throw new Error('画板已有流式侧栏，可拖入浮动侧栏');
    if ((node.width ?? 196) + 2*(page.data.layout?.padding ?? 32) >= frame.width)
      throw new Error('画板过窄，无法添加侧栏');
    return;
  }

  // Measure in the actual parent (including split/grid and header spacing).
  const probe = structuredClone(page.data), box = structuredClone(node);
  const parent = parentId == null ? null : flatLayers(probe.nodes).find(n => n.id === parentId);
  if (point) box.x = box.y = 0;
  (parent ? (parent.children ??= []) : probe.nodes).push(box);
  layout(probe, {});
  if (!point) {
    const room = ucdVisibleFrame(probe, layerEntries(page, probe), parentId);
    if (box.x+box.width <= room.width && box.y+box.height <= room.height) return;
  }
  // A fixed-height frame may have no more flow slots. Pin only that new item.
  const w = Math.min(16384, frame.width, box.width), h = Math.min(16384, frame.height, box.height);
  node.floating = true;
  if (!point || w < box.width) node.width = w;
  if (!point || h < box.height) node.height = h;
  node.x = ucdPixel(point ? point.x-frame.x-w/2 : box.x, frame.width-w);
  node.y = ucdPixel(point ? point.y-frame.y-h/2 : box.y, frame.height-h);
}

function ucdPositionCopy(node, item, parent, frame) {
  const x = parent ? node.x : item.x, y = parent ? node.y : item.y;
  function shift(pos, limit) {
    const moved = ucdPixel(pos+16, limit);
    return moved === pos ? ucdPixel(pos-16, limit) : moved;
  }
  node.floating = true;
  node.width = Math.min(frame.width, node.width, 16384);
  node.height = Math.min(frame.height, node.height, 16384);
  node.x = shift(x, frame.width-node.width);
  node.y = shift(y, frame.height-node.height);
  // Let auto-height frames grow before reducing a full-bleed copy in a fixed frame.
  if (node.x === x && node.y === y) {
    if (frame.grow > 0) node.y = Math.min(16, frame.grow);
    else {
      const [axis, size] = node.height > 1 ? ['y', 'height'] : ['x', 'width'];
      node[axis] = Math.min(16, node[size]-1);
      node[size] -= node[axis];
    }
  }
}

function updateTableLink(node, target) {
  if (target != null) node.tableId = target;
  else {
    delete node.tableId;
    delete node.filterColumn;
  }
}

// Only infer links inside a new component. A split can hold its search toolbar;
// nested panels and dialogs have their own scope. Never infer from select text.
function linkComponentTables(node, tables, entries, siblingTable=null) {
  if (node.tableId != null) {
    const id = node.tableId;
    updateTableLink(node, tables.get(id) ?? (entries.get(id)?.node.type === 'table' ? id : null));
  } else if (node.type === 'search' || node.type === 'pagination' ||
             (node.type === 'select' && node.filterColumn != null)) {
    updateTableLink(node, siblingTable);
  }
  if (!node.children) return;
  const local = node.children.filter(n => n.type === 'table');
  const target = local.length === 1 ? local[0].id :
    (!local.length && node.type === 'split' ? siblingTable : null);
  for (const child of node.children) linkComponentTables(child, tables, entries, target);
}

// Board destinations are global. Layer destinations are local: remap copied
// peers together and never bind a cross-board paste to an unrelated namesake.
function updateLayerLinks(nodes, resolve) {
  for (const n of nodes) {
    if (n.tableId != null) updateTableLink(n, resolve(n.tableId));
    if (n.events) n.events = n.events.filter(event => {
      if (event.action === 'navigate' || event.action === 'back') return true;
      event.target = resolve(event.target);
      return event.target != null;
    });
    if (n.visibleWhen) {
      const target = resolve(n.visibleWhen.target);
      if (target == null) delete n.visibleWhen;
      else n.visibleWhen.target = target;
    }
  }
}

function ucdAppendLayers(page, spec, items, pasting) {
  const entries = layerEntries(page, spec);
  const containers = new Set(['panel', 'grid', 'split', 'form-group', 'modal', 'drawer']);
  const reserved = ucdPageContexts.get(page)?.reserved ?? new Set();
  const used = new Set(entries.keys());
  const copies = new Map();
  if (pasting) for (const n of flatLayers(items.map(item => item.node))) used.add(n.id);
  let serial = reserved.size;
  function identify(node, depth) {
    if (depth > 12) throw new Error('容器最多嵌套 12 层');
    if (depth && node.type === 'sidebar') throw new Error('侧栏只能添加到画板顶层');
    if ('children' in node && (!containers.has(node.type) || !Array.isArray(node.children)))
      throw new Error('只有容器可设置子图层数组');
    if (['panel', 'grid', 'split', 'form-group'].includes(node.type) && !node.children?.length && !node.height)
      throw new Error('空容器需要固定高度');
    const original = node.id;
    do node.id = `${node.type}-${++serial}`; while (used.has(node.id) || reserved.has(node.id));
    if (original != null && (pasting || node.type === 'table')) copies.set(original, node.id);
    used.add(node.id);
    for (const child of node.children ?? []) identify(child, depth+1);
  }
  // Validate and place the entire batch before touching any destination array.
  const plans = items.map(item => {
    let parent = entries.get(item.parentId);
    if (pasting && (item.boardId !== page.id || !containers.has(parent?.node.type))) parent = null;
    if (!pasting && item.parentId != null && !containers.has(parent?.node.type)) throw new Error('请选择有效容器');
    const parentId = parent?.node.id ?? null;
    const node = structuredClone(item.node);
    identify(node, parent ? parent.depth+1 : 0);
    const frame = ucdVisibleFrame(spec, entries, parentId, page.data.height);
    if (pasting) ucdPositionCopy(node, item, parent, frame);
    else {
      linkComponentTables(node, copies, entries);
      ucdPositionNew(page, node, parentId, item.point, frame);
    }
    return {parent, node};
  });
  if (pasting) plans.forEach(({node}, i) => {
    updateLayerLinks(flatLayers([node]), id => copies.get(id) ??
      (items[i].boardId === page.id && entries.has(id) ? id : null));
  });
  for (const {parent, node} of plans) (parent ? (parent.node.children ??= []) : page.data.nodes).push(node);
  for (const id of used) reserved.add(id);
  return plans.map(({node}) => node.id);
}

function insertLayer(page, spec, prototype, parentId=null, point=null) {
  return ucdAppendLayers(page, spec, [{node:prototype, parentId, point}], false)[0];
}

function copyLayers(page, spec, ids) {
  const entries = layerEntries(page, spec);
  return selectionRoots(entries, ids).map(id => {
    const {node, box, parentId, x, y} = entries.get(id);
    return {boardId:page.id, parentId, x, y, node:structuredClone({
      ...node, x:box.x, y:box.y, width:box.width, height:box.height
    })};
  });
}

function pasteLayers(page, spec, clipboard) {
  return ucdAppendLayers(page, spec, clipboard, true);
}

function deleteLayers(page, spec, ids) {
  const entries = layerEntries(page, spec);
  for (const id of selectionRoots(entries, ids).reverse()) {
    const {list, node, parentId} = entries.get(id);
    list.splice(list.indexOf(node), 1);
    const parent = entries.get(parentId);
    if (!list.length && parent && !['modal', 'drawer'].includes(parent.node.type))
      parent.node.height = Math.min(16384, parent.box.height);
  }
  const remaining = flatLayers(page.data.nodes), idsLeft = new Set(remaining.map(n => n.id));
  updateLayerLinks(remaining, id => idsLeft.has(id) ? id : null);
}
