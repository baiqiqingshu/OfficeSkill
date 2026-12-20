(() => {
  'use strict';

  const workspace = document.getElementById('workspace');
  const sidebar = document.getElementById('study-sidebar');
  const toggle = document.getElementById('sidebar-toggle');
  const resizer = document.getElementById('sidebar-resizer');
  const narrow = matchMedia('(max-width: 800px)');
  const minimum = 300, initial = 350, maximum = 560;
  const key = 'ai-study.sidebar.';

  function read(name) {
    try { return localStorage.getItem(key + name); }
    catch { return null; }
  }
  function save(name, value) {
    try { localStorage.setItem(key + name, String(value)); }
    catch { /* 禁用本地存储时仍可在本页调整。 */ }
  }

  const folded = {desktop: read('desktop') === 'true', mobile: read('mobile') === 'true'};
  const mode = () => narrow.matches ? 'mobile' : 'desktop';
  const stored = Number(read('width'));
  let preferred = stored >= minimum && stored <= maximum ? stored : initial;
  let limit = maximum, width = preferred, drag = null;

  function setCollapsed(collapsed) {
    if (collapsed && (sidebar.contains(document.activeElement) || document.activeElement === resizer)) {
      toggle.focus({preventScroll: true});
    }
    workspace.classList.toggle('sidebar-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.title = collapsed ? '展开侧栏目录' : '收起侧栏目录';
    toggle.setAttribute('aria-label', toggle.title);
  }

  toggle.addEventListener('click', () => {
    const collapsed = !workspace.classList.contains('sidebar-collapsed');
    folded[mode()] = collapsed;
    save(mode(), collapsed);
    setCollapsed(collapsed);
    if (narrow.matches) window.scrollTo(0, 0);
  });

  window.studySidebar = {
    showContent() {
      if (!narrow.matches || sidebar.hidden) return;
      setCollapsed(true);
      window.scrollTo(0, 0);
    }
  };

  function resize(value) {
    width = Math.min(limit, Math.max(minimum, Math.round(value)));
    workspace.style.setProperty('--rail', `${width}px`);
    resizer.setAttribute('aria-valuenow', width);
    resizer.setAttribute('aria-valuetext', `${width} 像素`);
  }

  // 仅约束当前显示宽度，不把窗口缩小后的值写回用户偏好。
  new ResizeObserver(([entry]) => {
    if (narrow.matches) return;
    const available = entry.contentRect.width - parseFloat(getComputedStyle(resizer).flexBasis);
    limit = Math.max(minimum, Math.floor(Math.min(maximum, available * .46, available - 460)));
    resizer.setAttribute('aria-valuemax', limit);
    resize(drag ? width : preferred);
  }).observe(workspace);

  function remember(value) {
    preferred = value;
    resize(value);
    save('width', preferred);
  }

  resizer.addEventListener('pointerdown', e => {
    if (e.button !== 0 || drag) return;
    resizer.setPointerCapture(e.pointerId);
    resizer.focus({preventScroll: true});
    drag = {id: e.pointerId, x: e.clientX, width};
    resizer.classList.add('dragging');
  });
  resizer.addEventListener('pointermove', e => {
    if (e.pointerId === drag?.id) resize(drag.width + e.clientX - drag.x);
  });
  function finish(commit) {
    if (!drag) return;
    const {id, width: start} = drag;
    drag = null;
    resizer.classList.remove('dragging');
    if (resizer.hasPointerCapture(id)) resizer.releasePointerCapture(id);
    if (commit && width !== start) remember(width);
    else resize(preferred);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    resizer.addEventListener(type, e => {
      if (e.pointerId === drag?.id) finish(type === 'pointerup');
    });
  }
  resizer.addEventListener('dblclick', () => remember(initial));
  resizer.addEventListener('keydown', e => {
    if (drag) {
      if (e.key === 'Escape') finish(false);
      return;
    }
    const step = e.shiftKey ? 40 : 10;
    switch (e.key) {
      case 'ArrowLeft': remember(Math.max(minimum, width - step)); break;
      case 'ArrowRight': remember(Math.min(limit, width + step)); break;
      case 'Home': remember(minimum); break;
      case 'End': remember(limit); break;
      case 'Enter': remember(initial); break;
      default: return;
    }
    e.preventDefault();
  });

  narrow.addEventListener('change', () => {
    finish(false);
    setCollapsed(folded[mode()]);
  });
  setCollapsed(folded[mode()]);
})();
