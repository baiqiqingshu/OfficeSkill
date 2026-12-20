import { markRaw } from 'vue'
import { Icon } from './icons.js'
import { MultiCell } from './multiCell.js'
import { ColumnMenu } from './columnMenu.js'
import { resultOf, rowsOf, colKey, colTitle } from './options.js'
import { fmtValue, statusOf, STATUS_COLORS } from './util.js'
import { state, toast } from './store.js'
import './multiTable.css'
import './multiTableChoices.css'

const ops = { contains: '包含', notContains: '不包含', eq: '等于', ne: '不等于', gt: '大于', gte: '不小于', lt: '小于', lte: '不大于', empty: '为空', notEmpty: '不为空' }
const list = a => Array.isArray(a) ? a : []
const text = v => String(v ?? '').trim()
const field = c => typeof c === 'string' ? c : c?.field || c?.key
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const needsValue = op => op !== 'empty' && op !== 'notEmpty'
const sessions = new Map() // 同页的放大窗口与原表共享当前视图
const rowHeight = 34
const minWidth = 84, maxWidth = 16384
const clampWidth = width => Math.max(minWidth, Math.min(maxWidth, Math.round(width)))
const overscan = 10
const pageSizes = [10, 20, 50, 100, 200, 0]

const choicePalette = ['info', 'orange', 'cyan', 'violet', 'run', 'warn', 'rose']
const choiceVariants = { alarm: 'rose', info: 'cyan', warn: 'orange', run: 'mint', stop: 'violet' }
const tableStatuses = new Map([['受阻', 'alarm'], ['暂不推进', 'alarm'], ['已处理', 'run'], ['已上线', 'run']])

function choiceColors(column, pillStatus) {
  const options = list(column.rules?.enum)
  if (!options.length && column.type !== 'enum' && !column.pill && !column.statusMap) return null

  function semantic(value) {
    const mapped = column.statusMap?.[value]
    if (Object.hasOwn(STATUS_COLORS, mapped)) return mapped
    return tableStatuses.get(value) ?? pillStatus(value, undefined, null)
  }

  // 仅按字段声明顺序分配颜色，不依赖当前视图的行顺序或页码。
  const colors = new Map()
  let previous
  options.forEach((option, i) => {
    const value = String(option)
    const status = semantic(value)
    let tone = status || choicePalette[i % choicePalette.length]
    if (tone === previous && !column.statusMap?.[value] && !tableStatuses.has(value)) {
      tone = choiceVariants[status] || choicePalette[(i + 1) % choicePalette.length]
    }
    colors.set(value, tone)
    previous = tone
  })
  return value => {
    const key = String(value)
    const tone = colors.get(key) || semantic(key)
    if (tone) return tone
    let hash = 0
    for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)) >>> 0
    return choicePalette[hash % choicePalette.length]
  }
}
const validSize = v => text(v) && pageSizes.includes(Number(v)) ? Number(v) : undefined
const noChildren = []

function compare(a, b) {
  if (Number.isFinite(+a) && Number.isFinite(+b)) return +a - +b
  return collator.compare(a, b)
}

function matches(row, { field, op, value }) {
  const a = text(row[field]).toLowerCase(), b = text(value).toLowerCase()
  switch (op) {
    case 'empty': return !a
    case 'notEmpty': return !!a
    case 'eq': return a === b
    case 'ne': return a !== b
    case 'contains': return a.includes(b)
    case 'notContains': return !a.includes(b)
  }
  if (!a) return false
  const d = compare(a, b)
  return { gt: d > 0, gte: d >= 0, lt: d < 0, lte: d <= 0 }[op]
}

