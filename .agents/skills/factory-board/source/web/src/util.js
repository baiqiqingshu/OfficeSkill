// 通用工具：格式化、阈值、深合并、剪贴板、下载、受限 Markdown

export const STATUS_COLORS = {
  run: '#2E9E5B', warn: '#D9A21B', alarm: '#D0453B',
  stop: '#8A9099', info: '#3E7CB1'
}
export const PALETTE = ['#4A6A8A', '#7A8B99', '#8C9A6E', '#B08D57', '#6E7F80', '#9A7B8C', '#5F7A6B', '#A3906F']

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
  if (filename) a.download = filename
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
    if (/^(\/|\.|#)/.test(u)) return `<a href="${esc(u)}">${txt}</a>`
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
