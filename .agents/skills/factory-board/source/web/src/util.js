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
