// 通用工具：格式化、阈值、深合并、剪贴板、下载、受限 Markdown

// DOM 内联样式使用 CSS 变量（随主题切换）；ECharts/Canvas 需要真实色值，使用 statusHex/paletteOf
export const STATUS_COLORS = {
  run: 'var(--fb-status-run)', warn: 'var(--fb-status-warn)', alarm: 'var(--fb-status-alarm)',
  stop: 'var(--fb-status-stop)', info: 'var(--fb-status-info)'
}
const STATUS_HEX = {
  light: { run: '#1E9E62', warn: '#D98F0B', alarm: '#D64545', stop: '#8A94A6', info: '#2F6FDE' },
  dark: { run: '#3CC083', warn: '#E8B04A', alarm: '#F0605F', stop: '#7B8698', info: '#5B9BFF' }
}
const PALETTES = {
  light: ['#2F6FDE', '#1AA38B', '#F2A93B', '#7C8CA5', '#E0685E', '#8C7AD0', '#47B1DB', '#9DB35E'],
  dark: ['#5B9BFF', '#3CC9AE', '#F5B955', '#9AA8BE', '#F2796F', '#A794E6', '#6CC4EA', '#B6CB79']
}
export const PALETTE = PALETTES.light
export function statusHex(dark) { return dark ? STATUS_HEX.dark : STATUS_HEX.light }
export function paletteOf(dark) { return dark ? PALETTES.dark : PALETTES.light }
export function isDarkTheme(t) { return t === 'graphite' || t === 'dark' }
export function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
export function clamp(v, a, b) { return Math.min(b, Math.max(a, v)) }

// ResizeObserver.observe 只接受 Element；Vue ref 在条件渲染/异步加载期间可能短暂为空。
// 所有尺寸观察统一先判空并校验 nodeType，避免一个控件异常扩散成全局错误。
export function isElement(v) { return !!(v && v.nodeType === 1) }
export function observeResize(el, callback) {
  if (typeof ResizeObserver === 'undefined' || !isElement(el)) return null
  const ro = new ResizeObserver(callback)
  ro.observe(el)
  return ro
}

// ---- 日期工具（均按本地时区，格式 YYYY-MM-DD）----
const p2 = n => String(n).padStart(2, '0')
export function toISODate(d) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
export function parseDate(s) {
  if (!s) return null
  const m = String(s).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}
export function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x }
export function daysBetween(a, b) { return Math.round((b.getTime() - a.getTime()) / 86400000) }

export function fmtNumber(v, opts = {}) {
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return '—'
  const n = Number(v)
  const decimals = opts.decimals
  if (opts.wan && Math.abs(n) >= 10000) {
    return trimNum(n / 10000, decimals ?? 1) + ' 万'
  }
  return trimNum(n, decimals ?? (Number.isInteger(n) ? 0 : 2))
}
function trimNum(n, d) {
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: d })
}
export function fmtPercent(v, decimals = 1) {
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return '—'
  let n = Number(v)
  if (Math.abs(n) <= 1) n = n * 100
  return n.toFixed(decimals) + '%'
}
export function fmtValue(v, format, opts = {}) {
  // 未指定格式时，文本（含日期字符串）原样显示，不做数字格式化
  if (!format && typeof v === 'string') return v === '' ? '—' : v
  if (format === 'percent') return fmtPercent(v, opts.decimals)
  if (format === 'date') return fmtDate(v)
  if (format === 'datetime') return fmtDateTime(v)
  if (format === 'int') return fmtNumber(v, { ...opts, decimals: 0 })
  return fmtNumber(v, opts)
}
export function fmtDate(v) {
  if (!v) return '—'
  const s = String(v)
  return s.length >= 10 ? s.slice(0, 10) : s
}
export function fmtDateTime(v) {
  if (!v) return '—'
  return String(v).slice(0, 19)
}
export function fmtTime(d = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// thresholds: [{lt:0.95,status:'alarm'},{lt:0.98,status:'warn'},{status:'run'}]
// 也支持 gte/lte/gt/le/eq 键；返回状态名或 null
export function statusOf(value, thresholds) {
  if (!Array.isArray(thresholds) || value === null || value === undefined || Number.isNaN(Number(value))) return null
  const v = Number(value)
  for (const t of thresholds) {
    if (t.lt !== undefined && v < t.lt) return t.status
    if (t.lte !== undefined && v <= t.lte) return t.status
    if (t.gt !== undefined && v > t.gt) return t.status
    if (t.gte !== undefined && v >= t.gte) return t.status
    if (t.eq !== undefined && v === t.eq) return t.status
    if (t.lt === undefined && t.lte === undefined && t.gt === undefined && t.gte === undefined && t.eq === undefined) return t.status
  }
  return null
}
export function statusColor(value, thresholds, fallback) {
  const s = statusOf(value, thresholds)
  return s ? (STATUS_COLORS[s] || fallback) : fallback
}

export function deepMerge(target, patch) {
  if (!patch || typeof patch !== 'object') return target
  for (const k of Object.keys(patch)) {
    const pv = patch[k]
    if (pv && typeof pv === 'object' && !Array.isArray(pv) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      deepMerge(target[k], pv)
    } else {
      target[k] = pv
    }
  }
  return target
}
export function deepClone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)) }

