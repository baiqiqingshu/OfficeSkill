// 页面级组件：页头 / 筛选栏 / 栅格 / 控件卡 / 明细抽屉
import { state, toggleTheme, loadWidgetData, toast, toastError } from './store.js'
import { api } from './api.js'
import { resolveWidget, widgetTitle, applyWidgetStyle, widgetBodyStyle, widgetTitleStyle } from './widgets.js'
import { Modal, Drawer, Pager } from './ui.js'
import { firstResult, rowsOf, colKey, colTitle } from './options.js'
import { fmtValue, fmtTime, currentShift, download } from './util.js'

export const GAP = 12, ROW_H = 40, COLS = 12

// ---------- 页头 ----------
export const PageHeader = {
  props: { play: Boolean },
  emits: ['filter'],
  data: () => ({ now: new Date() }),
  mounted() { this._t = setInterval(() => { this.now = new Date() }, 1000) },
  beforeUnmount() { clearInterval(this._t) },
  computed: {
    board() { return state.board || {} },
    pages() { return this.board.pages || [] },
    clock() { return fmtTime(this.now) },
    shift() { return currentShift(this.board.settings && this.board.settings.shifts, this.now) },
    updated() { return state.updatedAt ? fmtTime(state.updatedAt) : '—' },
    themeLabel() { return state.theme === 'graphite' ? '浅色' : '深色' }
  },
  methods: { toggleTheme },
  template: `
  <div class="fb-header">
    <span class="title">{{ board.title || '工业看板' }}</span>
    <div class="meta">
      <span v-if="shift">班次：{{ shift }}</span>
      <span class="num">{{ clock }}</span>
      <span>数据更新于 {{ updated }}</span>
      <span v-if="!state.online" class="fb-offline">⚠ 连接中断，显示上次数据</span>
    </div>
    <div class="spacer"></div>
    <nav class="fb-pagetabs">
      <a v-for="p in pages" :key="p.id" :class="{active: state.page && state.page.id===p.id}"
         :href="'./p/'+p.id" @click.prevent="$router.push('/p/'+p.id)">{{ p.title }}</a>
    </nav>
    <button class="fb-btn small" @click="toggleTheme">{{ themeLabel }}主题</button>
    <a class="fb-btn small" href="./play" @click.prevent="$router.push('/play')">演示</a>
    <a class="fb-btn small" href="./admin" @click.prevent="$router.push('/admin')">管理</a>
  </div>`,
  setup() { return { state } }
}

// ---------- 页面筛选栏 ----------
export const PageFilters = {
  props: { defs: Array },
  emits: ['change'],
  computed: {
    filters() { return state.filters }
  },
  methods: {
    set(key, val) {
      const f = { ...state.filters }
      if (val === undefined || val === '' || (Array.isArray(val) && !val.filter(Boolean).length)) delete f[key]
      else f[key] = val
      this.$emit('change', f)
    },
    toggleMulti(f, opt) {
      const cur = new Set(Array.isArray(state.filters[f.key]) ? state.filters[f.key] : (state.filters[f.key] ? [state.filters[f.key]] : []))
      cur.has(opt) ? cur.delete(opt) : cur.add(opt)
      this.set(f.key, [...cur])
    },
    isChecked(f, opt) {
      const v = state.filters[f.key]
      return Array.isArray(v) ? v.includes(opt) : v === opt
    }
  },
  template: `
  <div class="fb-filters" v-if="defs && defs.length">
    <div class="f" v-for="f in defs" :key="f.key">
      <span>{{ f.title || f.key }}：</span>
      <template v-if="f.type==='date'">
        <input type="date" class="fb-input" :value="filters[f.key]||''" @change="set(f.key,$event.target.value)" />
      </template>
      <template v-else-if="f.type==='dateRange'||f.type==='date-range'">
        <input type="date" class="fb-input" :value="(filters[f.key]||[])[0]||''" @change="set(f.key,[$event.target.value,(filters[f.key]||[])[1]])" />
        <span>~</span>
        <input type="date" class="fb-input" :value="(filters[f.key]||[])[1]||''" @change="set(f.key,[(filters[f.key]||[])[0],$event.target.value])" />
      </template>
      <template v-else>
        <label v-for="o in (f.options||[])" :key="o" style="display:inline-flex;align-items:center;gap:3px;color:var(--fb-text)">
          <input v-if="f.multiple" type="checkbox" class="fb-checkbox" :checked="isChecked(f,o)" @change="toggleMulti(f,o)" />
          <input v-else type="radio" class="fb-checkbox" :name="'f_'+f.key" :checked="isChecked(f,o)" @change="set(f.key,o)" />
          {{ o }}
        </label>
        <button class="fb-btn small" v-if="filters[f.key]" @click="set(f.key,undefined)">清除</button>
      </template>
    </div>
  </div>`,
  setup() { return { state } }
}

