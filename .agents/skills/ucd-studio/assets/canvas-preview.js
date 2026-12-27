// The native modal makes the editor inert. Each visit owns its own layer tree,
// tab state and overlay stack; neither navigation nor clicks call editor APIs.
function installPrototype() {
  const dialog = $('prototype'), viewport = $('preview-stage'), canvas = $('preview-svg');
  const picker = $('preview-board'), history = [];
  let current, visibleDialogs = [];
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'position:fixed;bottom:32px;left:50%;transform:translateX(-50%);z-index:10;pointer-events:none;padding:8px 16px;border-radius:8px;background:#166534;color:white';
  let noticeTimer;
  function showSuccess() {
    clearTimeout(noticeTimer);
    notice.textContent = '校验通过';
    dialog.append(notice);
    noticeTimer = setTimeout(() => notice.remove(), 1800);
  }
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
    const {width, height} = canvas.viewBox.baseVal;
    const scale = Math.max(.8, Math.min(2, viewport.clientWidth/width, viewport.clientHeight/height));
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
      mark.setAttribute('fill', '#dc2626');
      mark.setAttribute('font-size', 16);
      mark.setAttribute('pointer-events', 'none');
      mark.textContent = '*';
      group.append(host, mark);
    } else group.append(host);
    control.oninput = control.onchange = () => {
      notice.remove();
      control.setCustomValidity('');
      if (toggle) {
        node.checked = control.checked;
        syncSwitch();
      } else node.value = control.value;
      style.boxShadow = '';
    };
    host.append(control);
  }
  function validFields() {
    notice.remove();
    let first;
    for (const control of canvas.querySelectorAll('[data-form-field] > :is(input, select)')) {
      if (control.closest('[data-covered]')) continue;
      control.setCustomValidity(control.validity.valueMissing ? '此项为必填项' : '');
      const invalid = control.willValidate && !control.validity.valid;
      control.style.boxShadow = invalid ? 'inset 0 0 0 2px #dc2626' : '';
      if (invalid) first ??= control;
    }
    if (!first) return true;
    first.scrollIntoView({block:'nearest', inline:'nearest'});
    first.reportValidity();
    return false;
  }
  function paint(scroll=false) {
    notice.remove();
    const {data, nodes, stack, boardPage} = current;
    const theme = themes[boardPage.style], frame = {...data};
    // Scope native controls (including table filters) to the visited board.
    const colors = {blue:theme.primary, paper:theme.surface, line:theme.border,
      link:theme.link ?? theme.primary, action:theme.action ?? theme.primary};
    for (const key of ['primary-ink','ink','muted','soft','bg','line-strong','ring'])
      colors[key] = theme[key];
    for (const [name, value] of Object.entries(colors)) dialog.style.setProperty(`--${name}`, value);
    dialog.style.colorScheme = theme.scheme;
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
        if (!events.length) return showSuccess();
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
    history.length = 0;
    current = null;
    canvas.replaceChildren();
  };
  new ResizeObserver(resize).observe(viewport);
  bind('preview', () => {
    picker.replaceChildren(...workspace.boards.map(p => new Option(p.title, p.id)));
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
  const boards = workspace.boards.map(p => [p.id, `${p.title} · ${p.id}`]);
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
    const parts = labels(box).map(({title,obj,key}, j) => [j, `${title} · ${obj[key] ?? ''}`]);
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
