import { encode, download } from '/export.js';

function add(parent, tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, label, action, className) {
  const node = add(parent, 'button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function choices(parent, label, options, initial, change, swatches = false) {
  const group = add(parent, 'div', swatches ? 'id-swatches' : 'id-formats');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [key, name] of Object.entries(options)) {
    const item = button(group, swatches ? '' : name, () => {
      for (const child of group.children) child.setAttribute('aria-pressed', child === item);
      change(key);
    });
    item.setAttribute('aria-pressed', key === initial);
    if (swatches) {
      item.dataset.surface = key;
      item.title = name;
      item.setAttribute('aria-label', name);
    }
  }
}

function styleControls(panel, svg, update) {
  const controls = add(panel, 'div', 'id-section id-controls');
  const colorRow = add(controls, 'label', 'id-row', '颜色');
  const chip = add(colorRow, 'span', 'id-chip');
  const color = add(chip, 'input');
  color.type = 'color';
  color.value = '#182235';
  color.setAttribute('aria-label', '图标颜色');
  const hex = add(chip, 'span');

  const widthRow = add(controls, 'label', 'id-row', '线宽');
  const width = add(widthRow, 'input');
  Object.assign(width, { type: 'range', min: '0.5', max: '4', step: '0.25', value: '2' });
  width.setAttribute('aria-label', '图标线宽');
  const value = add(widthRow, 'span');
  // Some Lucide glyphs are filled outlines with no stroke to adjust.
  width.disabled = !svg.includes('stroke-width=');

  function refresh() {
    hex.textContent = color.value.toUpperCase();
    value.textContent = width.disabled ? '填充' : width.value;
    update(svg.replaceAll('currentColor', color.value)
      .replace(/stroke-width="[^"]*"/g, `stroke-width="${width.value}"`));
  }
  color.addEventListener('input', refresh);
  width.addEventListener('input', refresh);
  refresh();
}

function exportControls(panel, icon, getSvg, notify) {
  const actions = add(panel, 'div', 'id-section id-actions');
  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`已复制 ${label}`);
    } catch {
      notify('复制失败，请检查浏览器剪贴板权限');
    }
  }
  const copies = add(actions, 'div', 'id-copies');
  button(copies, '复制 SVG', () => copy(getSvg(), 'SVG'));
  button(copies, '复制 ID', () => copy(icon.id, 'ID')).title = icon.id;

  const row = add(actions, 'div', 'id-row');
  let format = 'svg';
  choices(row, '下载格式', { svg: 'SVG', png: 'PNG', ico: 'ICO' }, format, key => {
    format = key;
    setSizes();
  });
  const size = add(row, 'select');
  size.setAttribute('aria-label', '下载尺寸');
  function setSizes() {
    const sizes = [16, 24, 32, 48, 64, 96, 128, 256];
    if (format !== 'ico') sizes.push(512, 1024);
    const selected = Number(size.value) || (icon.collection === 'lucide' ? 24 : 128);
    size.replaceChildren(...sizes.map(n => new Option(`${n} px`, String(n))));
    size.value = String(Math.min(selected, sizes.at(-1)));
  }
  setSizes();
  const save = button(actions, '下载图标', async () => {
    const ext = format;
    const pixels = Number(size.value);
    save.disabled = true;
    save.textContent = '正在生成…';
    try {
      const blob = await encode(getSvg(), ext, pixels);
      const name = icon.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
      download(blob, `${name}-${pixels}.${ext}`);
    } catch {
      notify('下载失败，请检查图标或尝试其他格式');
    } finally {
      save.disabled = false;
      save.textContent = '下载图标';
    }
  }, 'id-save');
}

export function showDetail(icon, svg, close, notify) {
  const host = document.getElementById('detail');
  const panel = document.createElement('div');
  panel.className = 'icon-detail';
  const header = add(panel, 'div', 'id-row');
  add(header, 'h2', '', icon.name);
  button(header, '×', close, 'id-close').setAttribute('aria-label', '关闭详情');
  const source = add(panel, 'div', 'id-meta');
  const local = icon.collection === 'local';
  const lucide = icon.collection === 'lucide';
  add(source, 'span', '', local ? '本地 · 请自行核实许可' : lucide ? 'Lucide' : 'Devicon');
  const license = add(source, 'a', '', local ? '第三方声明 ↗' : lucide ? 'ISC / MIT ↗' : 'MIT ↗');
  Object.assign(license, { href: '/notices', target: '_blank', rel: 'noopener' });

  const toolbar = add(panel, 'div', 'id-row id-toolbar', '预览');
  const preview = add(panel, 'div', 'id-preview');
  preview.dataset.surface = 'white';
  choices(toolbar, '预览背景', { white: '白色', dark: '深色', grid: '棋盘格' }, 'white',
    key => { preview.dataset.surface = key; }, true);
  const large = add(preview, 'img');
  Object.assign(large, { width: 112, height: 112, alt: icon.name });
  large.addEventListener('error', () => notify('无法预览该 SVG'));
  const strip = add(preview, 'div', 'id-strip');
  const images = [large];
  for (const pixels of [16, 20, 24, 32, 48]) {
    const cell = add(strip, 'div');
    const image = add(cell, 'img');
    Object.assign(image, { width: pixels, height: pixels, alt: '' });
    add(cell, 'span', '', String(pixels));
    images.push(image);
  }
  let current;
  function update(text) {
    current = text;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    for (const image of images) image.src = url;
  }
  if (lucide) styleControls(panel, svg, update);
  else update(svg);
  exportControls(panel, icon, () => current, notify);
  host.replaceChildren(panel);
  host.scrollTop = 0;
}
