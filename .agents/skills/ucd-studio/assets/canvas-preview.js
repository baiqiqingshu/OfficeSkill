function boardLabel(board, index) {
  const number = board.number ?? String(index+1).padStart(2, '0');
  return `${number} · ${board.title}`;
}
function linkedBoardIndex() {
  const id = new URLSearchParams(location.hash.slice(1)).get('board');
  const index = workspace.boards.findIndex(p => p.id === id);
  return index < 0 ? workspace.initialIndex : index;
}
function syncBoardHash(board) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.delete('board');
  const hash = `#board=${encodeURIComponent(board.id)}` + (params.size ? `&${params}` : '');
  if (location.hash === hash) return;
  try {
    window.history.replaceState(null, '', hash);
  } catch {
    // Local files and sandboxed frames may forbid URL updates. Keep rendering.
  }
}

// The native modal makes the editor inert. Each visit owns its own layer tree,
// tab state and overlay stack; neither navigation nor clicks call editor APIs.
function installPrototype() {
  const dialog = $('prototype'), viewport = $('preview-stage'), canvas = $('preview-svg');
  const picker = $('preview-board'), history = [];
  const standalone = !!$('ucd-demo');
  let current, visibleDialogs = [];
  // SVG foreignObject controls cannot reliably anchor their top-layer picker.
  if (CSS.supports('(appearance:base-select) and selector(select::picker(select))')) {
    function placePicker(select) {
      if (!select || select.multiple || select.size > 1 || select.disabled) return;
      const rect = select.getBoundingClientRect();
      if (!rect.width || !select.offsetWidth) return;
      const view = window.visualViewport;
      const x = view?.offsetLeft ?? 0, y = view?.offsetTop ?? 0;
      const vw = view?.width ?? innerWidth, vh = view?.height ?? innerHeight;
      const width = Math.min(rect.width, Math.max(0, vw - 12));
      const left = Math.max(x + 6, Math.min(rect.left, x + vw - width - 6));
      const above = rect.top - y - 11, below = y + vh - rect.bottom - 11;
      const limit = Math.min(320, vh * .45);
      const up = below < limit && above > below;
      const font = parseFloat(getComputedStyle(select).fontSize) * rect.width / select.offsetWidth;
      const style = select.style;
      style.setProperty('--picker-top', up ? 'auto' : `${rect.bottom + 5}px`);
      style.setProperty('--picker-bottom', up ? `${innerHeight - rect.top + 5}px` : 'auto');
      style.setProperty('--picker-left', `${left}px`);
      style.setProperty('--picker-width', `${width}px`);
      style.setProperty('--picker-height', `${Math.max(0, Math.min(limit, up ? above : below))}px`);
      style.setProperty('--picker-font', `${Math.max(10, Math.min(28, font))}px`);
    }
    for (const type of ['pointerdown', 'focusin', 'keydown']) {
      dialog.addEventListener(type, e => placePicker(e.target.closest('#preview-svg select')), true);
    }
    // Listen to the stage, not scroll events inside the option list.
    const follow = () => {
      if (dialog.open) placePicker(canvas.querySelector('select:open'));
    };
    viewport.addEventListener('scroll', follow);
    window.addEventListener('resize', follow);
    window.visualViewport?.addEventListener('resize', follow);
    window.visualViewport?.addEventListener('scroll', follow);
    new ResizeObserver(follow).observe(canvas);
  }
  const notice = document.createElement('div');
  notice.id = 'preview-notice';
  notice.style.cssText = `position:fixed;z-index:10;pointer-events:none;display:flex;align-items:center;
    gap:8px;width:max-content;box-sizing:border-box;overflow-wrap:anywhere;overflow:hidden;
    padding:8px 12px;border-radius:10px;background:var(--paper);color:var(--ink);
    border:1px solid var(--line);box-shadow:0 4px 16px #0002;font-size:13px;line-height:1.5`;
  const icon = document.createElement('span'), message = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.style.cssText = `flex:none;width:17px;line-height:17px;text-align:center;
    border-radius:50%;font-weight:700`;
  notice.append(icon, message);
  let noticeTimer, anchor, scrollX, scrollY;
  function clearNotice() {
    clearTimeout(noticeTimer);
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    notice.remove();
  }
  function fieldMessage(control) {
    const {validity:v, type, min, max} = control;
    const reason = v.badInput ? (type === 'number' ? '请输入有效数字' : '请输入有效日期') :
      v.valueMissing ? '此项为必填项' :
      v.typeMismatch && type === 'email' ? '请输入有效的邮箱地址' :
      v.rangeUnderflow ? `不能小于 ${min}` :
      v.rangeOverflow ? `不能大于 ${max}` : '请检查输入内容';
    return `${control.getAttribute('aria-label')}：${reason}`;
  }
  function showNotice(control) {
    clearNotice();
    // The same elements serve both compact field errors and full notifications.
    notice.dataset.normal ??= notice.style.cssText;
    icon.dataset.normal ??= icon.style.cssText;
    notice.style.cssText = notice.dataset.normal;
    icon.style.cssText = icon.dataset.normal;
    anchor = control;
    notice.setAttribute('role', control ? 'alert' : 'status');
    icon.textContent = control ? '!' : '✓';
    icon.style.background = control ? 'var(--preview-error)' : 'var(--blue)';
    icon.style.color = control ? 'white' : 'var(--primary-ink)';
    const feedback = control ? fieldMessage(control) : '校验通过';
    message.textContent = feedback;
    const view = window.visualViewport;
    const left = (view?.offsetLeft ?? 0) + 8, top = (view?.offsetTop ?? 0) + 8;
    const width = (view?.width ?? innerWidth) - 16, height = (view?.height ?? innerHeight) - 16;
    Object.assign(notice.style, {maxWidth:`${Math.min(360, width)}px`, maxHeight:`${height}px`,
      left:`${left}px`, top:`${top}px`});
    dialog.append(notice);
    const host = control?.parentElement;
    const label = host && current.nodes.get(host.dataset.control)?.type === 'field'
      ? host.parentElement.querySelector('text[data-part="0"]') : null;
    let placed = false;
    if (label) {
      const stage = viewport.getBoundingClientRect(), rect = control.getBoundingClientRect();
      const title = label.getBoundingClientRect();
      const mark = control.required ? host.nextElementSibling?.getBoundingClientRect() : null;
      const x = title.right + 8;
      const end = Math.min(mark?.left ?? rect.right, stage.right, left + width) - 6;
      // Keep the complete text for the input handler's fieldMessage comparison.
      const prefix = document.createElement('span');
      prefix.hidden = true;
      prefix.textContent = `${control.getAttribute('aria-label')}：`;
      message.replaceChildren(prefix, feedback.slice(prefix.textContent.length));
      const original = notice.style.cssText, originalIcon = icon.style.cssText;
      Object.assign(notice.style, {padding:'0', gap:'4px', border:'none', background:'transparent',
        boxShadow:'none', color:'var(--preview-error)', fontSize:'12px', lineHeight:'16px', maxWidth:'none'});
      Object.assign(icon.style, {width:'14px', lineHeight:'14px'});
      const box = notice.getBoundingClientRect();
      const y = (title.top + title.bottom - box.height) / 2;
      if (x >= Math.max(left, stage.left) && x + box.width <= end &&
          y >= Math.max(top, stage.top) && y + box.height <= Math.min(rect.top - 5, stage.bottom, top + height) &&
          ![...canvas.querySelectorAll('input,select')].some(el => {
            const r = el.getBoundingClientRect();
            return r.right > x && r.left < x + box.width && r.bottom + 3 > y && r.top < y + box.height + 3;
          })) {
        Object.assign(notice.style, {left:`${x}px`, top:`${y}px`});
        placed = true;
      } else {
        notice.style.cssText = original;
        icon.style.cssText = originalIcon;
        message.textContent = feedback;
      }
    }
    if (!placed) {
      const reset = $('preview-reset').getBoundingClientRect(), exit = $('preview-exit').getBoundingClientRect();
      if (control) {
        notice.style.padding = '3px 8px';
        notice.style.maxHeight = `${Math.max(28, Math.min(height, viewport.getBoundingClientRect().top - top - 2))}px`;
      }
      const box = notice.getBoundingClientRect();
      const gap = exit.left - reset.right;
      const x = control && gap >= box.width + 16 ? (reset.right + exit.left - box.width) / 2
        : left + (width - box.width) / 2;
      const y = control ? (reset.top + reset.bottom - box.height) / 2 : top + height - box.height - 24;
      notice.style.left = `${Math.max(left, Math.min(x, left + width - box.width))}px`;
      notice.style.top = `${Math.max(top, y)}px`;
    }
    if (control) control.setAttribute('aria-describedby', notice.id);
    else noticeTimer = setTimeout(clearNotice, 1800);
    // scrollIntoView may still have a queued scroll event.
    scrollX = viewport.scrollLeft;
    scrollY = viewport.scrollTop;
  }
  viewport.addEventListener('scroll', () => {
    if (viewport.scrollLeft !== scrollX || viewport.scrollTop !== scrollY) clearNotice();
  });
  window.visualViewport?.addEventListener('resize', clearNotice);
  window.visualViewport?.addEventListener('scroll', clearNotice);
  canvas.setAttribute('font-family', fontFamily);

  function visit(boardPage) {
    const data = structuredClone(boardPage.data);
    const nodes = new Map(flatLayers(data.nodes).map(n => [n.id, n]));
    const hidden = new Set();
    for (const node of nodes.values()) {
      for (const event of node.events ?? []) if (event.action === 'open') hidden.add(event.target);
    }
    const stack = [...nodes.values()].filter(n => dialogLayer(n) && !hidden.has(n.id)).map(n => n.id);
    return {boardPage, data, nodes, stack};
  }
  function navigate(target) {
    const next = workspace.boards.find(p => p.id === target);
    if (!next) return;
    history.push(current);
    current = visit(next);
    paint(true);
  }
  function back() {
    if (!history.length) return;
    current = history.pop();
    paint(true);
  }
  function reset() {
    history.length = 0;
    current = visit(page);
    paint(true);
  }
  function resize() {
    if (!dialog.open) return;
    clearNotice();
    const {width, height} = canvas.viewBox.baseVal;
    const scale = dialog.classList.contains('clean') ? viewport.clientWidth/width
      : Math.max(.8, Math.min(2, viewport.clientWidth/width, viewport.clientHeight/height));
    canvas.setAttribute('width', width*scale);
    canvas.setAttribute('height', height*scale);
  }
  function mountField(group, box, node, theme) {
    const field = box.type === 'field', toggle = box.type === 'switch';
    const select = !toggle && (box.type === 'select' || Array.isArray(box.options));
    const host = document.createElementNS(canvas.namespaceURI, 'foreignObject');
    host.dataset.control = box.id;
    host.dataset.formField = '';
    // Match draw()'s inset field rectangle; retain the SVG label above it.
    const inset = field && !box.readonly;
    host.setAttribute('x', inset ? 1 : 0);
    host.setAttribute('y', field ? 28 : 0);
    host.setAttribute('width', Math.max(1, box.width - (inset ? 2 : 0)));
    host.setAttribute('height', Math.max(1, box.height - (inset ? 30 : field ? 28 : 0)));
    if (field) group.querySelectorAll('[data-part="1"]').forEach(el => el.remove());
    else if (toggle) {
      group.querySelectorAll('rect:not(:first-child),circle,path').forEach(el => el.remove());
    } else group.replaceChildren();
    const control = document.createElement(select ? 'select' : 'input');
    control.setAttribute('aria-label', box.text || box.id);
    control.required = !!box.required;
    control.readOnly = !!box.readonly;
    control.disabled = !!box.readonly && (select || toggle);
    const style = control.style;
    style.cssText = 'display:block;box-sizing:border-box;width:100%;height:100%;min-height:0;margin:0;padding:0 12px;user-select:text;outline-offset:-2px';
    style.fontFamily = fontFamily;
    style.fontSize = `${box.size}px`;
    style.color = box.type === 'input' ? theme.ink : box.color;
    style.backgroundColor = box.fill;
    style.border = field && box.readonly ? 'none' : `1px solid ${theme['line-strong']}`;
    style.borderRadius = `${field ? 8 : box.radius}px`;
    if (field && box.readonly) style.padding = '0';
    function syncSwitch() {
      style.background = `radial-gradient(circle at ${control.checked ? 27 : 11}px 50%, ${control.checked ? theme['primary-ink'] : theme.surface} 8px, transparent 9px)`;
      style.backgroundColor = control.checked ? theme.primary : theme['line-strong'];
    }
    if (toggle) {
      control.type = 'checkbox';
      control.setAttribute('role', 'switch');
      control.checked = !!box.checked;
      Object.assign(style, {appearance:'none', marginLeft:`${box.width - 50}px`, marginTop:`${box.height / 2 - 11}px`,
        width:'38px', height:'22px', padding:'0', border:'none', borderRadius:'11px', cursor:'pointer'});
      syncSwitch();
    } else if (select) {
      const options = box.options ?? [];
      const value = String(box.value ?? (options.includes(box.text) ? box.text : ''));
      control.add(new Option(field ? '请选择' : box.text || '请选择', ''));
      if (value && !options.includes(value)) control.add(new Option(value, value));
      for (const option of options) if (option) control.add(new Option(option, option));
      control.value = value;
    } else {
      control.type = box.type === 'date' ? 'date' :
        ['number', 'email', 'date'].includes(box.inputType) ? box.inputType : 'text';
      if (control.type === 'number') control.step = 'any';
      if (box.min != null) control.min = box.min;
      if (box.max != null) control.max = box.max;
      control.placeholder = box.placeholder ?? (field ? '' : box.text ?? '');
      control.value = box.value ?? (box.type === 'date' ? box.text ?? '' : '');
    }
    if (control.required && !box.readonly) {
      control.title = `${box.text || box.id}（必填）`;
      const mark = document.createElementNS(canvas.namespaceURI, 'text');
      mark.setAttribute('x', field ? box.width - 12 : 3);
      mark.setAttribute('y', field ? 16 : box.height / 2 + 5);
      mark.setAttribute('fill', 'var(--preview-error)');
      mark.setAttribute('font-size', 16);
      mark.setAttribute('pointer-events', 'none');
      mark.textContent = '*';
      group.append(host, mark);
    } else group.append(host);
    control.oninput = control.onchange = () => {
      if (!anchor) clearNotice();
      if (control.hasAttribute('aria-invalid')) {
        const invalid = markInvalid(control);
        if (anchor === control) {
          if (!invalid) clearNotice();
          else if (message.textContent !== fieldMessage(control)) showNotice(control);
        }
      }
      if (toggle) {
        node.checked = control.checked;
        syncSwitch();
      } else node.value = control.value;
    };
    control.onblur = () => {
      if (anchor === control) clearNotice();
    };
    host.append(control);
  }
  function markInvalid(control) {
    const invalid = control.willValidate && !control.validity.valid;
    if (invalid) control.setAttribute('aria-invalid', 'true');
    else control.removeAttribute('aria-invalid');
    control.style.boxShadow = invalid ? 'inset 0 0 0 2px var(--preview-error)' : '';
    return invalid;
  }
  function validFields() {
    clearNotice();
    let first;
    for (const control of canvas.querySelectorAll('[data-form-field] > :is(input, select)')) {
      if (control.closest('[data-covered]')) continue;
      if (markInvalid(control)) first ??= control;
    }
    if (!first) return true;
    first.scrollIntoView({block:'nearest', inline:'nearest', behavior:'instant'});
    showNotice(first);
    first.focus({preventScroll:true});
    return false;
  }
  function paint(scroll=false) {
    clearNotice();
    const {data, nodes, stack, boardPage} = current;
    const theme = themes[boardPage.style], frame = {...data};
    // Scope native controls (including table filters) to the visited board.
    const colors = {blue:theme.primary, paper:theme.surface, line:theme.border,
      link:theme.link ?? theme.primary, action:theme.action ?? theme.primary};
    for (const key of ['primary-ink','ink','muted','soft','bg','line-strong','ring'])
      colors[key] = theme[key];
    for (const [name, value] of Object.entries(colors)) dialog.style.setProperty(`--${name}`, value);
    dialog.style.colorScheme = theme.scheme;
    dialog.style.setProperty('--preview-error', theme.scheme === 'dark' ? '#f87171' : '#dc2626');
    // Filter before layout so mutually exclusive tab panes share a flow slot.
    // Layout mutates layers, but table rows and levels are read-only.
    function visible(list) {
      return list.filter(n => {
        if (dialogLayer(n) && !stack.includes(n.id)) return false;
        const when = n.visibleWhen;
        if (when && (nodes.get(when.target)?.active ?? 0) !== when.index) return false;
        return true;
      }).map(n => n.children ? {...n, children:visible(n.children)} : {...n});
    }
    const dialogs = new Map(frame.nodes.filter(dialogLayer).map(n => [n.id,n]));
    frame.nodes = visible(frame.nodes.filter(n => !dialogLayer(n))
      .concat(stack.map(id => dialogs.get(id)).filter(Boolean)));
    visibleDialogs = flatLayers(frame.nodes).filter(dialogLayer).map(n => n.id);
    prepareTables(frame, current);
    layout(frame, theme);
    const boxes = new Map(flatLayers(frame.nodes).map(n => [n.id, n]));
    canvas.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
    canvas.innerHTML = scene(frame, theme);
    mountTables(canvas, current, paint);
    // Keep generated clip references local to this SVG, not the design SVG.
    for (const clip of canvas.querySelectorAll('clipPath[id]')) clip.id = `preview-${clip.id}`;
    for (const g of canvas.querySelectorAll('[clip-path]')) {
      g.setAttribute('clip-path', g.getAttribute('clip-path').replace('url(#', 'url(#preview-'));
    }
    // Only layers above the last modal scrim belong to the active form.
    const layers = [...canvas.querySelectorAll(':scope > g[data-id]')];
    const modal = layers.findLastIndex(group => {
      const n = nodes.get(group.dataset.id);
      return dialogLayer(n) && n.mask !== false;
    });
    for (let i = 0; i < modal; i++) layers[i].dataset.covered = '';
    for (const group of canvas.querySelectorAll('g[data-id]')) {
      const n = nodes.get(group.dataset.id);
      if (!n.tableId && ['field', 'input', 'select', 'date', 'switch'].includes(n.type)) {
        mountField(group, boxes.get(n.id), n, theme);
      }
      const validate = n.type === 'button' && n.validate === true;
      if (n.events?.length || n.type === 'tabs' || validate) group.classList.add('clickable');
      if (validate && !group.closest('[data-covered]')) {
        group.setAttribute('role', 'button');
        group.setAttribute('tabindex', '0');
        group.setAttribute('aria-label', n.text || '校验');
        group.onkeydown = event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          if (event.repeat) return;
          const target = group.querySelector('[data-part="0"]') ?? group;
          target.dispatchEvent(new MouseEvent('click', {bubbles:true}));
        };
      }
      if (!dialogLayer(n)) continue;
      if (n.mask !== false && group.parentElement === canvas) {
        const mask = group.previousElementSibling;
        mask.setAttribute('pointer-events', 'all');
        mask.classList.add('clickable');
        mask.dataset.dismiss = n.id;
      }
      for (const button of group.querySelectorAll(':scope > [data-action]')) {
        button.classList.add('clickable');
        if (button.dataset.action === 'close') button.dataset.dismiss = n.id;
      }
    }
    for (const control of canvas.querySelectorAll('[data-covered] :is(input, select, button, [tabindex])')) {
      control.setAttribute('tabindex', '-1');
    }
    $('preview-back').disabled = !history.length;
    picker.value = boardPage.id;
    if (standalone) document.title = boardPage.title;
    syncBoardHash(boardPage);
    resize();
    if (scroll) viewport.scrollTo(0, 0);
  }
  function dismiss(id) {
    current.stack = current.stack.filter(other => other !== id);
  }
  canvas.onclick = ({target}) => {
    if (target.closest('[data-control]')) return;
    if (target.closest('[data-covered]')) return;
    if (target.dataset.dismiss != null) {
      dismiss(target.dataset.dismiss);
      return paint();
    }
    let group = target.closest('g[data-id]'), part = Number(target.closest('[data-part]')?.dataset.part);
    while (group) {
      const n = current.nodes.get(group.dataset.id);
      const events = (n.events ?? []).filter(e => e.on === 'click' && (e.part == null || e.part === part));
      if (n.type === 'button' && n.validate === true) {
        if (!validFields()) return;
        if (!events.length) return showNotice();
      }
      if (dialogLayer(n) && (part === 3 || (part === 2 && !events.length))) {
        dismiss(n.id);
        return paint();
      }
      const tab = n.type === 'tabs' && part >= 0 && part < n.items.length;
      if (tab) n.active = part;
      for (const event of events) {
        const {action, target:id, index} = event;
        if (action === 'navigate') return navigate(id);
        if (action === 'back') return back();
        if (action === 'setTab') current.nodes.get(id).active = index;
        if (action === 'close' || action === 'open') {
          dismiss(id);
          if (action === 'open') current.stack.push(id);
        }
      }
      if (events.length || tab) return paint();
      // A child label is not a click on the parent's numbered button.
      part = NaN;
      group = group.parentElement.closest('g[data-id]');
    }
  };
  picker.onchange = () => navigate(picker.value);
  $('preview-back').onclick = back;
  $('preview-reset').onclick = reset;
  $('preview-exit').onclick = () => dialog.close();
  dialog.oncancel = e => {
    if (!visibleDialogs.length) return;
    e.preventDefault();
    dismiss(visibleDialogs.at(-1));
    paint();
  };
  dialog.onclose = () => {
    if (!standalone) syncBoardHash(page);
    clearNotice();
    history.length = 0;
    current = null;
    canvas.replaceChildren();
  };
  new ResizeObserver(resize).observe(viewport);
  window.addEventListener('hashchange', () => {
    if (!dialog.open) return;
    const target = workspace.boards[linkedBoardIndex()];
    if (target !== current.boardPage) return navigate(target.id);
    syncBoardHash(target);
    resize();
  });
  bind('preview', () => {
    picker.replaceChildren(...workspace.boards.map((p, i) => new Option(boardLabel(p, i), p.id)));
    dialog.showModal();
    reset();
  });
}
installPrototype();

