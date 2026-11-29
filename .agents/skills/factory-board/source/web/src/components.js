// 页面级组件：页头 / 筛选栏 / 栅格 / 控件卡 / 明细抽屉；界面编辑模式的控件工具条也在栅格里
import { state, toggleTheme, loadWidgetData, toast, toastError } from './store.js'
import { resolveWidget, widgetTitle, widgetBodyStyle, widgetTitleStyle, isRawRowsWidget, widgetIcon } from './widgets.js'
import { Modal, Drawer, MoreMenu, ErrorState, Skeleton } from './ui.js'
import { Icon } from './icons.js'
import { RowGrid } from './rowedit.js'
import { FilterField } from './filters.js'
import { firstResult, rowsOf, colKey, colTitle } from './options.js'
import { fmtTime, currentShift, download, observeResize, copyElementPng, pngFilename } from './util.js'

export const GAP = 12, ROW_H = 40, COLS = 12

// 控件 style.background / border 白名单：只接受颜色值，禁止 url() 等可触发外链的写法
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\)|var\(--fb-[a-z0-9-]+\)|[a-z]{3,20}|transparent)$/i
export function safeColor(v) { return typeof v === 'string' && SAFE_COLOR.test(v.trim()) ? v.trim() : undefined }

// ---------- 布局：碰撞下推 ----------
function overlap(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h }
// 以 movedId 为优先放置，其余控件与之重叠时向下推；返回需要变更的 [{id,grid}]
export function resolveLayout(list, movedId, movedGrid) {
  const items = list.map(w => ({ id: w.id, grid: { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) }, orig: { ...(w.grid || {}) } }))
  const moved = items.find(i => i.id === movedId)
  if (moved && movedGrid) moved.grid = { ...movedGrid }
  const rest = items.filter(i => i.id !== movedId).sort((a, b) => a.grid.y - b.grid.y || a.grid.x - b.grid.x)
  const order = moved ? [moved, ...rest] : rest
  const placed = []
  for (const it of order) {
    const g = { ...it.grid }
    let again = true
    while (again) {
      again = false
      for (const p of placed) if (overlap(g, p)) { g.y = p.y + p.h; again = true }
    }
    it.grid = g
    placed.push(g)
  }
  return items.filter(i => ['x', 'y', 'w', 'h'].some(k => i.grid[k] !== i.orig[k])).map(i => ({ id: i.id, grid: i.grid }))
}

// ---------- 页头 ----------
export const PageHeader = {
  components: { Icon },
  props: { play: Boolean },
  data: () => ({ now: new Date() }),
  mounted() { this._t = setInterval(() => { this.now = new Date() }, 1000) },
  beforeUnmount() { clearInterval(this._t) },
  computed: {
    board() { return state.board || {} },
    pages() { return this.board.pages || [] },
    clock() { return fmtTime(this.now) },
    shift() { return currentShift(this.board.settings && this.board.settings.shifts, this.now) },
    updated() { return state.updatedAt ? fmtTime(state.updatedAt) : '—' },
    dark() { return state.theme === 'graphite' }
  },
  methods: {
    toggleTheme,
    edit() { this.$router.push({ path: '/admin/editor', query: state.page ? { page: state.page.id } : {} }) }
  },
  template: `
  <header class="fb-header">
    <div class="fb-brand"><span class="logo"><Icon name="dashboard" :size="18" /></span><span class="name" :title="board.title">{{ board.title || '工业看板' }}</span></div>
    <nav class="fb-pagetabs" aria-label="看板页面">
      <a v-for="p in pages" :key="p.id" :class="{active: state.page && state.page.id===p.id}" :href="'/p/'+p.id" @click.prevent="$router.push('/p/'+p.id)">{{ p.title }}</a>
    </nav>
    <div class="fb-hmeta">
      <span v-if="!state.online" class="fb-offline"><Icon name="alert" :size="14" />连接中断，显示上次数据</span>
      <span class="opt fb-row" v-if="shift"><Icon name="clock" :size="14" />{{ shift }}</span>
      <span class="num opt">{{ clock }}</span>
      <span class="opt">更新于 {{ updated }}</span>
    </div>
    <div class="fb-hactions">
      <button class="fb-iconbtn" v-tip="dark ? '切换到浅色' : '切换到深色'" @click="toggleTheme"><Icon :name="dark ? 'sun' : 'moon'" :size="17" /></button>
      <button class="fb-iconbtn" v-tip="'大屏演示'" @click="$router.push('/play')"><Icon name="monitor" :size="17" /></button>
      <button class="fb-btn small" @click="edit"><Icon name="edit" :size="13" />编辑</button>
      <button class="fb-iconbtn" v-tip="'管理端'" @click="$router.push('/admin')"><Icon name="settings" :size="17" /></button>
    </div>
  </header>`,
  setup() { return { state } }
}