// ---- 剪贴板三级降级 ----
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return 'ok'
    }
  } catch (e) { /* fallthrough */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;left:-9999px;top:0'
    document.body.appendChild(ta)
    ta.focus(); ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    if (ok) return 'ok'
  } catch (e) { /* fallthrough */ }
  return 'fail'
}

export function download(url, filename) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename || ''
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  download(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

// ---- DOM → PNG 快照（本地实现；不抓取样式表、字体或图片等网络资源）----
// 方案与 html-to-image 相同：把内联计算样式后的 DOM 放入 SVG foreignObject，再绘到 canvas。
// 没有引用第三方运行包，避免依赖产物中的字符串触发项目的零外链扫描。
const SVG_NS = 'http://www.w3.org/2000/svg'
const SNAPSHOT_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE'])
const SNAPSHOT_RESOURCE_ATTRS = new Set(['src', 'href', 'xlink:href', 'poster', 'data', 'action', 'formaction', 'background', 'srcdoc'])
const XML_INVALID_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu

function isSnapshotIgnored(node) {
  return !!(node && node.nodeType === 1 && node.classList &&
    (node.classList.contains('fb-widget-ops') || node.hasAttribute('data-fb-copy-ignore')))
}

function localResourceValue(value) {
  const v = String(value || '').trim()
  return !v || v.startsWith('#') || /^data:/i.test(v)
}

function sanitizeCloneAttributes(clone) {
  if (!clone.attributes) return
  for (const attr of Array.from(clone.attributes)) {
    const name = attr.name.toLowerCase()
    if (name.startsWith('on') || name === 'srcset' || name === 'imagesrcset') clone.removeAttribute(attr.name)
    else if (SNAPSHOT_RESOURCE_ATTRS.has(name) && !localResourceValue(attr.value)) clone.removeAttribute(attr.name)
  }
}

function sanitizeCssUrls(value) {
  return String(value || '').replace(/url\(\s*(['"]?)([^"')]+)\1\s*\)/gi, (m, q, url) => {
    const u = String(url || '').trim()
    return (u.startsWith('#') || /^data:/i.test(u)) ? m : 'none'
  })
}

function stripAnimationAndTransition(style) {
  const remove = []
  for (let i = 0; i < style.length; i++) {
    const name = style.item(i)
    if (/^(?:-webkit-)?(?:animation|transition)(?:-|$)/.test(name)) remove.push(name)
  }
  for (const name of remove) style.removeProperty(name)
  // 计算样式已经记录当前动画帧；移除动画本身，避免 SVG 中从首帧重新播放导致截图失真。
  style.setProperty('animation', 'none')
  style.setProperty('transition', 'none')
}

function applyComputedStyle(computed, clone) {
  const target = clone.style
  if (!target) return
  if (computed.cssText) {
    target.cssText = sanitizeCssUrls(computed.cssText)
  } else {
    for (let i = 0; i < computed.length; i++) {
      const name = computed.item(i)
      if (!name || name === 'content') continue
      const value = sanitizeCssUrls(computed.getPropertyValue(name))
      target.setProperty(name, value, computed.getPropertyPriority(name))
    }
  }
  // 某些浏览器 cssText 不序列化 transform-origin；显式补上，保持图表/装饰元素位置。
  if (computed.transformOrigin) target.transformOrigin = computed.transformOrigin
  stripAnimationAndTransition(target)
}

function copyComputedStyle(src, clone) {
  let computed = null
  try { computed = window.getComputedStyle(src) } catch (e) { return }
  applyComputedStyle(computed, clone)
}

