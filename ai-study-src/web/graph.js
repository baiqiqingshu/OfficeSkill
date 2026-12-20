(() => {
  'use strict';

  const W = 230, H = 54, DX = W + 58, DY = 68;
  const states = {new: '未学习', learning: '学习中', mastered: '已掌握'};
  const icons = {
    graph: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3V6h3M12 12v6h3',
    minus: 'M5 12h14', plus: 'M5 12h14M12 5v14',
    fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    locate: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
  };
  function svg(tag, attrs = {}, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text != null) el.textContent = text;
    return el;
  }
  function icon(key) {
    const el = svg('svg', {viewBox: '0 0 24 24', 'aria-hidden': true});
    el.append(svg('path', {d: icons[key]}));
    return el;
  }

  // Break invalid parent chains at the virtual root. Place leaves in DFS
  // order, then center each parent between its outermost children.
  function layout(topic, nodes) {
    const root = {data: topic, children: [], x: 0};
    const map = new Map(nodes.map((data, index) => [data.id, {data, index, children: []}]));
    for (const item of map.values()) {
      let parent = map.get(item.data.parentId);
      for (let p = parent; p; p = p.parent) {
        if (p === item) { parent = null; break; }
      }
      item.parent = parent || root;
      item.parent.children.push(item);
    }
    const order = [], stack = [root];
    let width = W, rows = 0;
    while (stack.length) {
      const item = stack.pop();
      order.push(item);
      width = Math.max(width, item.x + W);
      if (!item.children.length) item.y = rows++ * DY;
      for (let i = item.children.length - 1; i >= 0; i--) {
        const child = item.children[i];
        child.x = item.x + DX;
        stack.push(child);
      }
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const kids = order[i].children;
      if (kids.length) order[i].y = (kids[0].y + kids[kids.length - 1].y) / 2;
    }
    return {root, map, order, width, height: (rows - 1) * DY + H};
  }

  customElements.define('study-knowledge-graph', class extends HTMLElement {
    connectedCallback() { this.observer.observe(this); }
    disconnectedCallback() { this.observer.disconnect(); }
  });
  let lastView;

  window.studyGraph = function ({topic, nodes = [], selectedId, qas = [], docs = [], onSelect}) {
    const {root, map, order, width: cardWidth, height} = layout(topic, nodes);
    let width = cardWidth;
    const selected = map.get(selectedId);
    const ancestors = new Set();
    for (let p = selected; p; p = p.parent) ancestors.add(p);
    for (const item of order) item.qa = item.doc = 0;
    for (const q of qas) if (map.has(q.nodeId)) map.get(q.nodeId).qa++;
    for (const d of docs) if (map.has(d.nodeId)) map.get(d.nodeId).doc++;

    const host = document.createElement('study-knowledge-graph');
    const bar = document.createElement('div');
    bar.className = 'sg-bar';
    const heading = document.createElement('strong');
    heading.append(icon('graph'), '知识图谱');
    const count = document.createElement('span');
    count.textContent = `${nodes.length} 个节点`;
    bar.append(heading, count);
    const canvas = svg('svg', {class: 'sg-canvas', role: 'group', 'aria-label': '知识图谱，拖动平移，滚轮缩放'});
    const scene = svg('g');
    canvas.append(scene);
    host.append(bar, canvas);

    const links = new Set();
    function connect(a, b, related) {
      if (a.x > b.x) [a, b] = [b, a];
      const x = a.x + W, y = a.y + H / 2, end = b.y + H / 2;
      const same = a.x === b.x;
      const mid = same ? x + 34 : (x + b.x) / 2;
      if (same) width = Math.max(width, mid);
      const active = related ? a === selected || b === selected : ancestors.has(b);
      scene.append(svg('path', {
        class: `sg-edge${related ? ' sg-related' : ''}${active ? ' sg-active' : ''}`,
        d: `M${x} ${y} C${mid} ${y} ${mid} ${end} ${same ? x : b.x} ${end}`
      }));
    }
    for (const item of map.values()) {
      connect(item.parent, item, false);
      if (!Array.isArray(item.data.relatedIds)) continue;
      for (const id of item.data.relatedIds) {
        const other = map.get(id);
        if (!other || other === item) continue;
        const key = [item.index, other.index].sort().join(':');
        if (links.has(key)) continue;
        links.add(key);
        connect(item, other, true);
      }
    }
    if (links.size) {
      const legend = document.createElement('span');
      legend.className = 'sg-legend';
      legend.textContent = '关联';
      bar.append(legend);
    }

    const measure = document.createElement('canvas').getContext('2d');
    function label(text, x, meta = false) {
      measure.font = `${meta ? '400 11px' : '600 14px'} "Microsoft YaHei UI", "PingFang SC", sans-serif`;
      const space = W - x - 13;
      const attrs = {x, y: meta ? 42 : 22};
      if (meta) attrs.class = 'sg-meta';
      const length = measure.measureText(text).width;
      if (length <= space) return svg('text', attrs, text);
      // Preserve moderately long API names without shrinking the whole graph.
      if (!meta && length <= space * 1.32) {
        return svg('text', {...attrs, textLength: space, lengthAdjust: 'spacingAndGlyphs'}, text);
      }
      let result = '';
      for (const char of text) {
        if (measure.measureText(result + char + '…').width > space) break;
        result += char;
      }
      return svg('text', attrs, result + '…');
    }
    const mastered = nodes.filter(n => n.status === 'mastered').length;
    for (const item of order) {
      const isRoot = item === root, active = item === selected;
      const status = ['learning', 'mastered'].includes(item.data.status) ? item.data.status : 'new';
      const title = String(item.data.title || (isRoot ? '未命名专题' : '未命名节点'));
      const meta = isRoot ? `专题  ·  已掌握 ${mastered}/${nodes.length}` :
        [states[status], item.qa && `${item.qa} 问答`, item.doc && `${item.doc} 资料`].filter(Boolean).join(' · ');
      const group = svg('g', {
        class: `sg-card sg-${isRoot ? 'root' : status}${active ? ' sg-selected' : ''}`,
        transform: `translate(${item.x} ${item.y})`
      });
      group.append(svg('title', {}, `${title} · ${meta}`),
        svg('rect', {width: W, height: H, rx: 10}),
        label(title, 13), label(meta, isRoot ? 13 : 26, true));
      if (!isRoot) {
        group.append(svg('circle', {cx: 16, cy: 38, r: 3.5}));
        group.setAttribute('role', 'button');
        group.setAttribute('aria-label', `${title} · ${meta}`);
        group.setAttribute('aria-pressed', active);
        group.setAttribute('tabindex', '0');
        group.addEventListener('click', () => { if (!dragged) onSelect(item.data.id); });
        group.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(item.data.id);
          }
        });
        group.addEventListener('focus', () => {
          if (group.matches(':focus-visible') && !visible(item)) center(item);
        });
      }
      scene.append(group);
    }

    const zoomLabel = document.createElement('span');
    zoomLabel.className = 'sg-percent';
    function tool(label, key, action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', label);
      button.append(icon(key));
      button.addEventListener('click', action);
      bar.append(button);
      return button;
    }
    const minus = tool('缩小', 'minus', () => zoom(1 / 1.2));
    bar.append(zoomLabel);
    tool('放大', 'plus', () => zoom(1.2));
    tool('适配全部', 'fit', fit);
    tool('定位当前节点', 'locate', () => center(selected || root));
    minus.className = 'sg-first';

    let vw = 0, vh = 0, x = 0, y = 0, scale = 1, fitScale;
    function draw() {
      scene.setAttribute('transform', `translate(${x} ${y}) scale(${scale})`);
      zoomLabel.textContent = `${Math.max(1, Math.round(scale * 100))}%`;
      lastView = {id: topic.id, width, height, vw, vh, x, y, scale};
    }
    function fit() {
      scale = fitScale;
      x = (vw - width * scale) / 2;
      y = (vh - height * scale) / 2;
      draw();
    }
    function center(item, constrain = false) {
      scale = Math.max(1, scale);
      x = vw / 2 - (item.x + W / 2) * scale;
      y = vh / 2 - (item.y + H / 2) * scale;
      if (constrain) {
        const limit = (offset, space) => space >= 32 ? space / 2 : Math.max(space - 16, Math.min(16, offset));
        x = limit(x, vw - width * scale);
        y = limit(y, vh - height * scale);
      }
      draw();
    }
    function visible(item) {
      return x + item.x * scale >= 0 && x + (item.x + W) * scale <= vw &&
        y + item.y * scale >= 0 && y + (item.y + H) * scale <= vh;
    }
    function zoom(factor, px = vw / 2, py = vh / 2) {
      const next = Math.min(2.5, Math.max(Math.min(.25, fitScale), scale * factor));
      x = px - (px - x) * next / scale;
      y = py - (py - y) * next / scale;
      scale = next;
      draw();
    }
    host.observer = new ResizeObserver(() => {
      vw = canvas.clientWidth;
      vh = canvas.clientHeight;
      if (!vw || !vh) return;
      fitScale = Math.min(1.24, Math.max(1, vw - 48) / width, Math.max(1, vh - 26) / height);
      const v = lastView;
      if (v && v.id === topic.id && v.width === width && v.height === height && v.vw === vw && v.vh === vh) {
        ({x, y, scale} = v);
        if (selected && !visible(selected)) center(selected, true);
        else draw();
      } else if (fitScale < .7 || (vw < 520 && fitScale < .95)) center(selected || root, true);
      else fit();
    });

    // Pointer capture keeps drag listeners local, even outside the viewport.
    let drag, dragged = false;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag) return;
      dragged = false;
      drag = {id: e.pointerId, px: e.clientX, py: e.clientY, x, y};
    });
    canvas.addEventListener('pointermove', e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      if (!dragged) canvas.setPointerCapture(e.pointerId);
      dragged = true;
      x = drag.x + dx;
      y = drag.y + dy;
      draw();
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      canvas.addEventListener(type, e => {
        if (drag?.id === e.pointerId) drag = null;
      });
    }
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * .002), e.clientX - canvas.getBoundingClientRect().left,
        e.clientY - canvas.getBoundingClientRect().top);
    }, {passive: false});
    return host;
  };
})();