// ---------- 页面筛选栏 ----------
export const PageFilters = {
  components: { FilterField, Icon },
  props: { defs: Array },
  emits: ['change'],
  computed: {
    filters() { return state.filters },
    active() { return Object.keys(state.filters || {}).length }
  },
  methods: {
    set(key, val) {
      const f = { ...state.filters }
      if (val === undefined || val === '' || (Array.isArray(val) && !val.filter(Boolean).length)) delete f[key]
      else f[key] = val
      this.$emit('change', f)
    },
    reset() { this.$emit('change', {}) }
  },
  template: `
  <div class="fb-filters" v-if="defs && defs.length" role="search" aria-label="页面筛选">
    <Icon name="filter" :size="15" style="color:var(--fb-text-3)" />
    <div class="f" v-for="f in defs" :key="f.key">
      <span class="lbl">{{ f.title || f.key }}</span>
      <FilterField :def="f" :modelValue="filters[f.key]" @change="v=>set(f.key, v)" />
    </div>
    <button class="fb-btn small text reset" v-if="active" @click="reset"><Icon name="close" :size="12" />清除筛选</button>
  </div>`,
  setup() { return { state } }
}

// ---------- 控件卡 ----------
export const WidgetCard = {
  props: {
    widget: Object, theme: { type: String, default: 'steel' },
    dataSlot: Object,            // {loading,error,data}
    edit: Boolean,               // 界面编辑 / 属性预览模式（隐藏运行时工具按钮）
    previewData: Object          // 编辑预览数据
  },
  emits: ['filter', 'data-changed'],
  components: { Modal, Drawer, Icon, RowGrid, ErrorState, Skeleton },
  inject: { fbDatasets: { default: null } },
  data: () => ({ zoom: false, detail: false, exporting: false, copyingPng: false }),
  computed: {
    p() { return (this.widget && this.widget.props) || {} },
    style() { return (this.widget && this.widget.style) || {} },
    bodyStyle() { return widgetBodyStyle(this.style) },
    titleStyle() { return widgetTitleStyle(this.style) },
    cardStyle() {
      const s = {}
      const bg = safeColor(this.style.background), bd = safeColor(this.style.border)
      if (bg) s.background = bg
      if (bd) s.borderColor = bd
      return s
    },
    comp() { return resolveWidget(this.widget.type) },
    slot() { return this.previewData !== undefined ? { data: this.previewData, loading: false, error: null } : this.dataSlot },
    inlineRows() { return this.edit && isRawRowsWidget(this.widget) },
    inlineDataset() {
      const list = this.fbDatasets ? this.fbDatasets() : null
      return list ? list.find(d => d.id === this.widget.query.dataset) : null
    },
    inlineFilters() { return ((this.widget.query && this.widget.query.filters) || []).filter(f => !(typeof f.value === 'string' && f.value.startsWith('$filter.'))) },
    detailRows() {
      const d = this.slot && this.slot.data
      const r = firstResult(d)
      return r ? { cols: (r.columns || []).map(c => ({ key: colKey(c), title: colTitle(c) })), rows: rowsOf(r) } : { cols: [], rows: [] }
    },
    filterText() {
      const f = state.filters || {}
      const parts = Object.entries(f).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(',') : v}`)
      return parts.length ? parts.join('；') : '无'
    },
    bleed() { return false },
    // 班次信息条/筛选栏等条状控件不显示标题栏
    headless() { return ['header-info', 'filter-bar'].includes(this.widget.type) }
  },
  methods: {
    async exportXlsx() {
      if (this.exporting) return
      this.exporting = true
      try {
        const res = await fetch(`/api/board/widgets/${encodeURIComponent(this.widget.id)}/export`, {
          method: 'POST', headers: { 'X-FB-Request': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ filters: state.filters || {} })
        })
        if (!res.ok) throw new Error('导出失败（HTTP ' + res.status + '）')
        const blob = await res.blob()
        const cd = res.headers.get('Content-Disposition') || ''
        const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)
        let name = (this.widget.title || this.widget.id) + '.xlsx'
        if (m) { try { name = decodeURIComponent(m[1]) } catch (e) { name = m[1] } }
        const url = URL.createObjectURL(blob)
        download(url, name)
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        toast('已导出 ' + name, 'ok')
      } catch (e) { toastError(e) }
      this.exporting = false
    },
    async copyPng() {
      if (this.copyingPng) return
      this.copyingPng = true
      try {
        const name = pngFilename(this.widget.title || this.widget.id || '控件')
        const result = await copyElementPng(this.$el, name, { pixelRatio: 2 })
        if (result.mode === 'clipboard') {
          toast('控件 PNG 已复制到剪贴板', 'ok')
        } else {
          const reason = result.reason
          const denied = reason && (reason.name === 'NotAllowedError' || reason.name === 'SecurityError' || /denied|permission|拒绝|权限/i.test(reason.message || ''))
          const prefix = reason === 'unsupported' ? '当前环境不支持复制图片到剪贴板' : (denied ? '复制图片到剪贴板被拒绝' : '复制图片到剪贴板失败')
          toast(prefix + '，已下载 PNG 文件 ' + name, 'warn', 6000)
        }
      } catch (e) {
        toast('生成 PNG 失败：' + (e && e.message ? e.message : e), 'error', 6000)
      } finally {
        this.copyingPng = false
      }
    },
    refresh() { if (this.widget.id) loadWidgetData(this.widget, state.filters) }
  },
  template: `
  <div class="fb-widget" :class="{edit, bleed}" :style="cardStyle">
    <div class="fb-widget-head" v-if="widget.title || (!edit && !headless)">
      <span class="fb-widget-title" :style="titleStyle" :title="widget.title">{{ widget.title || widgetTitle(widget.type) }}</span>
      <span class="fb-widget-ops" v-if="!edit">
        <button class="fb-iconbtn small" v-tip="'刷新'" @click="refresh"><Icon name="refresh" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'放大查看'" @click="zoom=true"><Icon name="expand" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'复制为 PNG'" :disabled="copyingPng" @click="copyPng"><Icon name="copy" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'导出 Excel'" :disabled="exporting" @click="exportXlsx"><Icon name="download" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'查看明细'" @click="detail=true"><Icon name="list" :size="14" /></button>
      </span>
    </div>
    <span v-if="!edit && headless" class="fb-widget-ops" style="position:absolute;right:8px;top:8px;z-index:3">
      <button class="fb-iconbtn small" v-tip="'复制为 PNG'" :disabled="copyingPng" @click="copyPng"><Icon name="copy" :size="14" /></button>
    </span>
    <div class="fb-widget-body" :style="bodyStyle">
      <RowGrid v-if="inlineRows && inlineDataset" :dataset="inlineDataset" :fields="widget.query.rows.fields" :baseFilters="inlineFilters"
               :baseSort="widget.query.sort||[]" compact auto-save :toolbar="false" :pageSize="Math.min(widget.query.rows.pageSize||20, 50)" @saved="$emit('data-changed')" />
      <ErrorState v-else-if="slot && slot.error" compact title="查询失败" :message="slot.error.message" retry @retry="refresh" />
      <Skeleton v-else-if="slot && slot.loading && !slot.data" :lines="4" />
      <component v-else :is="comp" :widget="widget" :data="slot && slot.data" :theme="theme" @filter="(k,v)=>$emit('filter',k,v)"/>
    </div>

    <Modal v-if="zoom" :title="widget.title || '控件'" width="min(1200px, 90vw)" @close="zoom=false">
      <div style="height:62vh;display:flex;flex-direction:column">
        <component :is="comp" :widget="widget" :data="slot && slot.data" :theme="theme"/>
      </div>
    </Modal>

    <Drawer v-if="detail" :title="'明细：' + (widget.title||widget.id)" width="min(760px, 94vw)" @close="detail=false">
      <div class="fb-muted" style="margin-bottom:10px">当前筛选：{{ filterText }}　共 {{ detailRows.rows.length }} 行</div>
      <div class="fb-table-wrap" style="max-height:calc(100vh - 170px)">
        <table class="fb-table compact">
          <thead><tr><th v-for="c in detailRows.cols" :key="c.key">{{ c.title }}</th></tr></thead>
          <tbody>
            <tr v-for="(r,i) in detailRows.rows.slice(0,2000)" :key="i"><td v-for="c in detailRows.cols" :key="c.key">{{ r[c.key] }}</td></tr>
            <tr v-if="!detailRows.rows.length"><td :colspan="detailRows.cols.length||1" class="empty">暂无数据</td></tr>
          </tbody>
        </table>
      </div>
      <div class="fb-muted" v-if="detailRows.rows.length>2000" style="margin-top:8px">仅显示前 2000 行，完整数据请使用「导出 Excel」。</div>
    </Drawer>
  </div>`,
  setup() { return { state, widgetTitle } }
}

// ---------- 栅格画布（浏览 + 编辑）----------
const EDIT_MENU = [
  { key: 'left', label: '左移一列', icon: 'arrow-left' },
  { key: 'right', label: '右移一列', icon: 'arrow-right' },
  { key: 'up', label: '上移一行', icon: 'arrow-up' },
  { key: 'down', label: '下移一行', icon: 'arrow-down' },
  { divider: true },
  { key: 'dup', label: '复制控件', icon: 'copy' },
  { key: 'del', label: '删除控件', icon: 'trash', danger: true }
]

export const BoardGrid = {
  props: {
    widgets: { type: Array, default: () => [] },
    edit: Boolean,
    selectedId: String,
    layout: { type: String, default: 'auto' }   // auto：<1280 单列；free：始终按 12 列栅格（演示/编辑）
  },
  emits: ['select', 'filter', 'layout', 'edit-widget', 'edit-source', 'duplicate', 'delete', 'data-changed', 'add'],
  components: { WidgetCard, Icon, MoreMenu },
  data: () => ({ W: 1200, vw: window.innerWidth, drag: null }),
  computed: {
    colW() { return (this.W - GAP * (COLS - 1)) / COLS },
    stack() { return this.layout !== 'free' && !this.edit && this.vw < 1280 },
    ordered() {
      if (!this.stack) return this.widgets
      return [...this.widgets].sort((a, b) => (this.gridOf(a).y - this.gridOf(b).y) || (this.gridOf(a).x - this.gridOf(b).x))
    },
    height() {
      let maxY = 0
      for (const w of this.widgets) {
        const g = this.gridOf(w)
        maxY = Math.max(maxY, g.y + g.h)
      }
      const base = Math.max(maxY * (ROW_H + GAP), ROW_H * 3)
      return this.edit ? base + 160 : base
    },
    editMenu() { return EDIT_MENU }
  },
  mounted() {
    this._ro = observeResize(this.$el, () => { this.W = (this.$el && this.$el.clientWidth) || 1200 })
    this._onWin = () => { this.vw = window.innerWidth }
    window.addEventListener('resize', this._onWin)
  },
  beforeUnmount() {
    this._ro && this._ro.disconnect()
    window.removeEventListener('resize', this._onWin)
    this.stopDrag()
  },
  methods: {
    gridOf(w) {
      if (this.drag && this.drag.id === w.id && this.drag.cur) return this.drag.cur
      return { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) }
    },
    cellStyle(w) {
      const g = this.gridOf(w)
      const h = g.h * ROW_H + (g.h - 1) * GAP + 'px'
      if (this.stack) return { height: h }
      return {
        left: g.x * (this.colW + GAP) + 'px',
        top: g.y * (ROW_H + GAP) + 'px',
        width: g.w * this.colW + (g.w - 1) * GAP + 'px',
        height: h
      }
    },
    slotOf(w) { return state.widgetData[w.id] },
    // 拖动移动 / 缩放（仅在界面编辑模式；通过工具条手柄触发，不影响表格单元格编辑）
    startDrag(e, w, mode) {
      if (!this.edit || e.button > 0) return
      e.preventDefault(); e.stopPropagation()
      const g = { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) }
      this.drag = { id: w.id, mode, sx: e.clientX, sy: e.clientY, g, cur: { ...g } }
      this.$emit('select', w.id)
      this._mv = ev => this.onDrag(ev)
      this._up = () => this.endDrag()
      window.addEventListener('pointermove', this._mv)
      window.addEventListener('pointerup', this._up)
      window.addEventListener('pointercancel', this._up)
    },
    onDrag(e) {
      const d = this.drag
      if (!d) return
      const dx = Math.round((e.clientX - d.sx) / (this.colW + GAP)), dy = Math.round((e.clientY - d.sy) / (ROW_H + GAP))
      if (d.mode === 'move') d.cur = { ...d.g, x: Math.max(0, Math.min(COLS - d.g.w, d.g.x + dx)), y: Math.max(0, d.g.y + dy) }
      else d.cur = { ...d.g, w: Math.max(1, Math.min(COLS - d.g.x, d.g.w + dx)), h: Math.max(1, d.g.h + dy) }
    },
    stopDrag() {
      window.removeEventListener('pointermove', this._mv)
      window.removeEventListener('pointerup', this._up)
      window.removeEventListener('pointercancel', this._up)
    },
    endDrag() {
      const d = this.drag
      this.stopDrag()
      this.drag = null
      if (!d || !d.cur) return
      if (['x', 'y', 'w', 'h'].every(k => d.cur[k] === d.g[k])) return
      this.$emit('layout', resolveLayout(this.widgets, d.id, d.cur))
    },
    // 步进按钮：改变尺寸/位置
    step(w, dw, dh) {
      const g = { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) }
      const ng = { ...g, w: Math.max(1, Math.min(COLS - g.x, g.w + dw)), h: Math.max(1, g.h + dh) }
      if (ng.w === g.w && ng.h === g.h) return
      this.$emit('layout', resolveLayout(this.widgets, w.id, ng))
    },
    onMenu(w, it) {
      const g = { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) }
      const mv = (dx, dy) => {
        const ng = { ...g, x: Math.max(0, Math.min(COLS - g.w, g.x + dx)), y: Math.max(0, g.y + dy) }
        if (ng.x !== g.x || ng.y !== g.y) this.$emit('layout', resolveLayout(this.widgets, w.id, ng))
      }
      switch (it.key) {
        case 'left': mv(-1, 0); break
        case 'right': mv(1, 0); break
        case 'up': mv(0, -1); break
        case 'down': mv(0, 1); break
        case 'dup': this.$emit('duplicate', w); break
        case 'del': this.$emit('delete', w); break
      }
    },
    hasSource(w) { return !!(w.query || w.queries) },
    icon(w) { return widgetIcon(w.type) }
  },
  template: `
  <div class="fb-grid" :class="{'fb-canvas':edit, stack}" :style="{height: stack ? 'auto' : height+'px'}">
    <div v-for="w in ordered" :key="w.id" class="cell"
         :class="{selected:selectedId===w.id, dragging:drag&&drag.id===w.id}"
         :style="cellStyle(w)" @click="edit && $emit('select', w.id)">
      <WidgetCard :widget="w" :theme="state.theme" :dataSlot="slotOf(w)" :edit="edit"
                  @filter="(k,v)=>$emit('filter',k,v)" @data-changed="$emit('data-changed')"/>
      <div v-if="edit" class="fb-edit-bar" role="toolbar" :aria-label="'控件工具：'+(w.title||w.id)" @click.stop>
        <span class="fb-iconbtn small grip" v-tip="'按住拖动移动'" @pointerdown="startDrag($event,w,'move')"><Icon name="grip" :size="15" /></span>
        <span class="sep"></span>
        <button class="fb-iconbtn small" v-tip="'变窄'" @click="step(w,-1,0)"><Icon name="chevron-left" :size="14" /></button>
        <span class="dim">{{ gridOf(w).w }}×{{ gridOf(w).h }}</span>
        <button class="fb-iconbtn small" v-tip="'变宽'" @click="step(w,1,0)"><Icon name="chevron-right" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'变矮'" @click="step(w,0,-1)"><Icon name="chevron-up" :size="14" /></button>
        <button class="fb-iconbtn small" v-tip="'变高'" @click="step(w,0,1)"><Icon name="chevron-down" :size="14" /></button>
        <span class="sep"></span>
        <button class="fb-iconbtn small" v-tip="'编辑控件（标题、查询、属性）'" @click="$emit('edit-widget', w)"><Icon name="edit" :size="14" /></button>
        <button class="fb-iconbtn small" v-if="hasSource(w)" v-tip="'查看/编辑数据来源'" @click="$emit('edit-source', w)"><Icon name="database" :size="14" /></button>
        <MoreMenu small :items="editMenu" @select="it=>onMenu(w,it)" />
      </div>
      <span v-if="edit" class="resize-h" v-tip="'拖动调整大小'" @pointerdown="startDrag($event,w,'resize')"></span>
    </div>
    <div v-if="!widgets.length" class="fb-widget-state" style="height:240px;border:1px dashed var(--fb-border-strong);border-radius:var(--fb-radius)">
      <span class="ic"><Icon name="layers" :size="18" /></span>
      {{ edit ? '这一页还没有控件' : '本页暂无控件' }}
      <button v-if="edit" class="fb-btn primary small" @click="$emit('add')"><Icon name="plus" :size="13" />添加控件</button>
    </div>
  </div>`,
  setup() { return { state } }
}