// ---------- 控件卡 ----------
export const WidgetCard = {
  props: {
    widget: Object, theme: { type: String, default: 'steel' },
    dataSlot: Object,            // {loading,error,data}
    edit: Boolean,               // 管理端编辑模式（禁用导出/明细操作）
    previewData: Object          // 编辑预览数据
  },
  emits: ['filter'],
  components: { Modal, Drawer },
  data: () => ({ zoom: false, detail: false }),
  computed: {
    p() { return (this.widget && this.widget.props) || {} },
    style() { return (this.widget && this.widget.style) || {} },
    bodyStyle() { return widgetBodyStyle(this.style) },
    titleStyle() { return widgetTitleStyle(this.style) },
    comp() { return resolveWidget(this.widget.type) },
    slot() { return this.previewData !== undefined ? { data: this.previewData, loading: false, error: null } : this.dataSlot },
    hasData() {
      const d = this.slot && this.slot.data
      if (!d) return false
      const r = firstResult(d)
      return !!(r && ((r.rows && r.rows.length) || (r.meta && r.meta.subgroups)))
    },
    detailRows() {
      const d = this.slot && this.slot.data
      const r = firstResult(d)
      return r ? { cols: (r.columns || []).map(c => ({ key: colKey(c), title: colTitle(c) })), rows: rowsOf(r) } : { cols: [], rows: [] }
    }
  },
  methods: {
    async exportXlsx() {
      try {
        const res = await fetch(`/api/board/widgets/${this.widget.id}/export`, { method: 'POST', headers: { 'X-FB-Request': '1' } })
        if (!res.ok) throw new Error('导出失败（HTTP ' + res.status + '）')
        const blob = await res.blob()
        const cd = res.headers.get('Content-Disposition') || ''
        const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)
        const name = m ? decodeURIComponent(m[1]) : (this.widget.title || this.widget.id) + '.xlsx'
        const url = URL.createObjectURL(blob)
        download(url, name)
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        toast('已导出 ' + name, 'ok')
      } catch (e) { toastError(e) }
    },
    refresh() { if (this.widget.id) loadWidgetData(this.widget, state.filters) }
  },
  template: `
  <div class="fb-widget" :class="{edit}" :style="{background:style.background, border:style.border?('1px solid '+style.border):''}">
    <div class="fb-widget-head" v-if="widget.title || !edit">
      <span class="fb-widget-title" :style="titleStyle">{{ widget.title || widgetTitle(widget.type) }}</span>
      <span class="fb-widget-ops" v-if="!edit">
        <button title="刷新" @click="refresh">⟳</button>
        <button title="放大查看" @click="zoom=true">⤢</button>
        <button title="导出 Excel" @click="exportXlsx">⇩</button>
        <button title="查看明细" @click="detail=true">☰</button>
      </span>
    </div>
    <div class="fb-widget-body" :style="bodyStyle">
      <div v-if="slot && slot.error" class="fb-widget-state error">查询失败：{{ slot.error.message }}</div>
      <div v-else-if="slot && slot.loading && !slot.data" class="fb-widget-state">加载中…</div>
      <component v-else :is="comp" :widget="widget" :data="slot && slot.data" :theme="theme" @filter="(k,v)=>$emit('filter',k,v)"/>
    </div>

    <Modal v-if="zoom" :title="widget.title || '控件'" width="76vw" @close="zoom=false">
      <div style="height:62vh;display:flex;flex-direction:column">
        <component :is="comp" :widget="widget" :data="slot && slot.data" :theme="theme"/>
      </div>
    </Modal>

    <Drawer v-if="detail" :title="'明细：' + (widget.title||widget.id)" width="640px" @close="detail=false">
      <div class="fb-muted" style="margin-bottom:8px">当前筛选：{{ JSON.stringify(state.filters||{}) }}</div>
      <table class="fb-table">
        <thead><tr><th v-for="c in detailRows.cols" :key="c.key">{{ c.title }}</th></tr></thead>
        <tbody>
          <tr v-for="(r,i) in detailRows.rows" :key="i">
            <td v-for="c in detailRows.cols" :key="c.key">{{ r[c.key] }}</td>
          </tr>
          <tr v-if="!detailRows.rows.length"><td :colspan="detailRows.cols.length||1" class="fb-muted" style="text-align:center;padding:20px">暂无数据</td></tr>
        </tbody>
      </table>
    </Drawer>
  </div>`,
  setup() { return { state, widgetTitle, fmtValue } }
}