// 先建父链，再断环；不依赖输入顺序，也不递归遍历深树。
function forest(rows, tree, filters, sort, manual) {
  const nodes = rows.map((row, index) => ({
    row, index, children: tree ? [] : noChildren, match: !filters.length || filters.every(f => matches(row, f)),
    id: tree ? text(row[tree.idField]) : '', rid: text(row._rid), parent: null
  }))
  if (tree) {
    const ids = new Map()
    for (const n of nodes) if (n.id) ids.set(n.id, ids.has(n.id) ? null : n)
    for (const n of nodes) {
      const pid = text(n.row[tree.parentField])
      if (!n.id) n.issue = '缺少编号'
      else if (!ids.get(n.id)) n.issue = '编号重复'
      else if (pid === n.id) n.issue = '父级指向自身'
      else if (pid && !ids.get(pid)) n.issue = ids.has(pid) ? '父级编号重复' : '当前数据未找到父级'
      else n.parent = ids.get(pid) || null
    }
    for (const start of nodes) {
      let n = start
      while (n && !n.visited) { n.visited = start; n = n.parent }
      if (n && n.visited === start) {
        n.issue = '父级循环，已断开'
        n.parent = null
      }
    }
  }
  // 命中子项时保留其祖先；仅在兄弟节点之间应用排序。
  // 手动排序保存完整顺序，清除筛选或展开分支时不丢失隐藏记录的位置。
  const ranks = new Map(manual.map((rid, i) => [rid, i]))
  if (sort.length || ranks.size) nodes.sort((a, b) => {
    for (const { field, dir } of sort) {
      const x = text(a.row[field]), y = text(b.row[field])
      if (Boolean(x) !== Boolean(y)) return x ? -1 : 1
      const d = compare(x, y)
      if (d) return dir === 'desc' ? -d : d
    }
    return (ranks.get(a.rid) ?? Infinity) - (ranks.get(b.rid) ?? Infinity) || a.index - b.index
  })
  if (!tree) {
    const roots = filters.length ? nodes.filter(n => n.match) : nodes
    return { nodes, roots, branches: [], count: roots.length, issues: 0 }
  }
  for (const node of nodes) {
    if (!node.match) continue
    for (let n = node; n && !n.keep; n = n.parent) n.keep = true
  }
  const kept = nodes.filter(n => n.keep)
  const roots = [], branches = []
  for (const n of kept) {
    if (!n.parent) roots.push(n)
    else {
      if (!n.parent.children.length) branches.push(n.parent.id)
      n.parent.children.push(n)
    }
  }
  return { nodes, roots, branches, count: kept.filter(n => n.match).length, issues: kept.filter(n => n.issue).length }
}

function fullView(views, initial) {
  const existing = views.find(v => !v.filters.length && !v.collapsed.length)
  if (existing) return existing
  let id = 'all', name = '全部记录'
  for (let i = 2; views.some(v => v.id === id || v.name === name); i++) {
    id = 'all-' + i
    name = '全部记录 ' + i
  }
  const view = { id, name, columns: [...initial], widths: {}, filters: [], sort: [], manual: [], collapsed: [], filteredCollapsed: [] }
  views.unshift(view)
  return view
}

function normalize(raw, columns, initial) {
  const valid = k => columns.has(k)
  const views = [], ids = new Set()
  for (const v of list(raw?.views)) {
    if (!v || typeof v !== 'object') continue
    const id = text(v.id) || 'view-' + (views.length + 1)
    if (ids.has(id)) continue
    ids.add(id)
    const visible = [...new Set(list(v.columns).map(field).filter(valid))]
    views.push({
      id, name: text(v.name) || '视图 ' + (views.length + 1),
      pageSize: validSize(v.pageSize),
      columns: visible.length ? visible : [...initial],
      widths: Object.fromEntries(Object.entries(v.widths || {})
        .filter(([k, w]) => valid(k) && Number.isFinite(w) && w > 0)
        .map(([k, w]) => [k, clampWidth(w)])),
      filters: list(v.filters).filter(f => valid(f?.field) && Object.hasOwn(ops, f.op))
        .map(f => ({ field: f.field, op: f.op, value: text(f.value) })),
      sort: list(v.sort).filter(s => valid(s?.field || s?.by))
        .map(s => ({ field: s.field || s.by, dir: s.dir === 'desc' ? 'desc' : 'asc' })),
      manual: markRaw(list(v.manual).map(text)),
      collapsed: list(v.collapsed).map(text), filteredCollapsed: list(v.filteredCollapsed).map(text)
    })
  }
  const preferred = views.find(v => v.id === text(raw?.defaultView) && !v.filters.length && !v.collapsed.length)
  const active = ids.has(text(raw?.active)) ? text(raw.active) : preferred?.id || fullView(views, initial).id
  return { views, active }
}

