// 全局状态：看板信息、页面、控件数据、主题、刷新、toast
import { markRaw, reactive } from 'vue'
import { api, ApiError } from './api.js'
import { isDarkTheme } from './util.js'

export const state = reactive({
  board: null,          // /api/board 返回 {boardId,title,theme,tokens,settings,pages:[{id,title}]}
  page: null,           // 当前页面完整定义 {id,title,filters,widgets,play,layout}
  widgetData: {},       // widgetId -> {loading,error,data,updatedAt}
  filters: {},          // 页面筛选值 key -> value
  optionVersion: 0,
  datasetOptionVersions: new Map(),
  theme: 'steel',       // 兼容旧值：steel=浅色 / graphite=深色
  online: true,
  updatedAt: null,
  customComponents: {}  // name -> registered component or 'error'
})

// ---------- toast ----------
export const toasts = reactive([])
let toastSeq = 0
export function toast(message, type = 'info', ms = 4000) {
  const id = ++toastSeq
  toasts.push({ id, message: String(message), type })
  if (toasts.length > 5) toasts.splice(0, toasts.length - 5)
  if (ms > 0) setTimeout(() => dismissToast(id), ms)
  return id
}
export function dismissToast(id) {
  const i = toasts.findIndex(t => t.id === id)
  if (i >= 0) toasts.splice(i, 1)
}
export function toastError(e) {
  let msg = e && e.message ? e.message : String(e)
  if (e instanceof ApiError && Array.isArray(e.details) && e.details.length) {
    const d = e.details.slice(0, 5).map(x => typeof x === 'string' ? x : (x.reason || x.message || JSON.stringify(x))).join('；')
    msg += '：' + d
  }
  toast(msg, 'error', 6000)
}

// ---------- 主题 ----------
// board.json 的 theme 取值 steel/graphite 保持不变：steel=浅色（办公）、graphite=深色（大屏）。
// DOM 上使用 data-theme="light|dark"。
export function normalizeTheme(t) {
  return isDarkTheme(t) ? 'graphite' : 'steel'
}
export function applyTheme(t, tokens) {
  state.theme = normalizeTheme(t)
  const root = document.documentElement
  root.setAttribute('data-theme', state.theme === 'graphite' ? 'dark' : 'light')
  // tokens 覆盖（只允许 --fb-* 变量与短名）
  if (root._fbTokens) for (const k of root._fbTokens) root.style.removeProperty(k)
  root._fbTokens = []
  if (tokens && typeof tokens === 'object') {
    for (const [k, v] of Object.entries(tokens)) {
      const prop = k.startsWith('--') ? k : '--fb-' + k
      if (!/^--fb-[a-z0-9-]+$/.test(prop) || typeof v !== 'string') continue
      root.style.setProperty(prop, v)
      root._fbTokens.push(prop)
    }
  }
}
export function toggleTheme() {
  applyTheme(state.theme === 'graphite' ? 'steel' : 'graphite', state.board && state.board.tokens)
  try { localStorage.setItem('fb-theme', state.theme) } catch (e) {}
}

// ---------- 数据加载 ----------
// 按 board.json 的 pages 顺序排列（服务端返回顺序不保证与定义一致）
export function orderPages(pages) {
  const ids = state.board && state.board.board && state.board.board.pages
  if (!Array.isArray(pages) || !Array.isArray(ids)) return pages
  const idx = new Map(ids.map((id, i) => [id, i]))
  return [...pages].sort((a, b) => (idx.has(a.id) ? idx.get(a.id) : 9999) - (idx.has(b.id) ? idx.get(b.id) : 9999))
}

export async function loadBoard() {
  const data = await api('/api/board')
  state.board = data
  if (Array.isArray(data.pages)) data.pages = orderPages(data.pages)
  let saved = null
  try { saved = localStorage.getItem('fb-theme') } catch (e) {}
  applyTheme(saved || data.theme || 'steel', data.tokens)
  return data
}

function walkWidgets(widgets, visit) {
  for (const w of widgets || []) {
    visit(w)
    if (Array.isArray(w.props?.widgets)) walkWidgets(w.props.widgets, visit)
  }
}

export async function loadPage(pageId, isCurrent = () => true) {
  const [data, revision] = await Promise.all([
    api(`/api/board/pages/${encodeURIComponent(pageId)}`),
    readRevision()
  ])
  if (!isCurrent()) return
  state.page = data
  // 清理已不在当前页的控件数据，避免长期运行时累积
  const keep = new Set()
  walkWidgets(data.widgets, w => keep.add(w.id))
  for (const id of Object.keys(state.widgetData)) if (!keep.has(id)) delete state.widgetData[id]
  startAutoRefresh(revision)
  return data
}

let querySeq = 0
const widgetJobs = new WeakMap()
export async function loadWidgetData(widget, filters) {
  const id = widget.id
  if (!state.widgetData[id]) state.widgetData[id] = { loading: false, error: null, data: null, updatedAt: null, seq: 0 }
  const slot = state.widgetData[id] // 取响应式代理，保证后续写入可触发更新
  slot.seq = ++querySeq
  // 同一控件最多一个在途请求，期间的多次刷新只补查最后一次。
  const active = widgetJobs.get(slot)
  if (active) {
    active.next = { widget, filters }
    return active.promise
  }
  const job = { next: { widget, filters } }
  widgetJobs.set(slot, job)
  slot.loading = true
  job.promise = runWidgetJob(id, slot, job)
  return job.promise
}

