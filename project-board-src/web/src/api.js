// API 封装：统一响应 {ok,data}/{ok,error{code,message,details}}
// 写请求携带 X-FB-Request:1；admin/agent 组可带 X-FB-Token
import { reactive } from 'vue'

export const apiState = reactive({
  token: localStorage.getItem('fb-token') || '',
  online: true
})

// /admin?token=xxx 首次访问：保存令牌（后端同时写 HttpOnly Cookie）
;(() => {
  const q = new URLSearchParams(location.search)
  const t = q.get('token')
  if (t) {
    apiState.token = t
    try { localStorage.setItem('fb-token', t) } catch (e) {}
    q.delete('token')
    const url = location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash
    history.replaceState(null, '', url)
  }
})()

export class ApiError extends Error {
  constructor(code, message, details, status) {
    super(message)
    this.code = code
    this.details = details
    this.status = status
  }
}

export async function api(path, { method = 'GET', body, form, timeout = 30000 } = {}) {
  const headers = {}
  const isWrite = method !== 'GET'
  if (isWrite) headers['X-FB-Request'] = '1'
  if (apiState.token) headers['X-FB-Token'] = apiState.token
  let payload
  if (form) {
    payload = form
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  let res
  try {
    res = await fetch(path, { method, headers, body: payload, signal: ctrl.signal, credentials: 'same-origin' })
    apiState.online = true
  } catch (e) {
    apiState.online = false
    throw new ApiError('NETWORK', '无法连接看板服务，请确认程序正在运行')
  } finally {
    clearTimeout(timer)
  }
  let json
  try { json = await res.json() } catch (e) {
    if (res.status === 403) throw new ApiError('FORBIDDEN', '无权访问：管理端仅允许在运行看板的电脑上打开，或需要访问令牌')
    throw new ApiError('BAD_RESPONSE', `服务返回异常（HTTP ${res.status}）`, null, res.status)
  }
  if (!json.ok) {
    const err = json.error || {}
    throw new ApiError(err.code || 'ERROR', err.message || '操作失败', err.details, res.status)
  }
  return json.data
}

// GET /api/admin/settings 返回 {settings:{…}, dataDir, upgradeAvailable, appliedSpecVersion}；这里摊平成一层，便于表单绑定
export function flattenSettings(r) {
  if (!r || typeof r !== 'object') return {}
  const inner = r.settings && typeof r.settings === 'object' && !Array.isArray(r.settings) ? r.settings : r
  return {
    ...inner,
    dataDir: r.dataDir !== undefined ? r.dataDir : inner.dataDir,
    pendingUpgrade: r.upgradeAvailable ? true : inner.pendingUpgrade,
    appliedSpecVersion: r.appliedSpecVersion
  }
}

export const adminApi = {
  datasets: () => api('/api/admin/datasets'),
  createDataset: d => api('/api/admin/datasets', { method: 'POST', body: d }),
  updateDataset: (id, d) => api(`/api/admin/datasets/${id}`, { method: 'PATCH', body: d }),
  deleteDataset: id => api(`/api/admin/datasets/${id}?confirm=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  rows: (id, params) => api(`/api/admin/datasets/${id}/rows?${new URLSearchParams(params)}`),
  rowsBatch: (id, body) => api(`/api/admin/datasets/${id}/rows/batch`, { method: 'POST', body }),
  addColumn: (id, c) => api(`/api/admin/datasets/${id}/columns`, { method: 'POST', body: c }),
  updateColumn: (id, key, c, preview) => api(`/api/admin/datasets/${id}/columns/${encodeURIComponent(key)}${preview ? '?preview=1' : ''}`, { method: 'PATCH', body: c }),
  deleteColumn: (id, key) => api(`/api/admin/datasets/${id}/columns/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  previewQuery: q => api('/api/admin/query', { method: 'POST', body: q }),
  pages: () => api('/api/admin/pages'),
  createPage: p => api('/api/admin/pages', { method: 'POST', body: p }),
  updatePage: (id, p) => api(`/api/admin/pages/${id}`, { method: 'PATCH', body: p }),
  deletePage: id => api(`/api/admin/pages/${id}`, { method: 'DELETE' }),
  widgets: pageId => api(`/api/admin/widgets${pageId ? '?pageId=' + pageId : ''}`),
  createWidget: w => api('/api/admin/widgets', { method: 'POST', body: w }),
  updateWidget: (id, w) => api(`/api/admin/widgets/${id}`, { method: 'PATCH', body: w }),
  deleteWidget: id => api(`/api/admin/widgets/${id}`, { method: 'DELETE' }),
  widgetTypes: () => api('/api/admin/widget-types'),
  settings: async () => flattenSettings(await api('/api/admin/settings')),
  saveSettings: s => api('/api/admin/settings', { method: 'PATCH', body: s }),
  audit: params => api('/api/admin/audit?' + new URLSearchParams(params || {})),
  snapshots: () => api('/api/admin/snapshots'),
  restoreSnapshot: id => api(`/api/admin/snapshots/${id}/restore`, { method: 'POST', body: {} }),
  importExcel: (datasetId, file, mode) => {
    const fd = new FormData()
    fd.append('file', file)
    if (mode) fd.append('mode', mode)
    return api(`/api/admin/excel/${datasetId}/import`, { method: 'POST', form: fd, timeout: 120000 })
  },
  commitImport: (importId, mode) => api(`/api/admin/excel/imports/${importId}/commit`, { method: 'POST', body: { mode } }),
  reportUrl: importId => `/api/admin/excel/imports/${importId}/report`,
  templateUrl: id => `/api/admin/excel/${id}/template`,
  exportUrl: id => `/api/admin/excel/${id}/export`,
  exportProject: () => api('/api/admin/export-project'),
  applyUpgrade: () => api('/api/admin/apply-spec-upgrade', { method: 'POST', body: {} }),
  agentDatasets: () => api('/api/agent/datasets'),
  // ---- 桌面信息（v2）----
  desktop: () => api('/api/admin/desktop'),
  openBrowser: () => api('/api/admin/desktop/open-browser', { method: 'POST', body: {} }),
  // ---- Excel 快速编辑（v2，服务端单例会话）----
  quickEditStatus: () => api('/api/admin/excel/quick-edit'),
  quickEditStart: datasets => api('/api/admin/excel/quick-edit', { method: 'POST', body: { datasets: datasets || [] }, timeout: 120000 }),
  quickEditReopen: () => api('/api/admin/excel/quick-edit/reopen', { method: 'POST', body: {} }),
  quickEditCheck: () => api('/api/admin/excel/quick-edit/check', { method: 'POST', body: {}, timeout: 120000 }),
  quickEditCommit: () => api('/api/admin/excel/quick-edit/commit', { method: 'POST', body: {}, timeout: 120000 }),
  quickEditCancel: () => api('/api/admin/excel/quick-edit/cancel', { method: 'POST', body: {} }),
  quickEditReportUrl: () => '/api/admin/excel/quick-edit/report'
}
