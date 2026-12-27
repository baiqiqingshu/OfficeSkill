'use strict';

function dialogLayer(n) {
  return n.type === 'modal' || n.type === 'drawer';
}

function panelLayer(n) {
  return n.type === 'panel' || n.type === 'form-group';
}

// The editor, not just the painter, needs the same stable stacking order.
function sceneOrder(nodes) {
  return nodes.filter(n => !dialogLayer(n)).concat(nodes.filter(dialogLayer));
}

function flatLayers(nodes, root=true) {
  return (root ? sceneOrder(nodes) : nodes).flatMap(n =>
    n.children ? [n, ...flatLayers(n.children, false)] : [n]);
}

function framePadding(n) {
  const inset = n.padding ?? (panelLayer(n) ? 16 : dialogLayer(n) ? Math.min(20, Math.floor(n.width/8)) : 0);
  return Math.min(inset, Math.floor((n.width-1)/2));
}

function dialogMetrics(n) {
  const hint = n.value ? n.size + (n.children?.length ? n.gap ?? 12 : 0) : 0;
  return {header:Math.max(56,n.size+36), hint, footer:Math.max(68,n.size+54)};
}

function listHeader(n) {
  return n.text ? n.size+30 : 12;
}

// Estimate identically in a browser and in the standalone Node renderer.
function labelWidth(value, size) {
  return Array.from(String(value)).reduce((sum,c) => sum + (c.charCodeAt(0)<128 ? .6 : 1), 0)*size;
}

function pickerMetrics(n) {
  const top = n.text ? n.size+14 : 0;
  const pad = Math.min(8,n.width/10), trigger = Math.min(40,n.width/4);
  const room = n.width-2*pad-trigger;
  let row = 0, x = 0;
  const chips = n.items.map(item => {
    const width = Math.min(room, Math.ceil(labelWidth(item,n.size))+34);
    if (x && x+width > room) {
      row++;
      x = 0;
    }
    const chip = {x:x+pad, row, width};
    x += width+6;
    return chip;
  });
  return {top, trigger, chips, rows:row+1, height:top+10+(row+1)*(n.size+20)};
}

function tablePageSize(n) {
  // Leave room for the header and the canvas's default vertical padding.
  return n.pageSize ?? Math.max(1,Math.floor((16384-40)/(n.rowHeight ?? 32))-1);
}

function tableBodyCount(n) {
  const view = n._tableView;
  if (view) return view.indices.length || (view.filtered ? 1 : 0);
  return Math.min(tablePageSize(n),n.rows?.length ?? 0);
}

function tableRows(n) {
  return n._tableView?.indices.map(i => n.rows[i]) ?? n.rows.slice(0,tablePageSize(n));
}