// Rebuild alongside the other inspector fields. All changes use the same
// snapshot/render pipeline, including removal of a condition or last event.
function interactionPanel(node, box) {
  const list = $('event-list'), visibility = $('visibility');
  list.replaceChildren();
  visibility.replaceChildren();
  const boards = workspace.boards.map((p, i) => [p.id, `${boardLabel(p, i)} · ${p.id}`]);
  const tabs = [], dialogs = [];
  for (const [id, {box:n}] of entries) {
    const targets = dialogLayer(n) ? dialogs : n.type === 'tabs' ? tabs : null;
    if (targets) targets.push([id, `${n.text || names.get(n.type) || n.type} · ${id}`]);
  }
  const targets = {navigate:boards, open:dialogs, close:dialogs, setTab:tabs};
  const actions = [['navigate','跳转画板'], ['open','打开弹窗 / 抽屉'], ['close','关闭弹窗 / 抽屉'],
    ['setTab','切换标签'], ['back','返回上一画板']];
  function field(parent, title, options, value, change) {
    const label = document.createElement('label'), select = document.createElement('select');
    label.append(title, select);
    for (const [key, text, disabled] of options) {
      const option = new Option(text, key);
      option.disabled = !!disabled;
      select.add(option);
    }
    select.value = value;
    select.onchange = () => edit(() => { change(select.value); });
    parent.append(label);
  }
  function tabIndex(parent, binding) {
    const items = entries.get(binding.target).box.items;
    field(parent, '标签项', items.map((text,i) => [i, `${i+1} · ${text}`]), binding.index,
      value => { binding.index = +value; });
  }
  function makeEvent(action, previous={}) {
    const event = {on:'click', action};
    if (previous.part != null) event.part = previous.part;
    if (action !== 'back') {
      const choices = targets[action];
      event.target = (choices.find(([id]) => id === previous.target) ??
        choices.find(([id]) => action !== 'navigate' || id !== page.id) ?? choices[0])[0];
    }
    if (action === 'setTab') event.index = 0;
    return event;
  }
  $('add-event').onclick = () => {
    edit(() => {
      const action = boards.length > 1 ? 'navigate' : dialogs.length ? 'open' : tabs.length ? 'setTab' : 'back';
      const event = makeEvent(action);
      if (dialogLayer(node)) event.part = 2;
      if (node.type === 'tabs' || (node.type === 'sidebar' && state.part)) event.part = state.part;
      (node.events ??= []).push(event);
    });
    list.lastElementChild?.scrollIntoView({block:'nearest'});
  };
  for (const [i, event] of (node.events ?? []).entries()) {
    const card = document.createElement('section'), heading = document.createElement('strong');
    const remove = document.createElement('button');
    remove.textContent = '删除交互';
    remove.onclick = () => edit(() => { node.events.splice(i, 1); });
    heading.append(`点击 ${i+1}`, remove);
    card.append(heading);
    list.append(card);
    const parts = labels(box,true).map(({title,obj,key}, j) => [j, `${title} · ${obj[key] ?? ''}`]);
    if (dialogLayer(node)) parts.splice(3, 1); // Cancel always dismisses.
    if (event.part != null && !parts.some(([part]) => part === event.part))
      parts.push([event.part, `区域 ${event.part}`]);
    if (parts.length > 1 || event.part != null) {
      field(card, '点击区域', [['','整个图层'], ...parts], event.part ?? '', value => {
        if (value === '') delete event.part;
        else event.part = +value;
      });
    }
    field(card, '动作', actions.map(([key, title]) => [key, title, targets[key]?.length === 0]),
      event.action, value => { node.events[i] = makeEvent(value, event); });
    if (event.action === 'back') continue;
    field(card, event.action === 'navigate' ? '目标画板' : '目标图层', targets[event.action],
      event.target, value => {
        event.target = value;
        if (event.action === 'setTab') event.index = 0;
      });
    if (event.action === 'setTab') tabIndex(card, event);
  }
  if (tabs.length) {
    field(visibility, '标签联动显示', [['','始终显示'], ...tabs], node.visibleWhen?.target ?? '', value => {
      if (value) node.visibleWhen = {target:value, index:0};
      else delete node.visibleWhen;
    });
    if (node.visibleWhen) tabIndex(visibility, node.visibleWhen);
  }
}