// ---------- 栅格画布（浏览 + 编辑拖拽）----------
export const BoardGrid = {
  props: {
    widgets: { type: Array, default: () => [] },
    edit: Boolean,
    selectedId: String
  },
  emits: ['select', 'move', 'resize', 'drop-new'],
  components: { WidgetCard },
  data: () => ({ W: 1200, drag: null }),
  computed: {
    colW() { return (this.W - GAP * (COLS - 1)) / COLS },
    narrow() { return this.W < 1280 },
    height() {
      let maxY = 0
      for (const w of this.widgets) {
        const g = this.gridOf(w)
        maxY = Math.max(maxY, g.y + g.h)
      }
      return Math.max(maxY * (ROW_H + GAP), ROW_H * 3)
    }
  },
  mounted() {
    this._ro = new ResizeObserver(() => { this.W = this.$el.clientWidth || 1200 })
    this._ro.observe(this.$el)
  },
  beforeUnmount() { this._ro && this._ro.disconnect() },
  methods: {
    gridOf(w) { return w.grid || { x: 0, y: 0, w: 4, h: 4 } },
    cellStyle(w) {
      const g = this.gridOf(w)
      return {
        left: g.x * (this.colW + GAP) + 'px',
        top: g.y * (ROW_H + GAP) + 'px',
        width: g.w * this.colW + (g.w - 1) * GAP + 'px',
        height: g.h * ROW_H + (g.h - 1) * GAP + 'px'
      }
    },
    slotOf(w) { return state.widgetData[w.id] },
    // 编辑：拖动移动
    startDrag(e, w) {
      if (!this.edit) return
      if (e.target.closest('.resize-h')) return
      e.preventDefault()
      const g = { ...this.gridOf(w) }
      this.drag = { id: w.id, mode: 'move', sx: e.clientX, sy: e.clientY, g }
      this.$emit('select', w.id)
      const mv = ev => this.onDrag(ev)
      const up = ev => { this.endDrag(ev, w); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
      window.addEventListener('pointermove', mv)
      window.addEventListener('pointerup', up)
    },
    startResize(e, w) {
      if (!this.edit) return
      e.preventDefault(); e.stopPropagation()
      const g = { ...this.gridOf(w) }
      this.drag = { id: w.id, mode: 'resize', sx: e.clientX, sy: e.clientY, g }
      const mv = ev => this.onDrag(ev)
      const up = ev => { this.endDrag(ev, w); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
      window.addEventListener('pointermove', mv)
      window.addEventListener('pointerup', up)
    },
    onDrag(e) {
      const d = this.drag
      if (!d) return
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy
      const w = this.widgets.find(x => x.id === d.id)
      if (!w) return
      if (d.mode === 'move') {
        w.grid = { ...d.g, x: Math.max(0, Math.min(COLS - d.g.w, d.g.x + Math.round(dx / (this.colW + GAP)))), y: Math.max(0, d.g.y + Math.round(dy / (ROW_H + GAP))) }
      } else {
        w.grid = { ...d.g, w: Math.max(1, Math.min(COLS - d.g.x, d.g.w + Math.round(dx / (this.colW + GAP)))), h: Math.max(1, d.g.h + Math.round(dy / (ROW_H + GAP))) }
      }
    },
    endDrag(e, w) {
      const d = this.drag
      this.drag = null
      if (!d) return
      const cur = this.widgets.find(x => x.id === d.id)
      if (!cur) return
      const g = cur.grid
      if (d.mode === 'move' && (g.x !== d.g.x || g.y !== d.g.y)) this.$emit('move', { id: d.id, grid: { ...g } })
      if (d.mode === 'resize' && (g.w !== d.g.w || g.h !== d.g.h)) this.$emit('resize', { id: d.id, grid: { ...g } })
    },
    onDragOver(e) { if (this.edit) e.preventDefault() },
    onDrop(e) {
      if (!this.edit) return
      const type = e.dataTransfer.getData('fb-widget-type')
      if (!type) return
      const rect = this.$el.getBoundingClientRect()
      const x = Math.max(0, Math.min(COLS - 4, Math.floor((e.clientX - rect.left) / (this.colW + GAP))))
      const y = Math.max(0, Math.floor((e.clientY - rect.top) / (ROW_H + GAP)))
      this.$emit('drop-new', { type, x, y })
    }
  },
  template: `
  <div class="fb-grid" :class="{'fb-canvas':edit}" :style="{height: (narrow&&!edit)?'auto':height+'px'}"
       @dragover="onDragOver" @drop="onDrop">
    <div v-for="w in widgets" :key="w.id" class="cell"
         :class="{selected:selectedId===w.id, dragging:drag&&drag.id===w.id}"
         :style="narrow&&!edit?{}:cellStyle(w)"
         @pointerdown="startDrag($event,w)" @click="edit && $emit('select', w.id)">
      <WidgetCard :widget="w" :theme="state.theme" :dataSlot="slotOf(w)" :edit="edit"
                  @filter="(k,v)=>$emit('filter',k,v)"/>
      <span v-if="edit" class="resize-h" @pointerdown="startResize($event,w)"></span>
    </div>
    <div v-if="!widgets.length" class="fb-widget-state" style="height:200px;border:1px dashed var(--fb-border);border-radius:2px">
      {{ edit ? '从右侧控件面板拖入控件' : '本页暂无控件' }}
    </div>
  </div>`,
  emits: ['select', 'move', 'resize', 'drop-new', 'filter'],
  setup() { return { state } }
}
