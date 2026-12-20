(() => {
  function preview(source) {
    const dialog = document.createElement('dialog');
    dialog.className = 'study-preview';
    dialog.setAttribute('aria-label', '图片预览');

    const tools = document.createElement('div');
    tools.className = 'study-preview-tools';
    const title = document.createElement('span');
    title.textContent = source.alt || '图片预览';
    const zoom = document.createElement('button');
    zoom.className = 'outline';
    zoom.textContent = '原尺寸';
    const close = document.createElement('button');
    close.className = 'primary';
    close.textContent = '关闭';
    close.autofocus = true;
    tools.append(title, zoom, close);

    const stage = document.createElement('div');
    stage.className = 'study-preview-stage';
    stage.tabIndex = 0;
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.alt = source.alt;
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    status.textContent = '正在加载图片…';
    image.hidden = true;
    image.onload = () => {
      status.remove();
      image.hidden = false;
    };
    image.onerror = () => {
      zoom.disabled = true;
      status.textContent = '图片加载失败，请关闭后重试。';
    };
    image.src = source.src;
    stage.append(status, image);
    dialog.append(tools, stage);

    zoom.onclick = () => {
      const original = stage.classList.toggle('is-original');
      zoom.textContent = original ? '适应窗口' : '原尺寸';
      stage.scrollTo(0, 0);
    };
    close.onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target === dialog) dialog.close();
    };
    dialog.onclose = () => dialog.remove();
    // 仅在预览期间挂到页面末尾，保留编辑器作为首个 dialog。
    document.body.append(dialog);
    dialog.showModal();
  }

  window.studyImage = (src, alt = '') => {
    const trigger = document.createElement('span');
    trigger.className = 'study-image';
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-haspopup', 'dialog');
    const image = new Image();
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.alt = alt;
    const status = document.createElement('span');
    trigger.append(image, status);

    function load() {
      trigger.classList.remove('is-error');
      trigger.classList.add('is-loading');
      trigger.setAttribute('aria-busy', 'true');
      status.textContent = '正在加载图片…';
      image.hidden = false;
      image.src = src;
    }
    image.onload = () => {
      trigger.classList.remove('is-loading');
      trigger.removeAttribute('aria-busy');
      status.textContent = '';
      trigger.setAttribute('aria-label', alt ? `放大图片：${alt}` : '放大图片');
    };
    image.onerror = () => {
      image.hidden = true;
      trigger.classList.replace('is-loading', 'is-error');
      trigger.removeAttribute('aria-busy');
      status.textContent = `${alt ? `${alt}：` : ''}图片加载失败，点击重试`;
    };
    trigger.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      if (trigger.classList.contains('is-error')) load();
      else if (!trigger.classList.contains('is-loading')) preview(image);
    };
    trigger.onkeydown = event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) trigger.click();
    };
    load();
    return trigger;
  };
})();
