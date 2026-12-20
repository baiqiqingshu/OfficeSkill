'use strict';

(() => {
  const tags = new Set([
    'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
    'em', 'strong', 'del', 'pre', 'code', 'ul', 'ol', 'li',
    'table', 'thead', 'tbody', 'tr', 'th', 'td'
  ]);

  function localImage(value, inlineCode = false) {
    let path;
    try {
      path = decodeURIComponent(value.trim());
    } catch {
      return null;
    }
    if (inlineCode) {
      path = path.replace(/\\/g, '/');
      if (!/(?:^|\/)(?:attachments|images|assets)\//i.test(path)) return null;
    }
    if (!/\.(?:png|jpe?g|gif|webp)$/i.test(path) || /[\\:?#<>"|*\x00-\x1f\x7f]/.test(path)) return null;
    if (path.split('/').some(part => !part || part === '..')) return null;
    return '/api/image?' + new URLSearchParams({path});
  }

  function linkURL(value) {
    try {
      const url = new URL(value);
      if (['http:', 'https:', 'mailto:'].includes(url.protocol) && !url.username && !url.password) return url;
    } catch {
      // Relative destinations other than local images are not navigable.
    }
    return null;
  }

  function image(source) {
    const src = source.getAttribute('src') || '';
    const alt = source.getAttribute('alt') || '';
    const local = localImage(src);
    if (local) return window.studyImage(local, alt);
    if (/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/]+={0,2}$/i.test(src)) {
      return window.studyImage(src, alt);
    }

    const url = linkURL(src);
    const host = url?.hostname.replace(/\.$/, '');
    // Only offer HTTPS domain names, never IP literals or local hostnames.
    if (url?.protocol !== 'https:' || !/\.[a-z][a-z0-9-]+$/i.test(host) ||
        /\.(?:localhost|local|internal|lan|home|arpa)$/i.test(host)) {
      return alt || '图片地址不受支持';
    }
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'md-remote-image';
    load.textContent = `加载外部图片（${url.host}）${alt}`;
    load.addEventListener('click', () => load.replaceWith(window.studyImage(url.href, alt)), {once: true});
    return load;
  }

  function link(source, target) {
    const href = source.getAttribute('href') || '';
    const local = localImage(href);
    const url = linkURL(href);
    // Avoid nesting preview controls inside a navigation link.
    const hasImage = source.querySelector('img');
    if (url && !hasImage) {
      const anchor = document.createElement('a');
      anchor.href = url.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      if (source.title) anchor.title = source.title;
      clean(source, anchor, true);
      target.append(anchor);
    } else {
      clean(source, target, true);
      if (local && !hasImage) target.append(window.studyImage(local, source.textContent || href));
    }
  }

  function clean(parent, target, skipCode = false) {
    for (const source of parent.childNodes) {
      if (source.nodeType === Node.TEXT_NODE) {
        target.append(source.data);
        continue;
      }
      if (source.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      const tag = source.localName;
      if (tag === 'img') {
        target.append(image(source));
      } else if (tag === 'a') {
        link(source, target);
      } else if (tag === 'input' && source.type === 'checkbox') {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.disabled = true;
        box.checked = source.hasAttribute('checked');
        target.append(box);
      } else if (tags.has(tag)) {
        const node = document.createElement(tag);
        if (tag === 'ol' && source.hasAttribute('start')) node.start = source.start;
        if (tag === 'th' || tag === 'td') {
          const align = [source.getAttribute('align'), source.style.textAlign]
            .find(value => /^(left|center|right)$/i.test(value));
          if (align) node.setAttribute('align', align.toLowerCase());
        }
        clean(source, node, skipCode || tag === 'pre');
        if (tag === 'table') {
          const wrapper = document.createElement('div');
          wrapper.className = 'md-table';
          wrapper.append(node);
          target.append(wrapper);
        } else {
          target.append(node);
        }
        if (tag === 'code' && !skipCode) {
          const src = localImage(node.textContent, true);
          if (src) target.append(window.studyImage(src, node.textContent));
        }
      }
    }
  }

  window.studyMarkdown = html => {
    // Template contents are inert. Never adopt response nodes or copy arbitrary attributes.
    const template = document.createElement('template');
    template.innerHTML = html;
    const fragment = document.createDocumentFragment();
    clean(template.content, fragment);
    return fragment;
  };
})();