function decodeCssString(s) {
  return String(s || '').replace(/\\(.)/g, '$1')
}

function pseudoContent(value) {
  const raw = String(value || '').trim()
  if (!raw || raw === 'none' || raw === 'normal') return null
  const parts = []
  const re = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g
  let m
  while ((m = re.exec(raw))) parts.push(decodeCssString(m[1] !== undefined ? m[1] : m[2]))
  // counter()/attr() 等复杂 content 无法离线求值；以空文本保留装饰性几何样式。
  if (parts.length) return parts.join('')
  if (raw === '""' || raw === "''" || /^(?:counter|counters|attr)\(/.test(raw)) return ''
  return null
}

function clonePseudo(src, pseudo) {
  if (typeof HTMLElement === 'undefined' || !(src instanceof HTMLElement)) return null
  let computed = null
  try { computed = window.getComputedStyle(src, pseudo) } catch (e) { return null }
  const content = pseudoContent(computed.getPropertyValue('content'))
  if (content === null) return null
  const span = document.createElement('span')
  applyComputedStyle(computed, span)
  span.style.removeProperty('content')
  span.textContent = content
  return span
}

function imageFromCanvas(canvas) {
  const img = document.createElement('img')
  let data = ''
  try { data = canvas.toDataURL('image/png') } catch (e) {
    const err = new Error('画布内容受跨域限制，无法转换为 PNG')
    err.cause = e
    throw err
  }
  if (data && data !== 'data:,') img.setAttribute('src', data)
  const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 0, height: 0 }
  const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || canvas.width || 1))
  const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || canvas.height || 1))
  img.setAttribute('width', String(w))
  img.setAttribute('height', String(h))
  img.setAttribute('alt', '')
  return img
}

function imageFromVideo(video) {
  const w = video.videoWidth || video.clientWidth, h = video.videoHeight || video.clientHeight
  if (!w || !h || video.readyState < 2) return video.cloneNode(false)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    canvas.getContext('2d').drawImage(video, 0, 0, w, h)
    const img = imageFromCanvas(canvas)
    img.setAttribute('width', String(Math.max(1, Math.round(video.getBoundingClientRect().width || video.clientWidth || w))))
    img.setAttribute('height', String(Math.max(1, Math.round(video.getBoundingClientRect().height || video.clientHeight || h))))
    return img
  } catch (e) {
    return video.cloneNode(false)
  }
}

function inlineRasterImage(src, clone) {
  const original = src.currentSrc || src.getAttribute('src') || ''
  let data = ''
  if (src.complete && src.naturalWidth > 0 && src.naturalHeight > 0) {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = src.naturalWidth; canvas.height = src.naturalHeight
      canvas.getContext('2d').drawImage(src, 0, 0)
      data = canvas.toDataURL('image/png')
    } catch (e) { /* 跨域或尚未解码的图片留空，不触发额外网络请求 */ }
  }
  if (data) clone.setAttribute('src', data)
  else if (/^data:/i.test(original)) clone.setAttribute('src', original)
  else clone.removeAttribute('src')
  clone.setAttribute('alt', src.alt || '')
}

function copyFormState(src, clone) {
  const tag = src.tagName ? src.tagName.toUpperCase() : ''
  if (tag === 'TEXTAREA') clone.textContent = src.value
  else if (tag === 'INPUT') {
    clone.setAttribute('value', src.value == null ? '' : String(src.value))
    if (src.type === 'checkbox' || src.type === 'radio') {
      if (src.checked) clone.setAttribute('checked', '')
      else clone.removeAttribute('checked')
    }
  } else if (tag === 'OPTION') {
    if (src.selected) clone.setAttribute('selected', '')
    else clone.removeAttribute('selected')
  }
}

function applyScrollOffset(src, childClone) {
  if (!childClone || !childClone.style) return
  const x = src.scrollLeft || 0, y = src.scrollTop || 0
  if (!x && !y) return
  const current = childClone.style.transform
  const shift = `translate(${-x}px, ${-y}px)`
  if (!current || current === 'none') {
    childClone.style.transform = shift
    return
  }
  // 既有缩放/旋转不应把滚动位移再次缩放；参考 DOMMatrix 合成，失败时退回简单拼接。
  if (typeof DOMMatrix !== 'undefined') {
    try {
      const matrix = new DOMMatrix(current)
      const a = matrix.a, b = matrix.b, c = matrix.c, d = matrix.d
      matrix.a = 1; matrix.b = 0; matrix.c = 0; matrix.d = 1
      matrix.translateSelf(-x, -y)
      matrix.a = a; matrix.b = b; matrix.c = c; matrix.d = d
      childClone.style.transform = matrix.toString()
      return
    } catch (e) { /* fallthrough */ }
  }
  childClone.style.transform = `${shift} ${current}`
}

