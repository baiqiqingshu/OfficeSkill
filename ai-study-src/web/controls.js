// Only enhance the editable session ID. The datalist stays the source of truth
// (study.js replaces its options when the topic changes).
(() => {
  if (!HTMLElement.prototype.showPopover ||
      !CSS.supports('appearance: base-select') ||
      !CSS.supports('selector(select::picker(select))') ||
      !CSS.supports('position-area: bottom span-right')) return;

  document.addEventListener('focusin', ({target: field}) => {
    if (!field.matches('input[name=sessionId][list=sessions]') || !field.list?.options.length) return;
    const source = field.list;
    const menu = document.createElement('div');
    menu.id = 'session-options';
    menu.className = 'session-options';
    menu.popover = 'manual';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', '已有会话 ID');
    source.after(menu);
    field.removeAttribute('list');
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    field.setAttribute('aria-controls', menu.id);
    field.setAttribute('aria-expanded', 'false');

    let active = -1;
    function close() {
      active = -1;
      field.removeAttribute('aria-activedescendant');
      field.setAttribute('aria-expanded', 'false');
      if (menu.matches(':popover-open')) menu.hidePopover();
    }
    function show(event) {
      if (event?.isComposing) return close();
      if (event?.type === 'click' && menu.matches(':popover-open')) return;
      const query = field.value.trim().toLowerCase();
      const options = [];
      for (const {value} of source.options) {
        if (!value || !value.toLowerCase().includes(query)) continue;
        const item = document.createElement('div');
        item.id = `${menu.id}-${options.length}`;
        item.setAttribute('role', 'option');
        item.textContent = value;
        options.push(item);
      }
      if (!options.length) return close();
      active = -1;
      field.removeAttribute('aria-activedescendant');
      menu.replaceChildren(...options);
      if (!menu.matches(':popover-open')) menu.showPopover();
      menu.scrollTop = 0;
      field.setAttribute('aria-expanded', 'true');
    }
    function choose(item) {
      close();
      field.value = item.textContent;
      field.removeEventListener('input', show);
      field.dispatchEvent(new Event('input', {bubbles: true}));
      field.addEventListener('input', show);
      field.dispatchEvent(new Event('change', {bubbles: true}));
    }
    function navigate(event) {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const open = menu.matches(':popover-open');
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        close();
      } else if (event.key === 'Enter' && active >= 0) {
        event.preventDefault();
        choose(menu.children[active]);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!open) show();
        const count = menu.childElementCount;
        if (!menu.matches(':popover-open')) return;
        event.preventDefault();
        menu.children[active]?.removeAttribute('aria-selected');
        active = event.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1;
        const item = menu.children[active];
        item.setAttribute('aria-selected', 'true');
        field.setAttribute('aria-activedescendant', item.id);
        item.scrollIntoView({block: 'nearest'});
      }
    }
    menu.onmousedown = event => event.preventDefault();
    menu.onclick = ({target}) => {
      if (target.getAttribute('role') === 'option') choose(target);
    };
    field.addEventListener('input', show);
    field.addEventListener('click', show);
    field.addEventListener('keydown', navigate);
    field.addEventListener('blur', () => {
      close();
      menu.remove();
      field.removeEventListener('input', show);
      field.removeEventListener('click', show);
      field.removeEventListener('keydown', navigate);
      for (const attr of ['role', 'aria-autocomplete', 'aria-controls', 'aria-expanded']) field.removeAttribute(attr);
      field.setAttribute('list', source.id);
    }, {once: true});
    show();
  });
})();
