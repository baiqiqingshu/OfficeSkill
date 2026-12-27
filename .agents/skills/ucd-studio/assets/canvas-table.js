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
      if (query) tests.push(row => row.some(cell => String(cell).toLowerCase().includes(query)));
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
      bar.style.cssText = 'display:flex;align-items:center;height:100%;gap:5px;white-space:nowrap';
      const total = document.createElement('span');
      total.style.cssText = 'margin-right:auto;overflow:hidden;text-overflow:ellipsis';
      total.textContent = `共 ${state.total} 条`;
      bar.append(total);
      function go(page) {
        if (!Number.isInteger(page) || page < 1 || page > state.pages || page === state.page) return;
        state.page = page;
        paint();
      }
      function button(label,caption,page) {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label',label);
        el.textContent = caption;
        el.style.cssText = 'font-size:18px;min-height:0;height:90%;padding:0 9px';
        el.disabled = page < 1 || page > state.pages;
        el.onclick = () => go(page);
        bar.append(el);
      }
      button('上一页','‹',state.page-1);
      const jump = document.createElement('input');
      Object.assign(jump,{type:'number',min:1,max:state.pages,value:state.page});
      jump.setAttribute('aria-label','页码');
      jump.style.cssText = 'width:64px;height:90%;min-height:0;padding:0 4px;text-align:center;user-select:text';
      jump.onchange = () => {
        go(jump.valueAsNumber);
        jump.value = state.page;
      };
      jump.onkeydown = event => { if (event.key === 'Enter') jump.blur(); };
      bar.append(jump,` / ${state.pages}`);
      button('下一页','›',state.page+1);
      host.append(bar);
      continue;
    }
    const search = box.type === 'search';
    const input = document.createElement(search ? 'input' : 'select');
    input.setAttribute('aria-label',box.text || id);
    input.style.cssText = 'display:block;box-sizing:border-box;width:100%;height:100%;min-height:0;padding:0 10px;user-select:text;outline-offset:-2px';
    input.style.backgroundColor = box.fill;
    input.style.color = box.color;
    input.style.borderRadius = `${box.radius}px`;
    function update() {
      if (input.value === (current.tableValues.get(id) ?? String(node.value ?? ''))) return;
      current.tableValues.set(id,input.value);
      state.page = 1;
      const focused = document.activeElement === input;
      if (focused) current.tableFocus = {id,start:input.selectionStart,end:input.selectionEnd};
      paint();
    }
    if (search) {
      input.type = 'search';
      input.placeholder = box.text || '搜索';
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
    }
  }
}
