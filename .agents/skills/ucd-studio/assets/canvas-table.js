'use strict';

// Visit-local state. Keep only source indices, never filtered copies of the rows.
function prepareTables(frame, current) {
  const states = current.tableStates ??= new Map();
  const values = current.tableValues ??= new Map();
  const layers = flatLayers(frame.nodes);
  const controls = current.tableControls = new Map();
  const predicates = new Map();
  for (const box of layers) {
    if (!box.tableId || !['search','select','pagination'].includes(box.type)) continue;
    const table = current.nodes.get(box.tableId);
    if (table?.type !== 'table') continue;
    box._tableControl = true;
    controls.set(box.id,box);
    const source = current.nodes.get(box.id);
    const value = values.get(box.id) ?? String(source.value ?? '');
    if (!value || box.type === 'pagination') continue;
    const tests = predicates.get(table.id) ?? [];
    if (box.type === 'search') {
      const query = value.trim().toLowerCase();
      if (query) tests.push(row => row.some((cell,c) =>
        c !== table.actionColumn && String(cell).toLowerCase().includes(query)));
    } else {
      tests.push(row => String(row[box.filterColumn ?? 0]) === value);
    }
    predicates.set(table.id,tests);
  }
  for (const box of layers) {
    if (box.type !== 'table') continue;
    const table = current.nodes.get(box.id);
    const state = states.get(box.id) ?? {page:1, closed:new Set(), options:new Map()};
    states.set(box.id,state);
    const tests = predicates.get(box.id) ?? [];
    const {rows,levels} = table;
    // Search through hidden descendants too. Clearing filters restores the tree.
    const filtered = tests.length > 0;
    const size = tablePageSize(table);
    let visible;
    if (filtered || state.closed.size) {
      visible = [];
      let hiddenBelow = Infinity;
      for (let i=0;i<rows.length;i++) {
        if (filtered) {
          if (!tests.every(test => test(rows[i]))) continue;
        } else {
          if (levels[i] > hiddenBelow) continue;
          hiddenBelow = state.closed.has(i) ? levels[i] : Infinity;
        }
        visible.push(i);
      }
    }
    state.total = visible?.length ?? rows.length;
    state.pages = Math.max(1,Math.ceil(state.total/size));
    state.page = Math.min(state.page,state.pages);
    const start = (state.page-1)*size;
    const indices = visible ? visible.slice(start,start+size) :
      Array.from({length:Math.min(size,state.total-start)},(_,i) => start+i);
    box._tableView = {indices,filtered,closed:state.closed};
  }
}

