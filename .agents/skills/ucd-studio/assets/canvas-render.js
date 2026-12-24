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
  const inset = n.padding ?? (panelLayer(n) ? 20 : dialogLayer(n) ? Math.min(24, Math.floor(n.width/8)) : 0);
  return Math.min(inset, Math.floor((n.width-1)/2));
}

function dialogMetrics(n) {
  const hint = n.value ? n.size + (n.children?.length ? n.gap ?? 16 : 0) : 0;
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

// All computed properties belong to the editor's detached render copy.
function layout(spec, theme, parent=null) {
  const W = spec.width ?? 960;
  const {padding=Math.min(32,Math.floor((W-1)/2)), gap=16} = spec.layout ?? {};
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
    const frame = {nodes:n.children, width:n.width, layout:{padding:framePadding(n), gap:n.gap ?? 16}};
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
      button: [116, 40, theme.primary, theme['primary-ink']],
      input: [240, 40, theme.surface, theme.muted],
      rect: [space, 100, theme.surface, theme.ink],
      stat: [240, 104, theme.surface, theme.ink],
      field: [space, n.readonly ? 56 : 72, theme.surface, theme.ink],
      panel: [space, 0, theme.surface, theme.ink],
      'form-group': [space, 0, theme.surface, theme.ink],
      grid: [space, 0, parent?.fill ?? theme.bg, theme.ink],
      split: [space, 0, parent?.fill ?? theme.bg, theme.ink],
      modal: [520, 0, theme.surface, theme.ink],
      drawer: [420, 0, theme.surface, theme.ink],
      tree: [space, listTop+count*(size+22)+12, theme.surface, theme.ink],
      steps: [space, listTop+size+54, theme.surface, theme.ink],
      timeline: [space, listTop+count*(size+26)+12, theme.surface, theme.ink],
      'person-picker': [space, 0, theme.surface, theme.ink],
      upload: [space, 78+size+(n.value ? size+6 : 0), theme.surface, theme.ink],
      table: [space, 46 * (1 + (n.rows?.length ?? 0)), theme.surface, theme.ink],
      sidebar: [196, 110+count*48, theme.surface, theme.muted],
      tabs: [Math.min(space, count*112), 40, theme['surface-2'], theme.muted],
      search: [280, 40, theme.surface, theme.muted],
      select: [168, 40, theme.surface, theme.ink],
      date: [168, 40, theme.surface, theme.ink],
      badge: [100, 28, theme.soft, theme.primary],
      switch: [148, 40, theme.surface, theme.ink],
      progress: [space, 66, theme.surface, theme.ink],
      pagination: [space, 44, parent?.fill ?? theme.bg, theme.muted],
      'line-chart': [space, 224, theme.surface, theme.ink],
      'bar-chart': [space, Math.max(224, 64+count*32), theme.surface, theme.ink]
    };
    const [width, height, fill, color] = defaults[n.type];
    const autoHeight = n.height == null;
    if (dialogLayer(n) || panelLayer(n) || n.type === 'grid' || n.type === 'split') n.children ??= [];
    if (dialogLayer(n)) {
      n.text ??= n.type === 'modal' ? '对话框' : '抽屉';
      n.action ??= '确定';
      n.cancel ??= '取消';
      n.radius ??= n.type === 'modal' ? 14 : 0;
    }
    if (n.type === 'form-group') n.text ??= '表单分组';
    if (n.type === 'upload') n.text ??= '上传文件';
    n.height ??= height;
    n.radius ??= n.type === 'sidebar' ? 0 : n.type === 'badge' ? 99 : height <= 44 ? 10 : 14;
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
  if (n.type === 'table') return [n.columns, ...n.rows].flatMap((row, r) =>
    row.map((_, c) => ({obj:row, key:c, title:`${r ? `第 ${r} 行` : '表头'} · 第 ${c+1} 列`})));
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

function draw(n, cursor, theme, clipId) {
  const index = cursor.index++;
  const {width:w, height:h, size, type} = n;
  const g = [];
  const parts = labels(n);
  function text(i, x, y, width, font=size, weight=400, color=n.color, anchor='start', bind, numeric=false) {
    const part = typeof i === 'number' ? parts[i] : null;
    const value = String(part ? part.obj[part.key] ?? '' : i);
    const fit = labelWidth(value,font) > width ? {textLength:Math.max(1,width), lengthAdjust:'spacingAndGlyphs'} : {};
    svg(g, 'text', {x, y, fill:color, 'font-size':font, 'font-weight':weight, ...fit,
      'data-part':bind ?? (part ? i : 0), 'dominant-baseline':'central', 'text-anchor':anchor,
      ...(cursor.editable && (part || numeric) ? {'data-edit':numeric ? 'number' : 'text'} : {})}, value);
  }
  function box(x, y, width, height, fill, rx=6) {
    svg(g, 'rect', {x,y,width:Math.max(0,width),height:Math.max(0,height),fill,rx});
  }
  function path(d, stroke=theme.muted, width=1.6, attrs={}) {
    svg(g, 'path', {d, stroke, fill:'none', 'stroke-width':width, 'stroke-linecap':'round', 'stroke-linejoin':'round', ...attrs});
  }
  function icon(d, x, y, stroke, scale=1, part=0) {
    path(d,stroke,1.6,{transform:`translate(${x} ${y}) scale(${scale})`, 'data-part':part});
  }
  const active = n.active ?? 0;
  const count = n.items?.length;
  const field = ['input','search','date','select'].includes(type);
  const dialog = dialogLayer(n);
  svg(g, 'rect', {width:w, height:h, rx:Math.min(n.radius,h/2), fill:type === 'text' ? 'transparent' : n.fill,
    stroke:field || type === 'upload' ? theme['line-strong'] : dialog ? theme.border : 'none',
    ...(type === 'upload' ? {'stroke-dasharray':'6 5'} : {})});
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
      icon('M-6 -6L6 6 M-6 6L6 -6',w-inset-7*close,titleY,theme.muted,close);
      path(`M0 ${header*scale}H${w} M0 ${bodyEnd}H${w}`,theme.border,1);
      if (n.value) text(1,pad,bodyTop-font/2,w-2*pad,font,400,theme.muted);

      const gap = Math.min(12,room/8);
      const width = Math.min((room-gap)/2,Math.max(84,labelWidth(n.action,font)+32,labelWidth(n.cancel,font)+32));
      for (const part of [3,2]) {
        const primary = part === 2;
        const x = w-inset-width-(primary ? 0 : width+gap);
        svg(g,'rect',{x,y:bodyEnd+16*scale,width,height:(footer-32)*scale,rx:9,'data-part':part,
          fill:primary ? theme.primary : n.fill,stroke:primary ? 'none' : theme['line-strong']});
        text(part,x+width/2,(h+bodyEnd)/2,width-16,font,600,primary ? theme['primary-ink'] : n.color,'middle');
      }
    } else if (panelLayer(n) && n.text) {
      text(0,pad,pad+size/2,w-2*pad,size,650);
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
        box(pad/2,top+active*step+1,w-pad,step-2,theme.soft,8);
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
      box(x,y-chipH/2,width,chipH,selected ? theme.soft : theme['surface-2'],7);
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
    text(0,0,10,w,size,500,theme.muted);
    if (!n.readonly) {
      svg(g,'rect',{x:1,y:28,width:Math.max(1,w-2),height:Math.max(1,h-30),rx:9,fill:n.fill,stroke:theme['line-strong']});
    }
    text(1,n.readonly ? 0 : 12,n.readonly ? 39 : (h+26)/2,w-(n.readonly ? 0 : 24),size,500);
  } else if (type === 'sidebar') {
    box(18,32,32,32,theme.primary,9);
    path('M26 48l5 5 11-12 M26 41h6 M37 55h5',theme['primary-ink'],2.4);
    text(0,60,48,w-70,size+2,650,theme.ink);
    const icons = [
      'M1 1h6v6H1z M11 1h6v6h-6z M1 11h6v6H1z M11 11h6v6h-6z',
      'M3 1h12v16H3z M6 6h6 M6 10h6 M6 14h3',
      'M1 5l8-4 8 4v9l-8 4-8-4z M1 5l8 4 8-4 M9 9v9',
      'M1 17h16 M3 13V8 M9 13V2 M15 13V5',
      'M1 5h16v12H1z M5 5V2h8v3 M1 10h16 M9 9v3'
    ];
    n.items.forEach((_, i) => {
      const y = 110+i*Math.min(48,(h-110)/count);
      const ink = i === active ? theme.primary : n.color;
      if (i === active) box(12,y-20,w-24,40,theme.soft,20);
      svg(g,'path',{d:icons[i%icons.length],transform:`translate(26 ${y-9})`,stroke:ink,
        'stroke-width':1.6,'stroke-linejoin':'round',fill:'none'});
      text(i+1,56,y,w-72,size,i === active ? 650 : 400,ink);
    });
  } else if (type === 'tabs' || type === 'pagination') {
    const pages = type === 'pagination';
    const cell = pages ? Math.min(40,w/(count+2)) : w/count;
    const start = pages ? w-count*cell : 0;
    if (pages) text(0,0,h/2,start-12);
    n.items.forEach((_, i) => {
      const x = start+i*cell;
      if (i === active) box(x+3,3,cell-6,h-6,pages ? theme.primary : theme.surface,9);
      const ink = i !== active ? n.color : pages ? theme['primary-ink'] : theme.primary;
      text(i+(pages ? 1 : 0),x+cell/2,h/2,cell-14,size,i === active ? 600 : 400,ink,'middle');
    });
  } else if (field) {
    const x = w-24, y = h/2;
    if (type === 'select') path(`M${x-4} ${y-2}l5 5 5-5`);
    if (type === 'date') path(`M${x-7} ${y-6}h15v14h-15z m0 4h15 M${x-4} ${y-8}v4m8-4v4`);
    if (type === 'search') path(`M26 ${y+4}l5 5 M28 ${y}a6.5 6.5 0 1 0-13 0a6.5 6.5 0 1 0 13 0`);
    text(0,type === 'search' ? 42 : 14,y,w-(type === 'input' ? 28 : 56));
  } else if (type === 'switch') {
    text(0,12,h/2,w-70);
    box(w-50,h/2-11,38,22,n.checked ? theme.primary : theme['line-strong'],11);
    svg(g,'circle',{cx:w-(n.checked ? 23 : 39),cy:h/2,r:8,fill:theme.surface});
  } else if (type === 'progress') {
    text(0,20,h*.29,w-88);
    text(`${n.value}%`,w-20,h*.29,54,size,600,theme.primary,'end',0,true);
    box(20,h*.66-4,w-40,8,theme['surface-2']);
    box(20,h*.66-4,(w-40)*n.value/100,8,theme.primary);
  } else if (type === 'bar-chart' || type === 'line-chart') {
    text(0,20,26,w-40,size+2,600);
    const max = Math.max(1,...n.values);
    if (type === 'bar-chart') {
      const step = (h-56)/count;
      n.values.forEach((v,i) => {
        const y = 48+(i+.5)*step, left = Math.min(w*.34,120);
        text(i+1,20,y,left-28,size,400,theme.muted);
        box(left,y-5,w-left-74,10,theme['surface-2']);
        svg(g,'rect',{x:left,y:y-5,width:Math.max(0,(w-left-74)*v/max),height:10,rx:5,fill:theme.primary,'data-part':i+1});
        text(v.toLocaleString('en-US'),w-20,y,52,size,600,n.color,'end',i+1,true);
      });
    } else {
      const dx = (w-92)/(count-1);
      const top = Math.ceil(max/4)*4;
      for (let i=0;i<=4;i++) {
        const y = h-40-(h-98)*i/4;
        path(`M56 ${y}H${w-36}`,theme.border,1);
        text(String(top*i/4),44,y,36,12,400,theme.muted,'end');
      }
      const points = n.values.map((v,i) => [56+i*dx,h-40-(h-98)*v/top]);
      path('M'+points.join('L'),theme.primary,2.6);
      points.forEach(([x,y],i) => {
        svg(g,'circle',{cx:x,cy:y,r:4,stroke:theme.primary,'stroke-width':2,fill:n.fill,'data-part':i+1});
        text(i+1,x,h-18,dx-4,12,400,theme.muted,'middle');
      });
    }
  } else if (type === 'table') {
    const cw = w/n.columns.length, rh = h/(n.rows.length+1);
    svg(g, 'rect', {width:w, height:rh, rx:n.radius, fill:theme['surface-2']});
    parts.forEach((_, i) => {
      const r = Math.floor(i/n.columns.length), c = i%n.columns.length;
      if (!c && r > 1) svg(g, 'line', {x1:0, x2:w, y1:r*rh, y2:r*rh, stroke:theme.border});
      const x = c*cw+16, y = (r+.5)*rh;
      const tone = r && n.badges?.[n.rows[r-1][c]];
      if (['success','warning','danger'].includes(tone)) {
        const width = Math.min(cw-26,String(n.rows[r-1][c]).length*size+22);
        box(x,y-13,width,26,theme[tone+'-soft'],13);
        text(i,x+width/2,y,width-14,size,500,theme[tone],'middle');
      } else text(i,x,y,cw-32,size,r ? 400 : 600,r && c === n.linkColumn ? theme.primary : n.color);
    });
  } else if (type === 'stat') {
    text(0, 20, h*.29, w-40, size, 400, n.color);
    text(1, 20, h*.66, w-40, size*2, 650);
  } else if (type !== 'rect') {
    const center = type !== 'text';
    text(0,center ? w/2 : 0,h/2,center ? w-20 : w,size,600,n.color,center ? 'middle' : 'start');
  }
  const clip = clipId ? ` clip-path="url(#${xml(clipId)})"` : '';
  return `<g data-index="${index}" data-id="${xml(n.id)}" transform="translate(${xml(n.x)} ${xml(n.y)})"${clip}>${g.join('')}</g>`;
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