async function runWidgetJob(id, slot, job) {
  try {
    while (job.next && state.widgetData[id] === slot) {
      const { widget, filters } = job.next
      job.next = null
      try {
        const res = await api('/api/board/query', { method: 'POST', body: { widgetId: id, filters: filters || {} } })
        if (job.next || state.widgetData[id] !== slot) continue
        // 明细以整份快照替换，保留 slot.data 的响应性，不代理每一行。
        slot.data = widget.type === 'multi-table' && res ? markRaw(res) : res
        slot.error = null
        slot.updatedAt = new Date()
        state.online = true
      } catch (e) {
        if (job.next || state.widgetData[id] !== slot) continue
        if (e.code === 'NETWORK') {
          state.online = false // 断线保留旧数据
          if (revisionWatch) revisionWatch.revision = null
        } else {
          slot.error = e
        }
      }
    }
  } finally {
    widgetJobs.delete(slot)
    slot.loading = false
    if (state.widgetData[id] === slot) state.updatedAt = new Date()
  }
}

// 文本/面板/班次信息条/筛选栏没有查询，不需要请求数据
export function hasQuery(w) { return !!(w && (w.query || (w.queries && Object.keys(w.queries).length))) }

export function refreshPageWidgets() {
  return refreshWidgets()
}

function refreshWidgets(dataset, skipBusy = false) {
  const seen = new Set()
  const requests = []
  walkWidgets(state.page?.widgets, w => {
    if (!w.id || !hasQuery(w) || seen.has(w.id)) return
    if (dataset && w.query?.dataset !== dataset &&
        !Object.values(w.queries || {}).some(q => q?.dataset === dataset)) return
    if (skipBusy && state.widgetData[w.id]?.loading) return
    seen.add(w.id)
    requests.push(loadWidgetData(w, state.filters))
  })
  return Promise.all(requests)
}

export function notifyDataChanged(dataset, revision) {
  const watch = revisionWatch
  // 只确认连续的本地写入。PATCH 可乱序返回，缺号可能来自其他窗口，
  // 不能直接跳到最新版本；下次轮询仍有缺口时整页补查。
  if (watch && Number.isSafeInteger(watch.revision) && Number.isSafeInteger(revision)) {
    if (revision <= watch.revision || watch.local.has(revision)) return Promise.resolve([])
    watch.local.add(revision)
    while (watch.local.delete(watch.revision + 1)) watch.revision++
  }
  clearFilterOptionCache(dataset)
  return refreshWidgets(dataset)
}

// 在初次数据查询之前获取基线，避免将查询期间发生的写入误认为已显示。
export async function readRevision() {
  try {
    const data = await api('/api/board/revision', { timeout: 3000 })
    return data.revision ?? null
  } catch { return null }
}

let revisionWatch = null
async function pollRevision() {
  const watch = revisionWatch
  if (!watch || watch.busy || document.hidden) return
  watch.busy = true
  try {
    const before = watch.revision
    const revision = await readRevision()
    if (watch !== revisionWatch || revision === null || revision === watch.revision) return
    // 轮询请求发出后本地保存已推进版本，不用旧响应回退基线。
    if (before !== watch.revision && revision < watch.revision) return
    watch.local.clear()
    watch.revision = revision
    await notifyDataChanged()
  } finally {
    watch.busy = false
  }
}

let refreshTimer = null
export function startAutoRefresh(revision, sec = state.board?.settings?.refreshSeconds ?? 60) {
  stopAutoRefresh()
  clearFilterOptionCache()
  revisionWatch = { revision, local: new Set(), busy: false, timer: setInterval(pollRevision, 3000) }
  document.addEventListener('visibilitychange', pollRevision)
  if (sec > 0) {
    refreshTimer = setInterval(() => {
      if (document.hidden) return // 页面不可见时不刷新，节省资源
      refreshWidgets(null, true)
    }, sec * 1000)
  }
}
export function stopAutoRefresh() {
  document.removeEventListener('visibilitychange', pollRevision)
  if (revisionWatch) { clearInterval(revisionWatch.timer); revisionWatch = null }
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null }
}

// ---------- 筛选器选项（过滤器定义只给 dataset/field 时，向后端取去重值）----------
const optionCache = new Map()
const optionJobs = new Map()
export async function loadFilterOptions(def) {
  if (!def || !def.dataset || !def.field) return []
  const { dataset, field } = def
  if (!optionCache.has(dataset)) optionCache.set(dataset, new Map())
  const fields = optionCache.get(dataset)
  if (fields.has(field)) return fields.get(field)
  // 缓存失效不打断在途查询；等它结束后只执行仍有效的最新一轮。
  const key = JSON.stringify([dataset, field])
  const p = Promise.resolve(optionJobs.get(key)).then(async () => {
    if (optionCache.get(dataset) !== fields) return []
    const res = await api('/api/admin/query', {
      method: 'POST',
      body: { dataset, dimensions: [{ field }], sort: [{ by: field, dir: 'asc' }], limit: 200 }
    })
    return (res.rows || []).map(r => r[field]).filter(v => v !== null && v !== undefined && v !== '').map(String)
  }).catch(() => {
    fields.delete(field)
    return []
  }).finally(() => {
    if (optionJobs.get(key) === p) optionJobs.delete(key)
  })
  optionJobs.set(key, p)
  fields.set(field, p)
  return p
}
export function clearFilterOptionCache(dataset) {
  if (dataset) {
    optionCache.delete(dataset)
    const versions = state.datasetOptionVersions
    versions.set(dataset, (versions.get(dataset) || 0) + 1)
    return
  }
  optionCache.clear()
  state.datasetOptionVersions.clear()
  state.optionVersion++
}