// All computed properties belong to the editor's detached render copy.
function layout(spec, theme, parent=null) {
  if (!parent) {
    const layers = flatLayers(spec.nodes);
    const tables = new Map(layers.filter(n => n.type === 'table').map(n => [n.id,n]));
    for (const n of layers) {
      if (n.type !== 'pagination' || !n.tableId || !tables.has(n.tableId)) continue;
      const table = tables.get(n.tableId);
      const total = table.rows.length, pages = Math.max(1,Math.ceil(total/tablePageSize(table)));
      n.text ??= `共 ${total} 条`;
      n.items ??= Array.from({length:Math.min(5,pages)},(_,i) => String(i+1));
    }
  }
  const W = spec.width ?? 960;
  const themeRadius = parseInt(theme.radius,10);
  const radius = Number.isFinite(themeRadius) ? Math.max(0,Math.min(8,themeRadius)) : 8;
  const {padding=Math.min(20,Math.floor((W-1)/2)), gap=12} = spec.layout ?? {};
  const dialog = parent && dialogLayer(parent) ? dialogMetrics(parent) : null;
  const head = dialog ? dialog.header+dialog.hint : parent && panelLayer(parent) && parent.text ? parent.size+gap : 0;
  const side = parent ? null : spec.nodes.find(n => n.type === 'sidebar' && !n.floating);
  const extendSide = side && side.height == null;
  const left = padding + (side ? (side.width ?? 196) : 0);
  const space = Math.max(1, W-left-padding);
  const overlays = [];
  let nextY = padding+head, bottom = nextY, overlayBottom = 0, previous;
  let line = [], used = 0;
  const grouped = parent?.type === 'form-group';
  const requested = parent?.columns ?? (parent?.type === 'grid' || grouped ? 2 : 0);
  const minCell = parent?.minCell ?? (grouped ? 200 : 160);
  const columns = Math.min(requested, Math.max(1, Math.floor((space+gap)/(minCell+gap))));

  // A container's intrinsic height is known only after allocating its width.
  function measure(n) {
    if (n.type === 'person-picker' && !n.height) n.height = pickerMetrics(n).height;
    if (!n.children?.length && !dialogLayer(n)) return;
    const frame = {nodes:n.children, width:n.width, layout:{padding:framePadding(n), gap:n.gap ?? 12}};
    layout(frame, theme, n);
    if (!n.floating || !n.height) n.height = Math.max(n.height,frame.height);
  }

  // Reserve fixed widths first, then divide remaining pixels without rounding drift.
  function flush() {
    if (!line.length) return;
    let x = left, free = space-used;
    let weight = line.reduce((sum, item) => sum+item.weight, 0);
    for (const {n, min, weight:share} of line) {
      const extra = share ? Math.floor(free*share/weight) : 0;
      free -= extra;
      weight -= share;
      n.width = min+extra;
      measure(n);
      n.x ??= x;
      x += n.width+gap;
    }
    const height = Math.max(...line.map(({n}) => n.height));
    for (const {n} of line) {
      n.y ??= nextY+(columns || parent?.type === 'split' ? 0 : Math.floor((height-n.height)/2));
      bottom = Math.max(bottom, n.y+n.height);
    }
    // Dragging changes the painted position, not the row's original slot.
    nextY += height+gap;
    previous = null;
    line = [];
    used = 0;
  }
  for (const n of spec.nodes) {
    n.size ??= n.type === 'text' ? 20 : 14;
    const size = n.size;
    const count = n.items?.length ?? 0;
    const listTop = listHeader(n);
    const defaults = {
      text: [Math.min(space, Math.max(160, (n.text?.length ?? 0)*size+12)), size + 14, theme.bg, theme.ink],
      button: [108, 34, theme.primary, theme['primary-ink']],
      input: [240, 34, theme.surface, theme.muted],
      rect: [space, 100, theme.surface, theme.ink],
      stat: [224, 82, theme.surface, theme.ink],
      field: [space, n.readonly ? 56 : 72, theme.surface, theme.ink],
      panel: [space, 0, theme.surface, theme.ink],
      'form-group': [space, 0, theme.surface, theme.ink],
      grid: [space, 0, parent?.fill ?? theme.bg, theme.ink],
      split: [space, 0, parent?.fill ?? theme.bg, theme.ink],
      modal: [520, 0, theme.surface, theme.ink],
      drawer: [420, 0, theme.surface, theme.ink],
      tree: [space, listTop+count*(size+16)+12, theme.surface, theme.ink],
      steps: [space, listTop+size+54, theme.surface, theme.ink],
      timeline: [space, listTop+count*(size+26)+12, theme.surface, theme.ink],
      'person-picker': [space, 0, theme.surface, theme.ink],
      upload: [space, 78+size+(n.value ? size+6 : 0), theme.surface, theme.ink],
      table: [space, (n.rowHeight ?? 32)*(1+tableBodyCount(n)), theme.surface, theme.ink],
      sidebar: [196, 98+count*40, theme.surface, theme.muted],
      tabs: [Math.min(space, count*104), 36, theme['surface-2'], theme.muted],
      search: [260, 34, theme.surface, theme.muted],
      select: [156, 34, theme.surface, theme.ink],
      date: [156, 34, theme.surface, theme.ink],
      badge: [100, 28, theme.soft, theme.primary],
      switch: [148, 34, theme.surface, theme.ink],
      progress: [space, 54, theme.surface, theme.ink],
      pagination: [space, 36, parent?.fill ?? theme.bg, theme.muted],
      'line-chart': [space, 192, theme.surface, theme.ink],
      'bar-chart': [space, Math.max(164, 56+count*26), theme.surface, theme.ink]
    };
    const [width, height, fill, color] = defaults[n.type];
    const autoHeight = n.height == null;
    if (dialogLayer(n) || panelLayer(n) || n.type === 'grid' || n.type === 'split') n.children ??= [];
    if (dialogLayer(n)) {
      n.text ??= n.type === 'modal' ? '对话框' : '抽屉';
      n.action ??= '确定';
      n.cancel ??= '取消';
      n.radius ??= n.type === 'modal' ? radius : 0;
    }
    if (n.type === 'form-group') n.text ??= '表单分组';
    if (n.type === 'upload') n.text ??= '上传文件';
    n.height ??= height;
    n.radius ??= n.type === 'sidebar' ? 0 : n.type === 'badge' ? Math.min(3,radius) :
      height <= 44 && !panelLayer(n) || n.type === 'field' || n.type === 'table' ? Math.min(5,radius) : radius;
    n.fill ??= fill;
    n.color ??= color;
    if (!parent && dialogLayer(n)) {
      const modal = n.type === 'modal';
      const margin = modal ? Math.min(padding,Math.floor(W/16)) : 0;
      n.width ??= Math.max(1,Math.min(width,W-2*margin,n.floating ? W-(n.x ?? 0) : W));
      if (!n.floating) n.width = Math.min(n.width,W);
      n.x ??= Math.max(0, modal ? Math.floor((W-n.width)/2) : W-n.width);
      if (!n.floating) n.x = Math.min(n.x,W-n.width);
      measure(n);
      overlayBottom = Math.max(overlayBottom, (n.y ?? 2*margin)+n.height);
      overlays.push({n, autoHeight});
      continue;
    }
    if (n.floating) {
      n.x ??= n.type === 'sidebar' ? 0 : left;
      n.y ??= n.type === 'sidebar' ? 0 : padding+head;
      n.width ??= Math.max(1,Math.min(width,W-n.x));
      measure(n);
      bottom = Math.max(bottom,n.y+n.height);
      continue;
    }
    if (n === side) {
      n.x ??= 0;
      n.y ??= 0;
      n.width ??= width;
      continue;
    }
    if (columns) {
      if (line.length === columns) flush();
      const available = space-(columns-1)*gap;
      const min = Math.floor(available*(line.length+1)/columns)-Math.floor(available*line.length/columns);
      used += (line.length ? gap : 0)+min;
      line.push({n,min,weight:0});
      continue;
    }
    const split = parent?.type === 'split';
    if (!split && line.length && line[0].n.row !== n.row) flush();
    if (split || n.row) {
      const min = Math.min(space, n.width ?? n.minWidth ?? 120);
      if (line.length && used+gap+min > space) flush();
      used += (line.length ? gap : 0)+min;
      line.push({n, min, weight:n.width ? 0 : n.grow ?? 1});
    } else {
      const positioned = n.x != null && n.y != null;
      n.x ??= left;
      n.y ??= nextY;
      n.width ??= Math.min(space, Math.max(1,width));
      if (parent) n.width = Math.min(space,n.width);
      measure(n);
      bottom = Math.max(bottom, n.y+n.height);
      // Legacy hand-positioned companions can sit beside the preceding flow item.
      const beside = positioned && previous && n.x >= previous.x+previous.width &&
        n.y < previous.y+previous.height && n.y+n.height > previous.y;
      nextY = beside ? Math.max(nextY,n.y+n.height+gap) : nextY+n.height+gap;
      previous = n;
    }
  }
  flush();
  const content = Math.max(bottom,nextY-gap)+padding+(dialog?.footer ?? 0);
  const H = spec.height ?? Math.max(parent ? 1 : 576, content, side?.height ?? 0, overlayBottom);
  for (const {n, autoHeight} of overlays) {
    if (!n.floating) n.height = Math.min(n.height,H);
    else if (autoHeight) n.height = Math.min(n.height,Math.max(1,H-(n.y ?? 0)));
    const room = Math.max(0,H-n.height);
    n.y ??= n.type === 'drawer' ? 0 : Math.floor(room/2);
    if (!n.floating) n.y = Math.min(n.y,room);
    if (autoHeight && n.type === 'drawer') n.height = Math.max(1,H-n.y);
  }
  if (extendSide) side.height = H;
  Object.assign(spec, {width:W, height:H});
}

