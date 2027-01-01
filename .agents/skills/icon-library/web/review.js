import { encode } from './export.js'

const sizes = [16, 24, 32, 48, 64]
const backgrounds = [[255, 255, 255], [28, 35, 50]]
const method = '占用按透明度加权，留白按不透明度 ≥10% 的边界计算。重心按像素不透明度估算，右、下为正。可见率为与浅底 / 深底合成后对比度 ≥3:1 的前景权重占比。'

async function raster(svg, size) {
  const url = URL.createObjectURL(await encode(svg, 'svg', size))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(image, 0, 0, size, size)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

function linear(channel) {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

const baseLight = backgrounds.map(luminance)

function measure(canvas) {
  const n = canvas.width
  const { data } = canvas.getContext('2d').getImageData(0, 0, n, n)
  let mass = 0, mx = 0, my = 0
  const gaps = [n, n, n, n]
  const visible = [0, 0]
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255
    if (!a) continue
    const x = (i / 4) % n, y = Math.floor(i / 4 / n)
    mass += a
    mx += a * (x + 0.5 - n / 2)
    my += a * (y + 0.5 - n / 2)
    if (a >= 0.1) {
      gaps[0] = Math.min(gaps[0], y)
      gaps[1] = Math.min(gaps[1], n - 1 - x)
      gaps[2] = Math.min(gaps[2], n - 1 - y)
      gaps[3] = Math.min(gaps[3], x)
    }
    backgrounds.forEach((bg, k) => {
      const light = luminance(bg.map((v, j) => v + a * (data[i + j] - v)))
      const ratio = (Math.max(light, baseLight[k]) + 0.05) / (Math.min(light, baseLight[k]) + 0.05)
      if (ratio >= 3) visible[k] += a
    })
  }
  return {
    n, coverage: mass / (n * n), gaps: gaps[0] === n ? null : gaps,
    dx: mass ? mx / mass : null, dy: mass ? my / mass : null,
    visibility: visible.map(v => mass ? v / mass : null),
  }
}

function warnings(rows) {
  const messages = []
  function flag(test, message) {
    const hits = rows.filter(test)
    if (!hits.length) return
    const scope = hits.length === rows.length ? '全部尺寸' : hits.map(r => r.n).join('/') + ' px'
    messages.push(`${scope}：${message}`)
  }
  flag(r => !r.gaps, '没有不透明度达 10% 的像素，检查视框、透明度和蒙版。')
  flag(r => r.gaps && r.coverage < 0.15, '占用不足 15%，可放大主体或加粗细线。')
  flag(r => r.gaps?.includes(0), '图形触边，非满版设计建议向内收边。')
  flag(r => r.gaps && Math.hypot(r.dx, r.dy) > r.n * 0.08, '重心偏离超过边长 8%，可沿偏移反向微调。')
  ;['浅', '深'].forEach((label, i) => {
    flag(r => r.gaps && r.visibility[i] < 0.6,
      `${label}底可见率低于 60%，可${i ? '提亮' : '压暗'}主色或增加对比描边。`)
  })
  return messages.length ? messages : ['未触发像素预警。']
}

const percent = value => value === null ? '—' : `${(value * 100).toFixed(1)}%`
const offset = value => (value > 0 ? '+' : '') + value.toFixed(1)

function metrics(r) {
  return [
    ['占用率', percent(r.coverage)],
    ['留白 · 上右下左', r.gaps ? `${r.gaps.join(' / ')} px` : '—'],
    ['重心偏移 · X / Y', r.dx === null ? '—' : `${offset(r.dx)} / ${offset(r.dy)} px`],
    ['可见率 · 浅 / 深', r.visibility.map(percent).join(' / ')],
  ]
}

function node(tag, cls, text) {
  const el = document.createElement(tag)
  el.className = `rv-${cls}`
  if (text !== undefined) el.textContent = text
  return el
}

function copy(canvas) {
  const result = canvas.cloneNode(false)
  result.getContext('2d').drawImage(canvas, 0, 0)
  return result
}

function desktop(frames, name) {
  const scene = node('div', 'scene')
  const shortcut = node('div', 'shortcut')
  shortcut.append(copy(frames.get(48)), node('span', 'name', name))
  const bar = node('div', 'bar')
  const active = node('div', 'active')
  active.append(copy(frames.get(24)))
  bar.append(node('span', 'start'), node('span', 'search'), active, node('span', 'clock', '10:24'))
  scene.append(shortcut, bar)
  return scene
}

function diagnostics(root, rows, messages) {
  const header = node('div', 'heading', '原色检测')
  const select = node('select', 'size')
  select.setAttribute('aria-label', '查看检测尺寸')
  for (const { n } of rows) select.add(new Option(`${n} px`, n))
  header.append(select)
  const summary = node('dl', 'metrics')
  function update() {
    summary.replaceChildren(...metrics(rows[select.selectedIndex]).flatMap(([key, value]) =>
      [node('dt', 'label', key), node('dd', 'value', value)]))
  }
  select.value = '32'
  select.addEventListener('change', update)
  update()
  const help = node('details', 'help')
  help.append(node('summary', 'explain', '测量方法'), method)
  root.append(header, summary, help)
  for (const message of messages) root.append(node('div', 'notice', message))
}

const current = new WeakMap()

export async function renderReview(host, svg, name) {
  const root = node('div', 'review')
  current.set(host, root)
  const title = String(name || '图标').replace(/[\r\n\t]+/g, ' ')
  const frames = new Map(await Promise.all(sizes.map(async n => [n, await raster(svg, n)])))
  const rows = Array.from(frames.values(), measure)
  const messages = warnings(rows)
  const header = node('div', 'heading', '实际尺寸 · px')
  const toggle = node('label', 'toggle')
  const check = node('input', 'gray')
  check.type = 'checkbox'
  check.addEventListener('change', () => root.classList.toggle('rv-mono', check.checked))
  toggle.append(check, '灰度预览')
  header.append(toggle)
  const labels = node('div', 'scale')
  for (const n of sizes) labels.append(node('span', 'tick', n))
  root.append(header, labels)
  backgrounds.forEach((bg, i) => {
    const strip = node('div', 'strip')
    strip.style.backgroundColor = `rgb(${bg.join(',')})`
    strip.setAttribute('role', 'img')
    strip.setAttribute('aria-label', `${title} · ${i ? '深' : '浅'}底多尺寸预览`)
    for (const frame of frames.values()) strip.append(copy(frame))
    root.append(strip)
  })
  root.append(node('div', 'caption', 'Windows 模拟 · 桌面 48 / 任务栏 24 px'), desktop(frames, title))
  diagnostics(root, rows, messages)
  if (current.get(host) === root) host.replaceChildren(root)
  return [
    `${title} · 原色像素检测`,
    ...rows.map(row => `${row.n} px：${metrics(row).map(pair => pair.join(' ')).join('；')}`),
    ...messages, method,
  ].join('\n')
}