function cloneSnapshotNode(src, options, isRoot) {
  if (src.nodeType === 3) return document.createTextNode(src.nodeValue)
  if (src.nodeType !== 1) return null
  if (!isRoot && options.filter && !options.filter(src)) return null
  const tag = src.tagName.toUpperCase()
  if (SNAPSHOT_SKIP_TAGS.has(tag)) return null

  let clone
  if (tag === 'CANVAS') clone = imageFromCanvas(src)
  else if (tag === 'VIDEO') clone = imageFromVideo(src)
  else {
    clone = src.cloneNode(false)
    if (tag === 'IMG') inlineRasterImage(src, clone)
  }
  sanitizeCloneAttributes(clone)
  copyComputedStyle(src, clone)
  copyFormState(src, clone)

  const before = clonePseudo(src, '::before')
  const after = clonePseudo(src, '::after')
  if (before) clone.appendChild(before)

  // textarea 的显示值已经写入 textContent；其它节点递归复制。Shadow DOM 只读遍历，不执行其中脚本。
  if (tag !== 'TEXTAREA') {
    const nodes = []
    if (src.shadowRoot) nodes.push(...Array.from(src.shadowRoot.childNodes))
    nodes.push(...Array.from(src.childNodes))
    for (const child of nodes) {
      const childClone = cloneSnapshotNode(child, options, false)
      if (!childClone) continue
      applyScrollOffset(src, childClone)
      clone.appendChild(childClone)
    }
  }
  if (after) clone.appendChild(after)
  return clone
}

function findById(root, id) {
  if (!root || !root.querySelectorAll) return null
  if (root.nodeType === 1 && root.getAttribute && root.getAttribute('id') === id) return root
  for (const el of root.querySelectorAll('[id]')) if (el.getAttribute('id') === id) return el
  return null
}

function ensureSvgSymbols(clone, options) {
  if (!clone.querySelectorAll) return
  const missing = new Map()
  for (const use of Array.from(clone.querySelectorAll('use'))) {
    const href = use.getAttribute('href') || use.getAttribute('xlink:href') || ''
    if (!href.startsWith('#')) continue
    const id = href.slice(1)
    if (!id || findById(clone, id) || missing.has(id)) continue
    const def = document.getElementById(id)
    if (def) missing.set(id, def)
  }
  if (!missing.size) return
  const holder = document.createElementNS(SVG_NS, 'svg')
  holder.setAttribute('width', '0')
  holder.setAttribute('height', '0')
  holder.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;display:none')
  const defs = document.createElementNS(SVG_NS, 'defs')
  for (const def of missing.values()) {
    const copy = cloneSnapshotNode(def, { ...options, filter: null }, false)
    if (copy) defs.appendChild(copy)
  }
  holder.appendChild(defs)
  clone.appendChild(holder)
}

function collectCssVarNames() {
  const names = new Set()
  const scanStyle = style => {
    if (!style) return
    for (let i = 0; i < style.length; i++) {
      const name = style.item(i)
      if (name && name.startsWith('--fb-')) names.add(name)
    }
  }
  const scanRules = rules => {
    for (const rule of Array.from(rules || [])) {
      scanStyle(rule.style)
      if (rule.cssRules) scanRules(rule.cssRules)
    }
  }
  for (const sheet of Array.from(document.styleSheets || [])) {
    try { scanRules(sheet.cssRules) } catch (e) { /* 跨域样式表不可读；本项目离线运行时不会出现 */ }
  }
  scanStyle(document.documentElement && document.documentElement.style)
  return Array.from(names)
}

function copyThemeVars(clone) {
  if (!clone.style) return
  const rootStyle = window.getComputedStyle(document.documentElement)
  for (const name of collectCssVarNames()) {
    const value = rootStyle.getPropertyValue(name)
    if (value) clone.style.setProperty(name, value)
  }
}