// Each visible label points directly at its source, including individual table cells.
function labels(n) {
  if (['rect','grid','split'].includes(n.type)) return [];
  if (n.type === 'table') return [n.columns, ...tableRows(n)].flatMap((row, r) => {
    const source = r ? (n._tableView?.indices[r-1] ?? r-1)+1 : 0;
    return row.map((_, c) => ({obj:row, key:c, part:source*n.columns.length+c,
      title:`${source ? `第 ${source} 行` : '表头'} · 第 ${c+1} 列`}));
  });
  const parts = [{obj:n, key:'text', title:'标题'}];
  if (dialogLayer(n)) return [...parts, {obj:n, key:'value', title:'说明'},
    {obj:n, key:'action', title:'主要按钮'}, {obj:n, key:'cancel', title:'取消按钮'}];
  if (n.type === 'upload') parts.push({obj:n, key:'value', title:'提示语'});
  if (['stat','field'].includes(n.type)) parts.push({obj:n, key:'value', title:'数值或内容'});
  if (n.type === 'tabs') parts.length = 0;
  if (Array.isArray(n.items)) n.items.forEach((_, i) =>
    parts.push({obj:n.items, key:i, title:`第 ${i+1} 项`}));
  return parts;
}

function xml(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
}

function svg(group, tag, attrs, content='') {
  const fields = Object.entries(attrs).map(([key, value]) => `${key}="${xml(value)}"`);
  group.push(`<${tag} ${fields.join(' ')}>${xml(content)}</${tag}>`);
}

// Paths share a centred 20px view box. Do not infer business state from an icon.
const canvasGlyphs = {
  home:'M-8 -1L0 -8L8 -1V8H2V2H-2V8H-8Z',
  list:'M-7 -8H7V8H-7Z M-3 -4H3 M-3 0H3 M-3 4H1',
  cube:'M0 -9L8 -5V5L0 9L-8 5V-5Z M-8 -5L0 -1L8 -5 M0 -1V9',
  bars:'M-8 8H8 M-6 4V-2 M0 4V-8 M6 4V-5',
  tune:'M-8 -5H-4M0 -5H8M-8 5H0M4 5H8 M-4 -5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M0 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
  person:'M-4 -4a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M-8 8Q-7 2 0 2T8 8',
  clock:'M-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0 M0 -4V0L3 2',
  money:'M-6 -8L0 -2L6 -8 M-6 -2H6 M-6 2H6 M0 -2V8',
  check:'M-8 0L-3 5L8 -6',
  add:'M-7 0H7 M0 -7V7',
  edit:'M-8 8L-7 3L4 -8L8 -4L-3 7Z M1 -5L5 -1',
  send:'M-8 -2L8 -8L2 8L-1 1Z M-1 1L8 -8',
  download:'M0 -8V3M-4 -1L0 3L4 -1M-8 4V8H8V4'
};

function canvasSymbol(label, fallback) {
  if (/首页|工作台|概览|主页/.test(label)) return 'home';
  if (/配置|管理设置|设置|偏好/.test(label)) return 'tune';
  if (/金额|预算|成本|收入|支出/.test(label)) return 'money';
  if (/待办|待审|待我|时间|耗时|延迟/.test(label)) return 'clock';
  if (/通过|成功|完成/.test(label)) return 'check';
  if (/用户|人员|成员|客户/.test(label)) return 'person';
  if (/分析|统计|监控|报表|趋势/.test(label)) return 'bars';
  if (/物资|资产|库存|产品|设备/.test(label)) return 'cube';
  if (/申请|订单|记录|清单/.test(label)) return 'list';
  return fallback;
}