export function MultiTable(pillStatus) {
  return {
    name: 'MultiTable', components: { Icon, MultiCell, ColumnMenu },
    props: { widget: Object, data: Object, theme: String },
    data: () => ({
      session: null, pane: '', draft: '', selected: '', ops, edit: null, queued: null,
      page: 1, pageSizes, menu: null, bodyWidth: 0, resize: null, minWidth, maxWidth,
      rowHeight, offset: 0, capacity: 30, observer: null, body: null, drag: null, target: ''
    }),
    computed: {
      p() { return this.widget.props || {} },
      tables() {
        const keys = Object.keys(this.widget.queries || {})
        return keys.length ? keys : ['main']
      },
      tabKey() { return 'fb:multiTable:tab:' + JSON.stringify([state.board?.boardId, state.page?.id, this.widget.id]) },
      table() { return this.tables.includes(this.selected) ? this.selected : this.tables.includes('main') ? 'main' : this.tables[0] },
      primary() { return this.table === 'main' || this.tables.length === 1 },
      query() { return this.widget.queries?.[this.table] || this.widget.query || {} },
      dataset() { return this.query.dataset || '' },
      editable() {
        const q = this.query
        return !!(state.board?.canEdit && this.dataset && q.rows && !q.dimensions?.length && !q.measures?.length && !q.post?.length)
      },
      res() { return this.tables.length === 1 ? resultOf(this.data, this.table) : this.data?.[this.table] },
      rows() { return rowsOf(this.res) },
      definitions() { return this.primary ? list(this.p.columns) : [] },
      columns() {
        const defs = new Map(this.definitions.map(c => [field(c), typeof c === 'object' ? c : {}]))
        const result = new Map()
        for (const c of list(this.res?.columns)) {
          const k = colKey(c), def = defs.get(k)
          if (!k || (k === '_rid' && !def)) continue
          result.set(k, { ...def, field: k, type: c.type, rules: c.rules, title: def?.title || colTitle(c), numeric: typeof this.rows[0]?.[k] === 'number' })
        }
        return result
      },
      initial() {
        const keys = this.definitions.filter(c => !c?.hidden).map(field).filter(k => this.columns.has(k))
        return keys.length ? [...new Set(keys)] : [...this.columns.keys()]
      },
      treeConfig() { return this.p.trees?.[this.table] ?? (this.primary ? this.p.tree : null) },
      tree() {
        const t = this.treeConfig
        const keys = new Set(list(this.res?.columns).map(colKey))
        return t && t.idField !== t.parentField && keys.has(t.idField) && keys.has(t.parentField) ? t : null
      },
      scope() {
        if (!this.columns.size) return ''
        const parts = [state.board?.boardId, state.page?.id, this.widget.id, this.dataset]
        if (this.table !== 'main') parts.push(this.table)
        return 'fb:multiTable:1:' + JSON.stringify(parts)
      },
      signature() {
        const { tableNames, trees, ...props } = this.p
        return JSON.stringify(this.primary ? { ...props, tree: this.treeConfig || undefined } : { tree: this.treeConfig })
      },
      schema() { return JSON.stringify([this.scope, [...this.columns.keys()], this.signature]) },
      model() { return this.session?.model },
      view() { return this.model?.views.find(v => v.id === this.model.active) },
      visible() {
        return this.view.columns.map(k => this.columns.get(k)).filter(Boolean).map(c => ({
          ...c, choiceColor: choiceColors(c, pillStatus), editable: this.editable && c.field !== '_rid',
          width: Math.max(minWidth, Number(c.width) || (this.label === c.field ? 260 : c.numeric ? 116 : 164))
        }))
      },
      defaultWidths() {
        // 按原始比例累计取整，再单独覆盖手调列，不将宽度差分摊给其他列。
        const total = this.visible.reduce((sum, c) => sum + c.width, 0)
        const scale = Math.max(1, (this.bodyWidth - 52) / total)
        let edge = 0
        return this.visible.map(c => {
          const left = Math.round(edge)
          edge += c.width * scale
          return Math.round(edge) - left
        })
      },
      columnWidths() {
        return this.visible.map(({ field }, i) => {
          if (this.resize?.field === field) return this.resize.width
          const saved = this.view.widths[field]
          return Number.isFinite(saved) ? saved : this.defaultWidths[i]
        })
      },
      tableWidth() { return this.columnWidths.reduce((sum, width) => sum + width, 52) },
      label() { return this.tree && (this.view.columns.includes(this.tree.labelField) ? this.tree.labelField : this.view.columns[0]) },
      filters() { return (this.view?.filters || []).filter(f => !needsValue(f.op) || text(f.value)) },
      forest() { return forest(this.rows, this.tree, this.filters, this.view.sort, this.view.manual) },
      foldKey() { return this.filters.length ? 'filteredCollapsed' : 'collapsed' },
      folded() { return new Set(this.view[this.foldKey]) },
      lines() {
        if (!this.tree) return this.forest.roots
        const out = [], stack = this.forest.roots.map(n => [n, 0]).reverse()
        while (stack.length) {
          const [n, depth] = stack.pop()
          n.depth = depth
          out.push(n)
          if (!this.folded.has(n.id)) {
            for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i], depth + 1])
          }
        }
        return out
      },
      pageSize() { return this.view?.pageSize ?? validSize(this.p.pageSize) ?? 50 },
      pageCount() { return this.view && this.pageSize ? Math.max(1, Math.ceil(this.lines.length / this.pageSize)) : 1 },
      pageStart() { return (this.page - 1) * this.pageSize },
      pageEnd() { return this.pageSize ? Math.min(this.lines.length, this.pageStart + this.pageSize) : this.lines.length },
      start() { return Math.min(Math.max(0, this.lines.length - this.capacity), Math.max(0, this.offset - overscan)) },
      editIndex() {
        if (!this.edit || !this.view || !this.editable) return -1
        const { rid, field, type, index } = this.edit
        if (!this.visible.some(c => c.field === field && c.type === type)) return -1
        const i = this.lines[index]?.row._rid === rid ? index : this.lines.findIndex(n => n.row._rid === rid)
        return i >= this.pageStart && i < this.pageEnd ? i : -1
      },
      windowRows() {
        // 行号、编辑与拖排均使用展开后的全局索引；全部模式沿用虚拟窗口。
        if (this.pageSize) return this.lines.slice(this.pageStart, this.pageEnd).map((n, i) => ({ n, i: this.pageStart + i }))
        // 只额外保留正在编辑的一行；滚出窗口时不销毁输入法、草稿或进行中的请求。
        const rows = []
        let next = 0
        const gap = end => {
          if (end > next) rows.push({ gap: end - next, i: next })
          next = end
        }
        const add = i => {
          gap(i)
          rows.push({ n: this.lines[i], i })
          next++
        }
        const end = Math.min(this.lines.length, this.start + this.capacity + 2 * overscan)
        if (this.editIndex >= 0 && this.editIndex < this.start) add(this.editIndex)
        for (let i = this.start; i < end; i++) add(i)
        if (this.editIndex >= end) add(this.editIndex)
        gap(this.lines.length)
        return rows
      },
      nameTaken() { return this.model.views.some(v => v.name === this.draft.trim() && (this.pane !== '重命名' || v !== this.view)) },
      filteredFields() { return new Set(this.filters.map(f => f.field)) },
      sortMap() { return new Map(this.view.sort.map((s, i) => [s.field, { dir: s.dir, rank: i + 1 }])) }
    },
    watch: {
      tabKey: { immediate: true, handler(key) {
        try { this.selected = localStorage.getItem(key) || '' } catch { this.selected = '' }
      } },
      schema: { immediate: true, handler() {
        this.menu = null
        this.edit = this.queued = null
        this.release()
        this.endDrag()
        this.goPage(1)
        if (!this.scope) return
        const key = this.scope, signature = this.signature
        let session = sessions.get(this.schema)
        if (!session) {
          let saved, failed = false
          try { saved = JSON.parse(localStorage.getItem(key)) } catch { failed = true }
          const raw = saved?.signature === signature ? saved : this.primary ? { views: this.p.views, defaultView: this.p.defaultView } : {}
          session = { key, signature, schema: this.schema, model: normalize(raw, this.columns, this.initial), failed, refs: 0 }
          sessions.set(this.schema, session)
        }
        session.refs++
        this.session = session
        this.pane = ''
      } },
      model: { deep: true, handler(model, old) {
        if (!model || model !== old) return
        try {
          localStorage.setItem(this.session.key, JSON.stringify({ ...model, signature: this.session.signature }))
          this.session.failed = false
        } catch { this.session.failed = true }
      } },
      'model.active'() { this.menu = this.edit = this.queued = null; this.pane = ''; this.goPage(1) },
      'view.columns': { deep: true, handler() { this.cancelResize() } },
      pageSize() { this.goPage(1) },
      pageCount(count) { if (this.page > count) this.goPage(count) },
      editIndex(i) {
        if (i !== -1 || !this.edit) return
        if (!this.edit.saving) toast('记录或列已不可编辑，编辑已结束。', 'warn')
        this.edit = this.queued = null
      },
      filters: { deep: true, handler() { if (this.view) this.goPage(1) } }
    },
    beforeUnmount() { this.observer?.disconnect(); this.release() },
    methods: {
      textValue: text,
      activate(event) {
        if (this.drag || !this.editable || event.target.closest('button,.mc-editor')) return
        const cell = event.target.closest('td.mc-editable')
        if (!cell) return
        if (event.type === 'keydown') {
          if (event.repeat || event.isComposing || !['Enter', 'F2', ' '].includes(event.key)) return
        } else if (event.type === 'click' && event.detail !== 0 &&
          !['touch', 'pen'].includes(event.pointerType) && !event.sourceCapabilities?.firesTouchEvents &&
          (event.pointerType || !window.matchMedia?.('(pointer: coarse)').matches)) return
        event.preventDefault()
        event.stopPropagation()
        const index = Number(cell.parentElement.getAttribute('aria-rowindex')) - 2
        const n = this.lines[index]
        const c = this.visible[cell.cellIndex - 1]
        if (!n?.rid || !c?.editable) return
        const next = { rid: n.row._rid, index, field: c.field, type: c.type, cell, saving: false }
        if (!this.edit) this.edit = next
        else if (this.edit.saving) this.queued = next
        else this.edit.cell.querySelector('.mc-input')?.focus()
      },
      finishEdit(restore) {
        const cell = this.edit.cell
        this.edit = this.queued?.cell.isConnected ? this.queued : null
        this.queued = null
        if (restore && !this.edit) this.$nextTick(() => cell.focus({ preventScroll: true }))
      },
      failedEdit() {
        this.edit.saving = false
        this.queued = null
      },
      selectTable(key) {
        this.selected = key
        try { localStorage.setItem(this.tabKey, key) } catch { if (this.session) this.session.failed = true }
      },
      release() {
        this.cancelResize()
        if (this.session && !--this.session.refs) sessions.delete(this.session.schema)
        this.session = null
      },
      observeBody(el) {
        if (this.body === el) return
        this.observer?.disconnect()
        this.body = el
        if (!el) return
        this.observer = new ResizeObserver(() => {
          this.bodyWidth = el.clientWidth
          this.capacity = Math.ceil(el.clientHeight / rowHeight)
        })
        this.observer.observe(el)
      },
      top() { this.offset = 0; if (this.body) this.body.scrollTop = 0 },
      goPage(page) {
        this.page = page === 1 ? 1 : Math.max(1, Math.min(this.pageCount, page))
        this.top()
      },
      jump(input) {
        if (Number.isInteger(input.valueAsNumber)) this.goPage(input.valueAsNumber)
        input.value = this.page
      },
      restore() {
        this.model.active = fullView(this.model.views, this.initial).id
        this.pane = ''
        this.goPage(1)
      },
      beginResize(e, field, i) {
        if (this.drag || this.resize || e.button !== 0 || !e.isPrimary) return
        this.menu = null
        const handle = e.currentTarget, width = this.columnWidths[i]
        handle.setPointerCapture(e.pointerId)
        handle.focus({ preventScroll: true })
        this.resize = { handle, field, pointerId: e.pointerId, x: e.clientX, start: width, width }
      },
      previewResize(e) {
        const r = this.resize
        if (r && r.pointerId === e.pointerId) r.width = clampWidth(r.start + e.clientX - r.x)
      },
      finishResize(e) {
        const r = this.resize
        if (!r || r.pointerId !== e.pointerId) return
        this.previewResize(e)
        if (r.width !== r.start) this.view.widths = { ...this.view.widths, [r.field]: r.width }
        this.cancelResize()
      },
      cancelResize(e) {
        const r = this.resize
        if (!r || (e && r.pointerId !== e.pointerId)) return
        this.resize = null
        if (r.handle.hasPointerCapture(r.pointerId)) r.handle.releasePointerCapture(r.pointerId)
      },
      stepWidth(field, i, delta) {
        if (this.drag || this.resize) return
        const width = clampWidth(this.columnWidths[i] + delta)
        if (width !== this.columnWidths[i]) this.view.widths = { ...this.view.widths, [field]: width }
      },
      resetWidth(field) {
        if (!this.drag && !this.resize) delete this.view.widths[field]
      },
      beginDrag(e, kind, key) {
        if (this.resize) return e.preventDefault()
        this.menu = null
        this.drag = { kind, key, source: kind === 'row' ? this.lines[key].rid : this.visible[key].field }
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', kind)
      },
      endDrag() { this.drag = null; this.target = '' },
      hover(e, kind, key) {
        if (this.drag?.kind !== kind) return
        const source = this.drag.key
        if (source === key || (kind === 'row' && this.lines[source]?.parent !== this.lines[key]?.parent)) {
          this.target = ''
          return
        }
        e.preventDefault()
        this.target = kind + key
      },
      drop(kind, key) {
        if (!this.drag || this.target !== kind + key) return
        const { key: from, source } = this.drag
        this.endDrag()
        if (source !== (kind === 'row' ? this.lines[from]?.rid : this.visible[from]?.field)) return
        if (kind === 'col') return this.move(from, key - from)
        const a = this.lines[from], b = this.lines[key]
        if (!a || !b || a.parent !== b.parent) return
        const nodes = this.forest.nodes.slice()
        const dest = nodes.indexOf(b)
        nodes.splice(dest, 0, nodes.splice(nodes.indexOf(a), 1)[0])
        this.view.manual = markRaw(nodes.map(n => n.rid))
        this.view.sort = []
      },
      open(name) {
        this.menu = null
        this.pane = this.pane === name ? '' : name
        this.draft = name === '重命名' ? this.view.name : ''
        this.$nextTick(() => this.$refs.name?.focus())
      },
      saveName() {
        const name = this.draft.trim()
        if (!name || this.nameTaken) return
        if (this.pane === '重命名') this.view.name = name
        else {
          const id = 'local-' + Date.now()
          this.model.views.push({ ...JSON.parse(JSON.stringify(this.view)), name, id })
          this.model.active = id
        }
        this.pane = ''
      },
      remove() {
        this.model.views = this.model.views.filter(v => v !== this.view)
        this.model.active = this.model.views[0].id
        this.pane = ''
      },
      move(i, delta) {
        const a = this.view.columns
        a.splice(i + delta, 0, a.splice(i, 1)[0])
      },
      openMenu(anchor, column) {
        if (this.drag || this.resize) return
        this.pane = ''
        this.menu = this.menu?.anchor === anchor ? null : { anchor, column }
      },
      applySort(dir) {
        const { field } = this.menu.column
        const { sort } = this.view
        const index = sort.findIndex(s => s.field === field)
        if (dir === 'reset') {
          this.view.sort = []
          this.view.manual = []
        } else if (!dir) {
          this.view.sort = sort.filter(s => s.field !== field)
        } else if (index < 0) sort.push({ field, dir })
        else sort[index].dir = dir
        this.finishMenu()
      },
      applyFilters(rules) {
        this.view.filters = rules
          ? this.view.filters.filter(f => f.field !== this.menu.column.field).concat(rules)
          : []
        this.finishMenu()
      },
      finishMenu() {
        this.menu = null
        this.view.filteredCollapsed = []
        this.goPage(1)
      },
      toggle(id) {
        if (this.folded.has(id)) this.view[this.foldKey] = this.view[this.foldKey].filter(k => k !== id)
        else this.view[this.foldKey].push(id)
      },
      display(c, v) {
        if (v == null || v === '') return '—'
        return c.format === 'string' ? String(v) : fmtValue(v, c.format, { decimals: c.decimals })
      },
      color(c, v) { return STATUS_COLORS[statusOf(v, c.thresholds)] }
    },
    template: `
    <section class="fb-inline-edit mt-board fb-scroll" @keydown.esc="menu=null; pane=''; endDrag(); cancelResize()" @dragend="endDrag">
      <nav class="mt-tabs fb-scroll" v-if="tables.length>1 || p.tableNames?.[table]" aria-label="数据表">
        <button v-for="key in tables" :key="key" :aria-pressed="key===table" @click="selectTable(key)"
          :title="p.tableNames?.[key] || key"><Icon name="w-table" :size="15"/><span>{{ p.tableNames?.[key] || key }}</span></button>
      </nav>
      <template v-if="view">
      <div class="mt-bar">
       <div class="mt-tools fb-scroll">
        <select class="fb-select small" aria-label="切换视图" v-model="model.active">
          <option v-for="v in model.views" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
        <button class="fb-iconbtn small" title="新建视图" aria-label="新建视图" @click="open('新建视图')"><Icon name="plus" :size="15"/></button>
        <button class="fb-btn small" @click="open('重命名')">管理视图</button>
        <span class="mt-sep"></span>
        <button class="fb-btn small" :aria-pressed="pane==='列设置'" @click="open('列设置')">
          <Icon name="columns" :size="14"/>列设置 <b>{{ view.columns.length }}</b>
        </button>
        <template v-if="tree && forest.branches.length">
          <button class="fb-btn small" @click="view[foldKey]=[]" :disabled="!folded.size">全部展开</button>
          <button class="fb-btn small" @click="view[foldKey]=[...forest.branches]">全部折叠</button>
        </template>
       </div>
       <div class="mt-summary">
        <span class="mt-count"><template v-if="filters.length">匹配 {{ forest.count }} / </template>{{ rows.length }} 条</span>
        <button class="fb-btn small mt-restore" :disabled="!view.filters.length && !folded.size" @click="restore"
          title="显示所有记录并展开树，保留当前视图设置"><Icon name="refresh" :size="13"/>恢复全量</button>
       </div>
      </div>
      <div v-if="pane" class="mt-pane fb-scroll">
        <template v-if="pane==='列设置'">
          <div class="mt-line" v-for="(k,i) in [...view.columns,...[...columns.keys()].filter(k=>!view.columns.includes(k))]" :key="k">
            <label><input type="checkbox" v-model="view.columns" :value="k" :disabled="view.columns.length===1 && i===0"> {{ columns.get(k).title }}</label>
            <template v-if="i<view.columns.length">
              <button class="fb-iconbtn small" :disabled="!i" @click="move(i,-1)" aria-label="上移列"><Icon name="arrow-up" :size="14"/></button>
              <button class="fb-iconbtn small" :disabled="i===view.columns.length-1" @click="move(i,1)" aria-label="下移列"><Icon name="arrow-down" :size="14"/></button>
            </template>
          </div>
        </template>
        <div class="mt-line" v-else-if="pane==='删除'">删除「{{ view.name }}」视图？
          <button class="fb-btn small" @click="remove">确认删除</button><button class="fb-btn small" @click="pane=''">取消</button>
        </div>
        <form v-else class="mt-line" @submit.prevent="saveName">
          <span>{{ pane==='重命名'?'视图名称':'复制当前视图为' }}</span>
          <input ref="name" class="fb-input small" aria-label="视图名称" v-model="draft" maxlength="40" placeholder="输入名称">
          <button class="fb-btn small primary" :disabled="!draft.trim()||nameTaken">{{ pane==='重命名'?'保存':'新建' }}</button>
          <span v-if="nameTaken">名称已使用</span>
          <button type="button" v-if="pane==='重命名'" class="fb-btn small" :disabled="model.views.length===1" @click="pane='删除'">删除视图</button>
        </form>
      </div>
      <div class="mt-note" role="status" v-if="session.failed || forest.issues || (treeConfig && !tree) || res.meta?.total>rows.length">
        <span v-if="session.failed">浏览器存储不可用，视图仅在本次查看时有效。</span>
        <span v-if="treeConfig && !tree">请检查编号列和父级列，当前按平铺显示。</span>
        <span v-if="forest.issues">{{ forest.issues }} 条层级异常，已置于顶层。</span>
        <span v-if="res.meta?.total>rows.length">共 {{ res.meta.total }} 条，仅对本次读取的 {{ rows.length }} 条应用视图。</span>
      </div>
      <div class="fb-table-wrap" :ref="observeBody" :key="scope" @scroll.passive="offset=Math.floor($event.target.scrollTop/rowHeight/5)*5">
        <table class="fb-table compact" :class="{'mt-resizing':resize}" :aria-rowcount="lines.length+1" :style="{width:tableWidth+'px','--mt-row':rowHeight+'px'}">
          <colgroup><col style="width:52px"><col v-for="(c,i) in visible" :key="c.field" :style="{width:columnWidths[i]+'px'}"></colgroup>
          <thead><tr><th class="mt-index" title="拖动行号调整当前视图顺序">序号</th>
          <th v-for="(c,i) in visible" :key="c.field"
            @dragstart="beginDrag($event,'col',i)" @dragover="hover($event,'col',i)" @drop.prevent="drop('col',i)"
            :class="{num:c.numeric&&label!==c.field,'mt-col-before':target==='col'+i&&drag.key>i,'mt-col-after':target==='col'+i&&drag.key<i}">
            <button class="mt-head" draggable="true" :title="c.title+' · 点击排序或筛选，拖动调列'"
              :aria-expanded="menu?.column.field===c.field" @click.stop="openMenu($event.currentTarget,c)">
              <span>{{ c.title }}</span>
              <Icon v-if="filteredFields.has(c.field)" class="mt-filter" name="filter" :size="13"/>
              <template v-if="sortMap.has(c.field)">
                <Icon :name="sortMap.get(c.field).dir==='asc'?'arrow-up':'arrow-down'" :size="13"/>
                <small v-if="view.sort.length>1">{{ sortMap.get(c.field).rank }}</small>
              </template>
              <Icon name="chevron-down" :size="12"/>
            </button>
            <span class="mt-resizer" :class="{'is-resizing':resize?.field===c.field}"
              role="separator" aria-orientation="vertical" tabindex="0" :aria-label="c.title+'列宽'"
              :aria-valuemin="minWidth" :aria-valuemax="maxWidth" :aria-valuenow="columnWidths[i]"
              title="拖动或按左右方向键调整列宽，双击恢复默认列宽"
              @pointerdown.stop.prevent="beginResize($event,c.field,i)" @pointermove="previewResize"
              @pointerup="finishResize" @pointercancel="cancelResize" @lostpointercapture="cancelResize"
              @click.stop @dblclick.stop.prevent="resetWidth(c.field)"
              @keydown.left.stop.prevent="stepWidth(c.field,i,-8)" @keydown.right.stop.prevent="stepWidth(c.field,i,8)"></span>
          </th></tr></thead>
          <tbody @dblclick="activate" @click="activate" @keydown="activate">
          <template v-for="{n,i,gap} in windowRows" :key="gap?'gap:'+i:n.rid?'row:'+n.rid:n.index">
          <tr v-if="gap" aria-hidden="true"><td class="mt-spacer" :colspan="visible.length+1" :style="{height:gap*rowHeight+'px'}"></td></tr>
          <tr v-else :aria-rowindex="i+2"
            @dragover="hover($event,'row',i)" @drop.prevent="drop('row',i)"
            :class="{'mt-context':!n.match,'mt-before':target==='row'+i&&drag.key>i,'mt-after':target==='row'+i&&drag.key<i}">
            <td class="mt-index" :draggable="!!n.rid" @dragstart="beginDrag($event,'row',i)"
              :title="tree?'拖动行号调整同级顺序':'拖动行号调整当前视图顺序'"><span>{{ i+1 }}</span><Icon name="grip" :size="17"/></td>
            <td v-for="c in visible" :key="c.field" :class="{num:c.numeric&&label!==c.field,'mc-editable':c.editable&&n.rid,'mc-active':i===editIndex&&edit.field===c.field}"
              :tabindex="c.editable&&n.rid ? (i===editIndex&&edit.field===c.field ? -1 : 0) : null"
              :title="textValue(n.row[c.field])+(c.editable&&n.rid?'  双击、轻触或按 Enter 编辑':'')"
              :style="c.field===label?{'--mt-indent':'min(55%, '+n.depth*16+'px)'}:null">
              <MultiCell v-if="i===editIndex&&edit.field===c.field" :row="n.row" :column="c" :dataset="dataset"
                @finish="finishEdit" @saving="edit.saving=true" @failed="failedEdit"/>
              <template v-else>
              <span class="mt-indent" v-if="c.field===label">
                <button v-if="n.children.length" class="fb-iconbtn small" :aria-expanded="!folded.has(n.id)" :aria-label="folded.has(n.id)?'展开子项':'折叠子项'" @click="toggle(n.id)">
                  <Icon :name="folded.has(n.id)?'chevron-right':'chevron-down'" :size="14"/>
                </button><span v-else style="width:24px"></span>
                <span v-if="n.issue" class="fb-tag warn">{{ n.issue }}</span>
              </span>
              <span class="mc-display">
                <span v-if="c.choiceColor&&textValue(n.row[c.field])" class="mt-choice" :data-tone="c.choiceColor(n.row[c.field])">{{ n.row[c.field] }}</span>
                <span v-else :style="{color:color(c,n.row[c.field])}">{{ display(c,n.row[c.field]) }}</span>
              </span>
              </template>
            </td>
          </tr>
          </template>
          </tbody>
        </table>
        <div v-if="!lines.length" class="mt-empty">{{ rows.length?'没有符合筛选条件的记录':'暂无数据' }}
          <button v-if="filters.length" class="fb-btn small" @click="applyFilters()">清空筛选</button>
        </div>
      </div>
      <ColumnMenu v-if="menu" :key="menu.column.field" :anchor="menu.anchor" :column="menu.column" :view="view" :ops="ops"
        @close="menu=null" @sort="applySort" @filter="applyFilters" @clear-filters="applyFilters()"/>
      <nav class="mt-pager" aria-label="表格分页">
        <span class="mt-range" aria-live="polite">{{ lines.length ? pageStart+1 : 0 }}–{{ pageEnd }} / 共 {{ lines.length }} 行</span>
        <select class="fb-select small" aria-label="每页行数" :value="pageSize" @change="view.pageSize=Number($event.target.value)">
          <option v-for="size in pageSizes" :key="size" :value="size">{{ size ? size+' 行/页' : '全部' }}</option>
        </select>
        <button class="fb-btn small" aria-label="上一页" :disabled="page<=1" @click="goPage(page-1)">上一页</button>
        <input class="fb-input small" type="number" min="1" :max="pageCount" :value="page" aria-label="跳转到页码"
          @change="jump($event.target)" @keydown.enter.prevent="jump($event.target)">
        <span>/ {{ pageCount }} 页</span>
        <button class="fb-btn small" aria-label="下一页" :disabled="page>=pageCount" @click="goPage(page+1)">下一页</button>
      </nav>
      </template>
      <div v-else class="fb-widget-state">{{ res?'没有可用列，请检查查询字段':'请绑定明细查询' }}</div>
    </section>`
  }
}