function serializeForeignObject(clone, width, height) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('xmlns', SVG_NS)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  const foreign = document.createElementNS(SVG_NS, 'foreignObject')
  foreign.setAttribute('width', '100%')
  foreign.setAttribute('height', '100%')
  foreign.setAttribute('x', '0')
  foreign.setAttribute('y', '0')
  foreign.appendChild(clone)
  svg.appendChild(foreign)
  const xml = new XMLSerializer().serializeToString(svg).replace(XML_INVALID_CHARS, '')
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
}

function loadSvgImage(url, timeout) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    let settled = false
    const fail = err => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    }
    const done = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(img)
    }
    const timer = setTimeout(() => fail(new Error('生成 PNG 超时')), timeout || 15000)
    img.onload = async () => {
      try { if (img.decode) await img.decode() } catch (e) { /* 已触发 onload 时仍尝试绘制 */ }
      const raf = window.requestAnimationFrame || (fn => setTimeout(fn, 0))
      raf(done)
    }
    img.onerror = () => fail(new Error('DOM 快照渲染失败'))
    img.src = url
  })
}

function transparentColor(color) {
  const c = String(color || '').trim().toLowerCase().replace(/\s+/g, '')
  return !c || c === 'transparent' || c === '#0000' || c === '#00000000' || /^(?:rgba|hsla)\([^)]*,0(?:\.0+)?\)$/.test(c)
}

function effectiveBackground(el) {
  let cur = el
  while (cur && cur.nodeType === 1) {
    const color = window.getComputedStyle(cur).backgroundColor
    if (!transparentColor(color)) return color
    cur = cur.parentElement
  }
  const body = window.getComputedStyle(document.body).backgroundColor
  return transparentColor(body) ? '#ffffff' : body
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG 编码失败')), 'image/png')
      return
    }
    try {
      const bin = window.atob(canvas.toDataURL('image/png').split(',')[1])
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      resolve(new Blob([bytes], { type: 'image/png' }))
    } catch (e) { reject(e) }
  })
}

function snapshotPixelRatio(width, height, requested) {
  let ratio = requested || 2
  ratio = Math.min(ratio, 16384 / width, 16384 / height)
  const pixels = width * height * ratio * ratio
  const maxPixels = 20000000
  if (pixels > maxPixels) ratio = Math.sqrt(maxPixels / (width * height))
  return Math.max(0.2, ratio)
}

// 将整个元素（含 canvas、SVG、表格和文本）渲染为 PNG Blob。默认排除运行时操作按钮。
export async function domToPngBlob(el, options = {}) {
  if (!isElement(el)) throw new Error('截图目标不存在')
  const rect = el.getBoundingClientRect()
  const width = Math.max(1, Math.ceil(el.offsetWidth || rect.width || 0))
  const height = Math.max(1, Math.ceil(el.offsetHeight || rect.height || 0))
  if (!width || !height) throw new Error('截图目标尺寸为空')

  const userFilter = options.filter
  const filter = node => !isSnapshotIgnored(node) && (!userFilter || userFilter(node))
  const clone = cloneSnapshotNode(el, { ...options, filter }, true)
  if (!clone) throw new Error('截图目标为空')
  copyThemeVars(clone)
  ensureSvgSymbols(clone, { filter })
  // 只截取元素边框盒，不包含外边距；同时固定尺寸，避免克隆节点脱离父级后百分比尺寸失效。
  clone.style.margin = '0'
  clone.style.width = width + 'px'
  clone.style.height = height + 'px'
  clone.style.maxWidth = 'none'
  clone.style.maxHeight = 'none'

  const svgUrl = serializeForeignObject(clone, width, height)
  const img = await loadSvgImage(svgUrl, options.timeout)
  const ratio = snapshotPixelRatio(width, height, options.pixelRatio || 2)
  const outW = Math.max(1, Math.round(width * ratio))
  const outH = Math.max(1, Math.round(height * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前环境不支持 Canvas 2D')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff'
  try { ctx.fillStyle = options.backgroundColor || effectiveBackground(el) } catch (e) { /* 保留白色兜底 */ }
  ctx.fillRect(0, 0, outW, outH)
  try { ctx.drawImage(img, 0, 0, outW, outH) } catch (e) {
    const err = new Error('DOM 快照绘制失败：' + (e && e.message ? e.message : e))
    err.cause = e
    throw err
  }
  return canvasToPngBlob(canvas)
}

export function canWriteImageClipboard() {
  if (!window.isSecureContext || !navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') return false
  if (typeof ClipboardItem.supports === 'function') {
    try { return !!ClipboardItem.supports('image/png') } catch (e) { return false }
  }
  return true
}

// 优先写 image/png 剪贴板；不支持或被拒绝时下载同一个 Blob，调用方根据 mode 明确提示。
export async function copyElementPng(el, filename, options = {}) {
  const blobPromise = domToPngBlob(el, options)
  blobPromise.catch(() => {}) // 剪贴板拒绝时仍会在下方统一处理渲染错误，避免未处理 Promise
  let writeError = null
  if (canWriteImageClipboard()) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })])
      return { mode: 'clipboard' }
    } catch (e) {
      writeError = e
    }
  }
  const blob = await blobPromise
  downloadBlob(blob, filename || '控件.png')
  return { mode: 'download', reason: writeError || 'unsupported' }
}