function draw(n, cursor, theme, clipId) {
  const index = cursor.index++;
  const {width:w, height:h, size, type} = n;
  const accent = typeof n.accent === 'string' && /^#[0-9a-f]{6}$/i.test(n.accent) ? n.accent : theme.primary;
  const g = [];
  const parts = labels(n);
  function text(i, x, y, width, font=size, weight=400, color=n.color, anchor='start', bind, numeric=false, attrs={}) {
    const part = typeof i === 'number' ? parts[i] : null;
    const value = String(part ? part.obj[part.key] ?? '' : i);
    const fit = labelWidth(value,font) > width ? {textLength:Math.max(1,width), lengthAdjust:'spacingAndGlyphs'} : {};
    svg(g, 'text', {x, y, fill:color, 'font-size':font, 'font-weight':weight, ...fit, ...attrs,
      'data-part':bind ?? part?.part ?? (part ? i : 0), 'dominant-baseline':'central', 'text-anchor':anchor,
      ...(cursor.editable && (part || numeric) ? {'data-edit':numeric ? 'number' : 'text'} : {})}, value);
  }
  function box(x, y, width, height, fill, rx=6, attrs={}) {
    svg(g, 'rect', {x,y,width:Math.max(0,width),height:Math.max(0,height),fill,rx,...attrs});
  }
  function path(d, stroke=theme.muted, width=1.6, attrs={}) {
    svg(g, 'path', {d, stroke, fill:'none', 'stroke-width':width, 'stroke-linecap':'round', 'stroke-linejoin':'round', ...attrs});
  }
  function icon(d, x, y, stroke, scale=1, part=0) {
    path(d,stroke,1.6,{transform:`translate(${x} ${y}) scale(${scale})`, 'data-part':part});
  }
  const active = n.active ?? 0;
  const count = n.items?.length ?? 0;
  const field = ['input','search','date','select'].includes(type);
  const dialog = dialogLayer(n);
  const card = panelLayer(n) || ['stat','line-chart','bar-chart','tree','steps','timeline'].includes(type);
  const framed = card || dialog || type === 'table' || type === 'sidebar';
  svg(g, 'rect', {width:w, height:h, rx:Math.min(n.radius,h/2), fill:type === 'text' ? 'transparent' : n.fill,
    stroke:field || type === 'upload' ? theme['line-strong'] : framed ? theme.border : 'none',
    ...(type === 'upload' ? {'stroke-dasharray':'6 5'} : {})});
  // Inset highlights keep selection bounds and exported dimensions identical.
  if ((type === 'button' || card || dialog) && h > 6 && w > 6) {
    box(1,1,w-2,h-2,'none',Math.max(0,n.radius-1),{
      stroke:type === 'button' ? n.color : theme['primary-ink'],
      'stroke-opacity':type === 'button' ? .2 : .45,'pointer-events':'none'});
  }
  if (n.children) {
    const pad = framePadding(n);
    let bodyTop = 0, bodyEnd = h;
    if (dialog) {
      const {header, footer, hint} = dialogMetrics(n);
      const scale = Math.min(1,h/(header+footer+hint+2*pad));
      const font = size*scale;
      const inset = Math.min(Math.max(16,pad),w/8);
      const room = w-2*inset, close = Math.min(scale,room/36);
      const titleY = header*scale/2;
      bodyTop = (header+(n.value ? pad+size : 0))*scale;
      bodyEnd = h-footer*scale;
      text(0,inset,titleY,room-32*close,(size+2)*scale,650);
      const closeX = w-inset-14*close;
      box(closeX-14*close,titleY-14*close,28*close,28*close,theme['surface-2'],8,
        {'data-part':0,'data-action':'close','aria-label':'关闭'});
      path('M-5 -5L5 5 M-5 5L5 -5',theme.muted,1.7,{
        transform:`translate(${closeX} ${titleY}) scale(${close})`,'data-part':0,'data-action':'close'});
      path(`M0 ${header*scale}H${w} M0 ${bodyEnd}H${w}`,theme.border,1);
      if (n.value) text(1,pad,bodyTop-font/2,w-2*pad,font,400,theme.muted);

      const gap = Math.min(12,room/8);
      const width = Math.min((room-gap)/2,Math.max(84,labelWidth(n.action,font)+32,labelWidth(n.cancel,font)+32));
      for (const part of [3,2]) {
        const primary = part === 2;
        const action = {'data-action':primary ? 'confirm' : 'cancel'};
        const x = w-inset-width-(primary ? 0 : width+gap);
        svg(g,'rect',{x,y:bodyEnd+16*scale,width,height:(footer-32)*scale,rx:5,'data-part':part,...action,
          fill:primary ? theme.primary : n.fill,stroke:primary ? 'none' : theme['line-strong']});
        text(part,x+width/2,(h+bodyEnd)/2,width-16,font,600,primary ? theme['primary-ink'] : n.color,'middle',part,false,action);
      }
    } else if (panelLayer(n) && n.text) {
      const mark = type === 'form-group' && w-2*pad > 60 ? 12 : 0;
      if (mark) box(pad,pad,3,size,theme.primary,1);
      if ((n.gap ?? 12) >= 6 && w > 2*pad)
        path(`M${pad} ${pad+size+(n.gap ?? 12)/2}H${w-pad}`,theme.border,1);
      text(0,pad+mark,pad+size/2,w-2*pad-mark,size,650);
    }
    for (const child of n.children) {
      // Keep fixed-height dialogs' chrome visible without adding selection groups.
      let cut;
      if (dialog && (child.y < bodyTop || child.y+child.height > bodyEnd || child.x+child.width > w)) {
        const y = Math.max(0,bodyTop-child.y), rect = [];
        cut = `ucd-body-${cursor.index}`;
        svg(rect,'rect',{y,width:Math.max(0,w-child.x),height:Math.max(0,bodyEnd-child.y-y)});
        g.push(`<clipPath id="${cut}">${rect.join('')}</clipPath>`);
      }
      g.push(draw(child,cursor,theme,cut));
    }
  } else if (type === 'tree' || type === 'steps' || type === 'timeline') {
    const pad = Math.min(20,w/10);
    const top = Math.min(listHeader(n),h/2);
    const body = Math.max(1,h-top-Math.min(12,h/4));
    if (n.text) text(0,pad,top/2+2,w-2*pad,Math.min(size+2,top*.7),600);
    if (type === 'steps') {
      const cell = (w-2*pad)/count;
      const r = Math.min(13,cell/3,body*.24), cy = top+body*.27;
      const edge = r+Math.min(6,cell/12);
      n.items.forEach((_,i) => {
        const cx = pad+(i+.5)*cell;
        const done = i < active, current = i === active;
        const stroke = i <= active ? theme.primary : theme['line-strong'];
        if (i) path(`M${cx-cell+edge} ${cy}H${cx-edge}`,stroke);
        svg(g,'circle',{cx,cy,r,stroke,'stroke-width':1.5,'data-part':i+1,
          fill:current ? theme.primary : done ? theme.soft : n.fill});
        if (done) icon('M-5 0l3 3 7 -7',cx,cy,theme.primary,r/12,i+1);
        else text(String(i+1),cx,cy,2*r-4,Math.min(size,r+1),600,
          current ? theme['primary-ink'] : theme.muted,'middle',i+1);
        text(i+1,cx,top+body*.8,cell-8,Math.min(size,body*.32),current ? 650 : 400,
          current ? theme.primary : done ? n.color : theme.muted,'middle');
      });
    } else {
      const step = body/count, cx = pad+Math.min(7,w*.07);
      const font = Math.min(size,step*.65);
      if (type === 'timeline') {
        const start = top+step/2, labelX = cx+Math.min(18,w*.18);
        if (count > 1) path(`M${cx} ${start}v${step*(count-1)}`,theme['line-strong']);
        if (active) path(`M${cx} ${start}v${step*active}`,theme.primary);
        n.items.forEach((_,i) => {
          const cy = start+i*step, current = i === active;
          const r = Math.min(current ? 6 : 4,step*.22,w*.06);
          svg(g,'circle',{cx,cy,r,fill:i < active ? theme.primary : n.fill,'data-part':i+1,
            stroke:i <= active ? theme.primary : theme['line-strong'],'stroke-width':2});
          if (current) svg(g,'circle',{cx,cy,r:r*.42,fill:theme.primary,'data-part':i+1});
          text(i+1,labelX,cy,w-labelX-pad,font,current ? 650 : 400,
            current ? theme.primary : i < active ? n.color : theme.muted);
        });
      } else {
        const levels = n.levels ?? n.items.map((_,i) => i ? 1 : 0);
        const indent = Math.min(22,w*.45/levels.reduce((max,v) => Math.max(max,v),1));
        const ancestors = [];
        box(pad/2,top+active*step+1,w-pad,step-2,theme.soft,4);
        levels.forEach((level,i) => {
          const x = cx+level*indent, y = top+(i+.5)*step;
          const ink = i === active ? theme.primary : n.color;
          while (ancestors.length && ancestors[ancestors.length-1].level >= level) ancestors.pop();
          const parent = ancestors[ancestors.length-1];
          if (parent) {
            path(`M${parent.x} ${parent.last}V${y}H${Math.max(parent.x,x-8)}`,theme['line-strong'],1);
            parent.last = y;
          }
          const open = levels[i+1] > level;
          if (open) ancestors.push({level,x,last:y+Math.min(8,step/3)});
          if (open || level === 0) {
            icon(open ? 'M-4 -2l4 4 4 -4' : 'M-2 -4l4 4 -4 4',x,y,ink,Math.min(1,step/14),i+1);
          } else svg(g,'circle',{cx:x,cy:y,r:2.5,fill:i === active ? theme.primary : theme.muted,'data-part':i+1});
          const labelX = x+Math.min(14,w*.14);
          text(i+1,labelX,y,w-labelX-pad,font,i === active ? 650 : 400,ink);
        });
      }
    }
  } else if (type === 'person-picker') {
    const {top, trigger, chips, rows} = pickerMetrics(n);
    if (n.text) text(0,0,top/2-4,w,size,500,theme.muted);
    svg(g,'rect',{x:1,y:top+1,width:Math.max(1,w-2),height:Math.max(1,h-top-2),rx:9,
      fill:n.fill,stroke:theme['line-strong']});
    const pitch = Math.max(1,(h-top-10)/rows), chipH = Math.min(size+14,Math.max(1,pitch-6));
    chips.forEach(({x,row,width},i) => {
      const y = top+5+(row+.5)*pitch, selected = i === active;
      const ink = selected ? theme.primary : n.color;
      box(x,y-chipH/2,width,chipH,selected ? theme.soft : theme['surface-2'],4);
      const compact = width < 40;
      text(i+1,x+(compact ? width/2 : 10),y,width-(compact ? 6 : 32),Math.min(size,chipH*.7),
        selected ? 600 : 400,ink,compact ? 'middle' : 'start');
      if (!compact) icon('M-3 -3L3 3 M-3 3L3 -3',x+width-12,y,selected ? theme.primary : theme.muted,Math.min(1,chipH/12),i+1);
    });
    icon('M-6 -4a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0 M-9 7v-1a5 5 0 0 1 5 -5h3a5 5 0 0 1 5 5v1 M5 -3h6 M8 -6v6',
      w-trigger/2,(top+h)/2,theme.muted,Math.min(1,trigger/28));
  } else if (type === 'upload') {
    const hint = n.value ? size+6 : 0;
    const scale = Math.min(1,h/(78+size+hint));
    const y = (h+(32-hint)*scale)/2;
    icon('M0 4V-10 M-6 -4L0 -10L6 -4 M-10 3v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2 -2V3',
      w/2,y-(size/2+22)*scale,theme.primary,Math.min(scale,w/28));
    text(0,w/2,y,w-24,size*scale,600,n.color,'middle');
    if (n.value) text(1,w/2,y+hint*scale,w-24,size*scale,400,theme.muted,'middle');
  } else if (type === 'field') {
    text(0,0,10,w,size*.93,500,n.color === theme.ink ? theme.muted : n.color);
    if (!n.readonly) {
      box(1,28,w-2,h-30,n.fill,n.radius,{stroke:theme['line-strong'],'data-part':1});
    } else if (h >= 56) path(`M0 ${h-1}H${w}`,theme.border,1);
    text(1,n.readonly ? 0 : 13,n.readonly ? 37 : (h+26)/2,w-(n.readonly ? 0 : 26),size,n.readonly ? 600 : 400);
  } else if (type === 'sidebar') {
    const top = Math.min(86,h*.4), scale = Math.min(top/86,w/104);
    box(20*scale,26*scale,34*scale,34*scale,theme.primary,6*scale);
    icon('M-10 -4L0 -9L10 -4L0 1Z M-10 1L0 6L10 1 M-7 7L0 10L7 7',
      37*scale,43*scale,theme['primary-ink'],scale);
    text(0,65*scale,top/2,w-76*scale,Math.min(size+2,top*.35),700,theme.ink);
    path(`M${18*scale} ${top*.9}H${w-18*scale}`,theme.border,1);
    const icons = ['home','list','cube','bars','person','tune'];
    const pitch = Math.min(48,(h-top)/count), unit = Math.min(1,pitch/38,w/95);
    n.items.forEach((label,i) => {
      const y = top+(i+.5)*pitch, selected = i === active;
      const ink = selected ? theme.primary : n.color;
      const attrs = {'data-part':i+1};
      box(0,y-pitch/2,w,pitch,'transparent',0,attrs);
      if (selected) {
        box(12*unit,y-pitch*.42,w-24*unit,pitch*.84,theme.soft,4,attrs);
        box(12*unit,y-9*unit,3*unit,18*unit,ink,2,attrs);
      }
      icon(canvasGlyphs[canvasSymbol(label,icons[i%icons.length])],36*unit,y,ink,unit,i+1);
      text(i+1,56*unit,y,w-74*unit,Math.min(size,pitch*.65),selected ? 650 : 500,ink);
    });
  } else if (n._tableControl) {
    // The preview mounts a native control over this background.
  } else if (type === 'tabs' || type === 'pagination') {
    const pages = type === 'pagination';
    const cell = pages ? Math.min(40,w/(count+2)) : w/count;
    const start = pages ? w-count*cell : 0;
    if (pages) text(0,0,h/2,start-12);
    n.items?.forEach((_, i) => {
      const x = start+i*cell;
      const part = i+(pages ? 1 : 0), attrs = {'data-part':part};
      box(x,0,cell,h,'transparent',0,attrs);
      if (i === active) {
        box(x+3,3,cell-6,h-6,pages ? theme.primary : theme.soft,4,attrs);
        if (!pages) box(x+6,h-2,cell-12,2,theme.primary,1,attrs);
      } else if (!pages && i && i-1 !== active) {
        path(`M${x} ${h*.32}V${h*.68}`,theme['line-strong'],1,attrs);
      }
      const ink = i !== active ? n.color : pages ? theme['primary-ink'] : theme.primary;
      text(part,x+cell/2,h/2,cell-14,size,i === active ? 650 : 500,ink,'middle');
    });
  } else if (field) {
    const x = w-24, y = h/2;
    if (type === 'select') {
      if (w > 100) path(`M${x-16} ${y*.6}V${y*1.4}`,theme.border,1);
      path(`M${x-4} ${y-2}l5 5 5-5`);
    }
    if (type === 'date') path(`M${x-7} ${y-6}h15v14h-15z m0 4h15 M${x-4} ${y-8}v4m8-4v4`);
    if (type === 'search') path(`M26 ${y+4}l5 5 M28 ${y}a6.5 6.5 0 1 0-13 0a6.5 6.5 0 1 0 13 0`);
    text(0,type === 'search' ? 42 : 14,y,w-(type === 'input' ? 28 : 56));
  } else if (type === 'switch') {
    text(0,12,h/2,w-70);
    box(w-50,h/2-11,38,22,n.checked ? theme.primary : theme['line-strong'],11);
    const cx = w-(n.checked ? 23 : 39);
    svg(g,'circle',{cx,cy:h/2+1,r:8.5,fill:theme.ink,opacity:.16});
    svg(g,'circle',{cx,cy:h/2,r:8.5,fill:n.checked ? theme['primary-ink'] : theme.surface});
    if (n.checked) icon(canvasGlyphs.check,cx,h/2,theme.primary,.54);
  } else if (type === 'progress') {
    text(0,20,h*.29,w-88);
    text(`${n.value}%`,w-20,h*.29,54,size,600,theme.primary,'end',0,true);
    box(20,h*.66-4,w-40,8,theme['surface-2']);
    box(20,h*.66-4,(w-40)*n.value/100,8,theme.primary);
  } else if (type === 'bar-chart' || type === 'line-chart') {
    const bars = type === 'bar-chart';
    icon(bars ? canvasGlyphs.bars : 'M-8 5L-3 -2L2 2L8 -6 M3 -6H8V-1',28,24,accent);
    text(0,46,24,w-66,size+2,650);
    if (w > 40 && h >= 100) path(`M20 44.5H${w-20}`,theme.border,1);
    const max = Math.max(...n.values) || 1;
    if (type === 'bar-chart') {
      const step = (h-56)/count;
      const left = Math.min(w*.34,120), right = Math.min(w*.3,Math.max(78,labelWidth(max.toLocaleString('en-US'),size)+32));
      const thick = Math.max(1,Math.min(10,step*.36));
      n.values.forEach((v,i) => {
        const y = 48+(i+.5)*step, attrs = {'data-part':i+1};
        text(i+1,20,y,left-28,size,500,theme.muted);
        box(left,y-thick/2,w-left-right,thick,theme['surface-2'],2,attrs);
        box(left,y-thick/2,(w-left-right)*(v/max),thick,accent,2,{...attrs,opacity:v === max ? 1 : .76});
        text(v.toLocaleString('en-US',{maximumSignificantDigits:15}),w-20,y,right-28,size,600,n.color,'end',i+1,true);
      });
    } else {
      const left = Math.min(w*.28,64), right = Math.min(36,w*.14);
      const dx = (w-left-right)/(count-1);
      const magnitude = 10**Math.floor(Math.log10(max/4)) || 1;
      const top = Math.ceil(max/4/magnitude)*magnitude*4 || max;
      for (let i=0;i<=4;i++) {
        const y = h-40-(h-98)*i/4;
        path(`M${left} ${y}H${w-right}`,theme.border,1,i ? {'stroke-dasharray':'4 4'} : {});
        const tick = Number((top*i/4).toPrecision(6));
        text(String(tick),left-10,y,left-20,12,400,theme.muted,'end');
      }
      const points = n.values.map((v,i) => [left+i*dx,h-40-(h-98)*(v/top)]);
      svg(g,'path',{d:`M${points.join('L')}V${h-40}H${left}Z`,fill:accent,'fill-opacity':.06});
      path('M'+points.join('L'),accent,2);
      points.forEach(([x,y],i) => {
        const last = i === count-1;
        if (last) svg(g,'circle',{cx:x,cy:y,r:8,fill:accent,opacity:.14,'data-part':i+1});
        svg(g,'circle',{cx:x,cy:y,r:Math.min(last ? 4 : 2.5,dx*.35),stroke:accent,'stroke-width':1.5,
          fill:last ? accent : n.fill,'data-part':i+1});
        text(i+1,x,h-18,Math.min(dx-4,2*right-4),12,last ? 600 : 400,last ? accent : theme.muted,'middle');
      });
    }
  } else if (type === 'table') {
    const rows = tableRows(n);
    const bodyCount = tableBodyCount(n);
    const cw = w/n.columns.length, rh = h/(bodyCount+1);
    const pad = Math.min(12,cw*.1);
    const measurement = /^[¥￥$€]?\s*[+−-]?\d[\d,]*(?:\.\d+)?\s*(?:%|‰|ppm|nm|[μµu]m|mm|℃|°C|ms|s|min|h|片|批)?$/i;
    const numeric = n.columns.map((_,c) => {
      if (c === n.linkColumn || (!c && n.levels)) return false;
      let detected = false;
      for (const row of rows) {
        const value = row[c];
        if (value == null || value === '' || value === '-' || value === '—') continue;
        if (typeof value !== 'number' && !measurement.test(String(value).trim())) return false;
        detected = true;
      }
      return detected;
    });
    box(0,0,w,rh,theme['surface-2'],n.radius);
    if (bodyCount) box(0,rh/2,w,rh/2,theme['surface-2'],0);
    if (bodyCount && !rows.length) {
      path(`M0 ${rh}H${w}`,theme.border,1);
      text('没有匹配记录',w/2,rh*1.5,w-2*pad,size,400,theme.muted,'middle');
    }
    parts.forEach(({part}, i) => {
      const r = Math.floor(i/n.columns.length), c = i%n.columns.length;
      if (!c && r) path(`M0 ${Math.floor(r*rh)+.5}H${w}`,r === 1 ? theme['line-strong'] : theme.border,1);
      if (!r && c) path(`M${c*cw} ${rh*.36}V${rh*.64}`,theme['line-strong'],1);
      let x = c*cw+pad, available = cw-2*pad;
      const y = (r+.5)*rh;
      box(c*cw,r*rh,cw,rh,'transparent',0,{'data-part':part});
      if (r && !c && n.levels) {
        const index = n._tableView?.indices[r-1] ?? r-1;
        const level = n.levels[index];
        const slot = Math.min(18,available*.35,rh);
        const inset = Math.min(slot*level,available*.4);
        if (n.levels[index+1] > level && !n._tableView?.filtered) {
          const open = !n._tableView?.closed.has(index);
          icon(open ? 'M-4 -2l4 4 4 -4' : 'M-2 -4l4 4 -4 4',x+inset+slot/2,y,theme.muted,slot/18,part);
          if (n._tableView) box(x+inset,y-rh/2,slot,rh,'transparent',0,
            {'data-control':'toggle','data-row':index,role:'button',tabindex:0,
              'aria-label':`${open ? '折叠' : '展开'} ${rows[r-1][0]}`,'aria-expanded':String(open),cursor:'pointer'});
        }
        x += inset+slot;
        available -= inset+slot;
      }
      const tone = r && n.badges?.[rows[r-1][c]];
      if (['success','warning','danger'].includes(tone)) {
        const height = Math.min(rh*.7,size+7), font = Math.min(size*.92,height*.75);
        const width = Math.min(available,labelWidth(rows[r-1][c],font)+24), dot = width >= 42;
        if (numeric[c]) x += available-width;
        box(x,y-height/2,width,height,theme[tone+'-soft'],3,{'data-part':part});
        if (dot) svg(g,'circle',{cx:x+9,cy:y,r:2.5,fill:theme[tone],'data-part':part});
        text(i,x+width/2+(dot ? 5 : 0),y,width-(dot ? 22 : 10),font,600,theme[tone],'middle');
      } else {
        const link = r && c === n.linkColumn;
        text(i,numeric[c] ? x+available : x,y,available,r ? size : size*.94,
          !r || link ? 600 : !c || numeric[c] ? 500 : 400,link ? theme.primary : n.color,
          numeric[c] ? 'end' : 'start');
      }
    });
  } else if (type === 'stat') {
    const delta = typeof n.delta === 'string' && n.delta.length <= 32 ? n.delta.trim() : '';
    const points = Array.isArray(n.sparkline) ? n.sparkline.slice(-96).filter(Number.isFinite) : [];
    const font = Math.min(size*2,h*.31);
    const right = w-20;
    const deltaFont = Math.min(13,size,h*.2);
    const deltaWidth = delta && h >= 48 && w >= 120 ? Math.min(w*.38,labelWidth(delta,deltaFont)+4) : 0;
    const chartWidth = points.length >= 2 && w >= 144 && h >= 56 ?
      Math.min(108,w*.34,w-52-Math.min(w*.45,labelWidth(n.value,font)+4)) : 0;
    const chart = chartWidth >= 32;
    const emblem = !chart && !deltaWidth && w >= labelWidth(n.text,size)+80 && h >= 80;
    if (emblem) {
      box(w-48,h*.29-15,30,30,theme.soft,5,{'data-part':0});
      icon(canvasGlyphs[canvasSymbol(n.text,'bars')],w-33,h*.29,accent,.88);
    }
    if (deltaWidth) text(delta,right,h*.29,deltaWidth,deltaFont,600,accent,'end');
    if (chart) {
      const left = right-chartWidth, bottom = h*.86;
      const low = Math.min(...points), high = Math.max(...points);
      const scale = Number.isFinite(high-low) ? 1 : .5;
      const line = 'M'+points.map((v,i) => {
        const ratio = high === low ? .5 : (v*scale-low*scale)/(high*scale-low*scale);
        return `${left+chartWidth*i/(points.length-1)} ${bottom-h*(.06+.31*ratio)}`;
      }).join('L');
      const id = `stat-fade-${index}`;
      g.push(`<defs><linearGradient id="${id}" x2="0" y2="100%">`);
      svg(g,'stop',{offset:0,'stop-color':accent,'stop-opacity':.18});
      svg(g,'stop',{offset:1,'stop-color':accent,'stop-opacity':0});
      g.push('</linearGradient></defs>');
      svg(g,'path',{d:`${line}V${bottom}H${left}Z`,fill:`url(#${id})`});
      path(line,accent,1.75);
    }
    text(0,20,h*.29,w-40-(emblem ? 38 : deltaWidth ? deltaWidth+12 : 0),size,500,n.color === theme.ink ? theme.muted : n.color);
    text(1,20,h*.68,w-40-(chart ? chartWidth+12 : 0),font,700);
  } else if (type === 'button') {
    const glyph = /^(新增|新建|添加|创建)/.test(n.text) ? 'add' : /^编辑/.test(n.text) ? 'edit' :
      /^(提交|发送)/.test(n.text) ? 'send' : /^(导出|下载)/.test(n.text) ? 'download' : /^(保存|确认|确定)/.test(n.text) ? 'check' : null;
    const width = labelWidth(n.text,size);
    const show = glyph && w >= width+46 && h >= 28;
    if (show) icon(canvasGlyphs[glyph],(w-width)/2-4,h/2,n.color,.92);
    text(0,w/2+(show ? 12 : 0),h/2,w-(show ? 44 : 20),size,600,n.color,'middle');
  } else if (type !== 'rect') {
    const center = type !== 'text';
    text(0,center ? w/2 : 0,h/2,center ? w-20 : w,size,600,n.color,center ? 'middle' : 'start');
  }
  const clip = clipId ? ` clip-path="url(#${xml(clipId)})"` : '';
  return `<g data-index="${index}" data-id="${xml(n.id)}" transform="translate(${xml(n.x)} ${xml(n.y)})" style="font-variant-numeric:tabular-nums"${clip}>${g.join('')}</g>`;
}

