// 全局状态：看板信息、页面、控件数据、主题、刷新、toast
import { reactive, readonly } from 'vue'
import { api, ApiError, apiState } from './api.js'

export const state = reactive({
  board: null,          // /api/board 返回 {boardId,title,theme,tokens,settings,pages:[{id,title}]}
  page: null,           // 当前页面完整定义 {id,title,filters,widgets,play,layout}
  widgetData: {},       // widgetId -> {loading,error,data,updatedAt}
  filters: {},          // 页面筛选值 key -> value
  theme: 'steel',
  online: true,
  updatedAt: null,
  customComponents: {}  // name -> registered component or 'error'
})

// ---------- toast ----------
export const toasts = reactive([])
let toastSeq = 0
export function toast(message, type = 'info', ms = 4000) {
  const id = ++toastSeq
  toasts.push({ id, message, type })
  setTimeout(() => {
    const i = toasts.findIndex(t => t.id === id)
    if (i >= 0) toasts.splice(i, 1)
  }, ms)
}
export function toastError(e) {
  let msg = e && e.message ? e.message : String(e)
  if (e instanceof ApiError && e.details && e.details.length) {
    const d = e.details.slice(0, 5).map(x => typeof x === 'string' ? x : (x.reason || x.message || JSON.stringify(x))).join('；')
    msg += '：' + d
  }
  toast(msg, 'error', 6000)
}

// ---------- 主题 ----------
export function applyTheme(t, tokens) {
  state.theme = t === 'graphite' ? 'graphite' : 'steel'
  document.documentElement.setAttribute('data-theme', state.theme)
  // tokens 覆盖
  const root = document.documentElement
  if (root._fbTokens) for (const k of root._fbTokens) root.style.removeProperty(k)
  root._fbTokens = []
  if (tokens && typeof tokens === 'object') {
    for (const [k, v] of Object.entries(tokens)) {
      const prop = k.startsWith('--') ? k : '--fb-' + k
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
export async function loadBoard() {
  const data = await api('/api/board')
  state.board = data
  let saved = null
  try { saved = localStorage.getItem('fb-theme') } catch (e) {}
  applyTheme(saved || data.theme || 'steel', data.tokens)
  return data
}

export async function loadPage(pageId) {
  const data = await api(`/api/board/pages/${encodeURIComponent(pageId)}`)
  state.page = data
  return data
}

export async function loadWidgetData(widget, filters) {
  const id = widget.id
  const slot = state.widgetData[id] || (state.widgetData[id] = { loading: false, error: null, data: null, updatedAt: null })
  slot.loading = true
  try {
    const res = await api('/api/board/query', { method: 'POST', body: { widgetId: id, filters: filters || {} } })
    slot.data = res
    slot.error = null
    slot.updatedAt = new Date()
    state.online = true
  } catch (e) {
    if (e.code === 'NETWORK') {
      state.online = false // 断线保留旧数据
    } else {
      slot.error = e
    }
  } finally {
    slot.loading = false
    state.updatedAt = new Date()
  }
}

export function refreshPageWidgets() {
  if (!state.page || !state.page.widgets) return
  for (const w of state.page.widgets) {
    loadWidgetData(w, state.filters)
    // 面板内嵌子控件同样带查询
    const children = (w.props && w.props.widgets) || []
    for (const c of children) if (c.id && (c.query || c.queries)) loadWidgetData(c, state.filters)
  }
}

let refreshTimer = null
export function startAutoRefresh() {
  stopAutoRefresh()
  const sec = (state.board && state.board.settings && state.board.settings.refreshSeconds) || 60
  if (sec > 0) refreshTimer = setInterval(() => refreshPageWidgets(), sec * 1000)
}
export function stopAutoRefresh() {
  if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null }
}