export function pngFilename(title) {
  const base = String(title || '控件').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').replace(/\s+/g, ' ').trim() || '控件'
  return base.slice(0, 80) + '.png'
}

export function debounce(fn, ms) {
  let t
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms) }
}

export function uid(prefix = 'w') {
  return prefix + '_' + Math.random().toString(36).slice(2, 9)
}

// ---- 受限 Markdown（无 HTML、无外链）----
function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function inline(s) {
  let out = esc(s)
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  // 链接仅允许站内相对路径与锚点；外链一律只显示文本
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, txt, url) => {
    const u = url.trim()
    if (/^(javascript:|data:|[a-z]+:)/i.test(u)) return txt
    if (/^(\/(?!\/)|\.|#)/.test(u)) return `<a href="${esc(u)}">${txt}</a>`
    return txt
  })
  return out
}
export function renderMarkdown(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n')
  const html = []
  let i = 0, inList = null, inCode = false, codeBuf = [], inTable = false
  const closeList = () => { if (inList) { html.push(`</${inList}>`); inList = null } }
  const closeTable = () => { if (inTable) { html.push('</table>'); inTable = false } }
  while (i < lines.length) {
    const line = lines[i]
    if (/^```/.test(line)) {
      if (inCode) { html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>'); codeBuf = []; inCode = false }
      else { closeList(); closeTable(); inCode = true }
      i++; continue
    }
    if (inCode) { codeBuf.push(line); i++; continue }
    if (/^\s*$/.test(line)) { closeList(); closeTable(); i++; continue }
    const h = line.match(/^(#{1,4})\s+(.*)/)
    if (h) { closeList(); closeTable(); html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      closeTable()
      const ordered = /^\s*\d+\./.test(line)
      const tag = ordered ? 'ol' : 'ul'
      if (inList !== tag) { closeList(); html.push(`<${tag}>`); inList = tag }
      html.push('<li>' + inline(line.replace(/^\s*([-*+]|\d+\.)\s+/, '')) + '</li>')
      i++; continue
    }
    if (/^\s*>/.test(line)) { closeList(); closeTable(); html.push('<blockquote>' + inline(line.replace(/^\s*>\s?/, '')) + '</blockquote>'); i++; continue }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { closeList(); closeTable(); html.push('<hr>'); i++; continue }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      closeList()
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      if (/^[\s:-]+$/.test(cells.join('|'))) { i++; continue } // 分隔行
      if (!inTable) { html.push('<table>'); inTable = true }
      const firstRow = !html.slice(-2).some(x => x === '<tr>')
      const tag = html[html.length - 1] === '<table>' ? 'th' : 'td'
      html.push('<tr>' + cells.map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>')
      i++; continue
    }
    closeList(); closeTable()
    html.push('<p>' + inline(line) + '</p>')
    i++
  }
  if (inCode) html.push('<pre><code>' + esc(codeBuf.join('\n')) + '</code></pre>')
  closeList(); closeTable()
  return html.join('\n')
}

// 当前班次计算：shifts [{name,start:'HH:MM',end:'HH:MM'}]
export function currentShift(shifts, now = new Date()) {
  if (!Array.isArray(shifts) || !shifts.length) return null
  const mins = now.getHours() * 60 + now.getMinutes()
  const toMin = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0) }
  for (const sh of shifts) {
    const a = toMin(sh.start), b = toMin(sh.end)
    if (a <= b ? (mins >= a && mins < b) : (mins >= a || mins < b)) return sh.name
  }
  return null
}