function mountTables(canvas, current, paint) {
  function contain(el) {
    for (const name of ['pointerdown','mousedown','click','dblclick','keydown'])
      el.addEventListener(name,event => event.stopPropagation());
  }
  for (const group of canvas.querySelectorAll('g[data-id]')) {
    const id = group.dataset.id;
    const node = current.nodes.get(id);
    if (node.type === 'table') {
      const state = current.tableStates.get(id);
      for (const row of group.querySelectorAll('.table-row')) {
        const highlight = row.firstElementChild;
        row.onpointerenter = () => { highlight.style.opacity = '1'; };
        row.onpointerleave = () => { highlight.style.opacity = '0'; };
      }
      for (const toggle of group.querySelectorAll('[data-control="toggle"]')) {
        contain(toggle);
        const i = Number(toggle.dataset.row);
        function toggleRow() {
          if (!state.closed.delete(i)) state.closed.add(i);
          paint();
        }
        toggle.onclick = toggleRow;
        toggle.onkeydown = event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (event.repeat) return;
          current.tableFocus = {id,row:i};
          toggleRow();
        };
        if (current.tableFocus?.id === id && current.tableFocus.row === i) {
          delete current.tableFocus;
          toggle.focus({preventScroll:true});
        }
      }
      continue;
    }
    const box = current.tableControls.get(id);
    if (!box) continue;
    const state = current.tableStates.get(box.tableId);
    const host = document.createElementNS(canvas.namespaceURI,'foreignObject');
    host.dataset.control = id;
    host.setAttribute('width',box.width);
    host.setAttribute('height',box.height);
    host.style.fontFamily = fontFamily;
    host.style.fontSize = `${box.size}px`;
    host.style.color = box.color;
    contain(host);
    group.append(host);
    if (!state) continue;
    if (box.type === 'pagination') {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;height:100%;gap:4px;white-space:nowrap;font-variant-numeric:tabular-nums';
      const digits = String(state.pages).length;
      const step = Math.max(28,Math.min(32,box.height*.86),digits*8+12);
      const jumpWidth = Math.max(58,digits*9+30);
      const showAll = state.pages <= 5 && box.width >= (state.pages+2)*(step+4);
      const count = showAll ? state.pages : box.width >= 5*(step+4)+jumpWidth+54 ? 3 : 0;
      const first = Math.max(1,Math.min(state.page-1,state.pages-count+1));
      const total = document.createElement('span');
      total.style.cssText = 'margin-right:auto;overflow:hidden;text-overflow:ellipsis';
      total.textContent = `共 ${state.total} 条`;
      total.style.minWidth = '0';
      if (box.width >= 220) bar.append(total);
      function go(page,control) {
        if (!Number.isInteger(page) || page < 1 || page > state.pages || page === state.page) return;
        if (document.activeElement === control) current.tableFocus = {id,label:control.getAttribute('aria-label')};
        state.page = page;
        paint();
      }
      function button(label,caption,page) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label',label);
        el.textContent = caption;
        const active = page === state.page;
        el.style.cssText = `font-size:${typeof caption === 'number' ? 13 : 20}px;min-height:0;height:min(90%,32px);width:${step}px;padding:0;border-radius:6px;border-color:var(--line);outline-offset:-2px`;
        if (active) {
          el.setAttribute('aria-current','page');
          el.style.background = 'var(--action,var(--blue))';
          el.style.color = 'var(--primary-ink,white)';
          el.style.borderColor = 'transparent';
        }
        el.disabled = page < 1 || page > state.pages;
        el.onclick = () => go(page,el);
        bar.append(el);
      }
      button('上一页','‹',state.page-1);
      for (let page=first;page<first+count;page++) button(`第 ${page} 页`,page,page);
      button('下一页','›',state.page+1);
      if (!showAll) {
        const jump = document.createElement('input');
        Object.assign(jump,{type:'number',min:1,max:state.pages,value:state.page});
        jump.setAttribute('aria-label','页码');
        jump.title = `跳至第 1–${state.pages} 页`;
        jump.style.cssText = `width:${jumpWidth}px;height:min(90%,32px);min-height:0;padding:0 3px;text-align:center;user-select:text;border:1px solid var(--line);border-radius:6px;outline-offset:-2px`;
        jump.onchange = () => {
          go(jump.valueAsNumber,jump);
          jump.value = state.page;
        };
        jump.onkeydown = event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            jump.onchange();
          }
        };
        bar.insertBefore(jump,count ? null : bar.lastElementChild);
        if (box.width >= 200) jump.after(` / ${state.pages}`);
      }
      host.append(bar);
      if (current.tableFocus?.id === id) {
        const target = [...bar.querySelectorAll('button:enabled,input')].find(el =>
          el.getAttribute('aria-label') === current.tableFocus.label);
        delete current.tableFocus;
        (target ?? bar.querySelector('[aria-current],input'))?.focus({preventScroll:true});
      }
      continue;
    }
    const search = box.type === 'search';
    const input = document.createElement(search ? 'input' : 'select');
    input.setAttribute('aria-label',box.text || id);
    input.style.cssText = 'display:block;box-sizing:border-box;width:100%;height:100%;min-height:0;padding:0 10px;user-select:text;outline-offset:-2px';
    input.style.backgroundColor = box.fill;
    input.style.border = '1px solid var(--line)';
    input.style.fontSize = 'inherit';
    input.style.color = box.color;
    input.style.borderRadius = `${box.radius}px`;
    function update() {
      if (input.value === (current.tableValues.get(id) ?? String(node.value ?? ''))) return;
      current.tableValues.set(id,input.value);
      state.page = 1;
      const active = document.activeElement;
      if (input.contains(active)) current.tableFocus = {id,start:input.selectionStart,end:input.selectionEnd,fromOption:active.tagName === 'OPTION'};
      paint();
    }
    if (search) {
      input.type = 'search';
      input.placeholder = box.text || '搜索';
      if (box.width >= 72) {
        const lens = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="#8590A2" stroke-width="1.7" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.8"/><path d="M13 13l4.3 4.3"/></svg>';
        input.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(lens)}")`;
        input.style.backgroundRepeat = 'no-repeat';
        input.style.backgroundPosition = '10px center';
        input.style.backgroundSize = '16px';
        input.style.paddingLeft = '34px';
      }
      let composing = false;
      input.oncompositionstart = () => { composing = true; };
      input.oncompositionend = () => { composing = false; update(); };
      input.oninput = event => { if (!composing && !event.isComposing) update(); };
    } else {
      const column = box.filterColumn ?? 0;
      if (!state.options.has(column)) {
        const options = new Set();
        for (const row of current.nodes.get(box.tableId).rows) options.add(String(row[column] ?? ''));
        state.options.set(column,options);
      }
      input.add(new Option(box.text || '全部',''));
      for (const value of state.options.get(column)) if (value) input.add(new Option(value,value));
      input.onchange = update;
    }
    input.value = current.tableValues.get(id) ?? node.value ?? '';
    host.append(input);
    const focus = current.tableFocus;
    if (focus?.id === id) {
      delete current.tableFocus;
      input.focus({preventScroll:true});
      if (search) input.setSelectionRange(focus.start,focus.end);
      else if (focus.fromOption) requestAnimationFrame(() => {
        if (input.isConnected && document.activeElement === document.body) input.focus({preventScroll:true});
      });
    }
  }
}