const fontFamily = 'Microsoft YaHei UI, PingFang SC, sans-serif';
function scene(spec, theme, editable=false) {
  const layers = [];
  svg(layers, 'rect', {width:spec.width, height:spec.height, fill:spec.fill ?? theme.bg});
  const cursor = {index:0, editable};
  for (const n of sceneOrder(spec.nodes)) {
    // The scrim is not a layer, nor part of the dialog's selection bounds.
    if (dialogLayer(n) && n.mask !== false) {
      const dark = theme.scheme === 'dark';
      svg(layers,'rect',{width:spec.width,height:spec.height,fill:dark ? theme.bg : theme.ink,
        'fill-opacity':dark ? .62 : .28,'pointer-events':'none'});
    }
    layers.push(draw(n,cursor,theme));
  }
  return layers.join('\n');
}

// Work in design pixels, not viewport pixels. Children keep their local transforms.
function selectionFrame(items) {
  const left = Math.min(...items.map(item => item.x));
  const top = Math.min(...items.map(item => item.y));
  const right = Math.max(...items.map(item => item.x + item.box.width));
  const bottom = Math.max(...items.map(item => item.y + item.box.height));
  const nodes = items.map(({box, x, y}) => ({...box, x:x-left, y:y-top, mask:false}));
  return {width:right-left, height:bottom-top, fill:'transparent', nodes};
}

function vectorSource(spec, theme) {
  const w = xml(spec.width), h = xml(spec.height);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${fontFamily}">\n${scene(spec, theme)}\n</svg>`;
}

if (typeof document === 'undefined') {
  let data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => { data += chunk; });
  process.stdin.on('end', () => {
    const [input, palette] = JSON.parse(data);
    const spec = structuredClone(input);
    layout(spec, palette);
    process.stdout.write(vectorSource(spec, palette));
  });
}
