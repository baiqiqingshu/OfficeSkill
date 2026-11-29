// 内置控件库 + 自定义控件加载 + 样式白名单
import { reactive } from 'vue'
import { EChart, echarts } from './echarts.js'
import { buildOption, firstResult, resultOf, rowsOf, colKey, colTitle } from './options.js'
import { fmtValue, fmtNumber, fmtPercent, statusOf, statusColor, STATUS_COLORS, renderMarkdown, currentShift, fmtTime } from './util.js'
import { state } from './store.js'

// ---------- 控件级 style 白名单 ----------
const STYLE_KEYS = ['background', 'border', 'titleAlign', 'padding', 'fontScale', 'accent', 'palette']
export function applyWidgetStyle(el, style) {
  if (!el || !style) return
  if (style.background) el.style.background = style.background
  if (style.border) el.style.border = style.border
}
export function widgetBodyStyle(style) {
  const s = {}
  if (!style) return s
  if (style.padding !== undefined) s.padding = style.padding + 'px'
  if (style.fontScale) s.fontSize = (13 * style.fontScale) + 'px'
  return s
}
export function widgetTitleStyle(style) {
  return style && style.titleAlign ? { textAlign: style.titleAlign, width: '100%' } : {}
}
const NO_DATA = { template: '<div class="fb-widget-state">暂无数据</div>' }

// 取数辅助：props.value 为度量别名，取第一行
function scalar(res, field) {
  const rows = rowsOf(res)
  if (!rows.length) return null
  if (field && field in rows[0]) return rows[0][field]
  // 未指定字段：取第一行第一个数值列
  const cols = (res.columns || []).map(colKey)
  for (const k of cols) if (typeof rows[0][k] === 'number') return rows[0][k]
  return cols.length ? rows[0][cols[0]] : null
}

const num = {
  methods: { fmtValue, fmtNumber, fmtPercent, statusOf, statusColor }
}

// ---------- KPI ----------
const KpiWidget = {
  name: 'KpiWidget', mixins: [num],
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    targetRes() { return resultOf(this.data, 'target') },
    v() { return scalar(this.res, this.p.value) },
    tv() {
      if (this.p.target !== undefined && typeof this.p.target === 'number') return this.p.target
      return this.targetRes ? scalar(this.targetRes, this.p.targetField) : null
    },
    color() {
      const c = statusColor(this.v, this.p.thresholds, 'var(--fb-text)')
      return { color: c }
    },
    trendPts() {
      if (!this.p.trend || !this.res) return null
      const rows = rowsOf(this.res)
      return rows.map(r => r[this.p.trend]).filter(v => v !== null && v !== undefined)
    },
    trendSvg() {
      const pts = this.trendPts
      if (!pts || pts.length < 2) return ''
      const w = 90, h = 24, min = Math.min(...pts), max = Math.max(...pts), rng = max - min || 1
      const step = w / (pts.length - 1)
      const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(h - 3 - (v - min) / rng * (h - 6)).toFixed(1)}`).join(' ')
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${d}" fill="none" stroke="var(--fb-accent)" stroke-width="1.5"/></svg>`
    }
  },
  template: `
  <div class="fb-kpi" v-if="v!==null">
    <div class="value" :style="color">
      {{ fmtValue(v, p.format, {decimals:p.decimals, wan:p.wan}) }}<span class="unit" v-if="p.unit">{{ p.unit }}</span>
    </div>
    <div class="sub">
      <span v-if="tv!==null && tv!==undefined">目标 {{ fmtValue(tv, p.format, {decimals:p.decimals}) }}</span>
      <span v-if="tv!==null && tv!==undefined && tv!==0" :style="{color: (v/tv>=1)?'var(--fb-status-run)':'var(--fb-status-warn)'}">
        达成 {{ fmtPercent(tv? v/tv : null) }}</span>
      <span v-if="p.compare!==undefined && p.compare!==null"
            :style="{color: (v>=p.compare)?'var(--fb-status-run)':'var(--fb-status-alarm)'}">
        {{ v>=p.compare ? '↑' : '↓' }} 较上期 {{ fmtPercent(p.compare? (v-p.compare)/Math.abs(p.compare):null) }}</span>
      <span v-html="trendSvg"></span>
    </div>
  </div>
  <div v-else class="fb-widget-state">暂无数据</div>`
}

// ---------- KPI 组 ----------
const KpiGroupWidget = {
  name: 'KpiGroupWidget', mixins: [num],
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    items() {
      const list = this.p.items || []
      const rows = rowsOf(this.res)
      return list.map(it => ({ ...it, v: rows.length ? rows[0][it.field ?? it.value] : null }))
    }
  },
  template: `
  <div class="fb-kpi-group" v-if="items.length">
    <div class="item" v-for="it in items" :key="it.label||it.field">
      <div class="label">{{ it.label || it.field }}</div>
      <div class="v" :style="{color: statusColor(it.v, it.thresholds, 'var(--fb-text)')}">
        {{ fmtValue(it.v, it.format, {decimals:it.decimals, wan:it.wan}) }}<span class="unit" v-if="it.unit">{{ it.unit }}</span>
      </div>
      <div class="fb-muted" v-if="it.target!==undefined">目标 {{ fmtValue(it.target, it.format) }}</div>
    </div>
  </div>
  <div v-else class="fb-widget-state">暂无数据</div>`
}

// ---------- 进度 ----------
const ProgressWidget = {
  name: 'ProgressWidget', mixins: [num],
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    items() {
      const rows = rowsOf(this.res)
      if (this.p.items) return this.p.items
      if (this.p.label && this.p.value) {
        return rows.map(r => ({ label: r[this.p.label], value: r[this.p.value], target: this.p.target ? r[this.p.target] : 1 }))
      }
      return []
    }
  },
  methods: {
    pct(it) { const t = it.target || 100; return Math.min(100, Math.max(0, (it.value || 0) / t * 100)) },
    fillColor(it) {
      const c = statusColor(it.target ? it.value / it.target : it.value, it.thresholds, null)
      return c || 'var(--fb-accent)'
    }
  },
  template: `
  <div style="flex:1;overflow:auto" v-if="items.length">
    <div class="fb-progress-row" v-for="(it,i) in items" :key="i">
      <div class="lbl"><span>{{ it.label }}</span>
        <span class="num">{{ fmtValue(it.value, it.format||p.format, {decimals:it.decimals}) }}{{ it.unit||p.unit||'' }}<template v-if="it.target"> / {{ fmtValue(it.target, it.format||p.format) }}</template></span></div>
      <div class="fb-progress-track"><div class="fb-progress-fill" :style="{width:pct(it)+'%',background:fillColor(it)}"></div></div>
    </div>
  </div>
  <div v-else class="fb-widget-state">暂无数据</div>`
}

// ---------- 通用 ECharts 控件 ----------
function chartWidget(type) {
  return {
    name: type + '-widget', mixins: [num],
    components: { EChart },
    props: { widget: Object, data: Object, theme: String },
    computed: {
      p() { return this.widget.props || {} },
      option() {
        const res = resultOf(this.data, this.p.query || 'main')
        if (!res || !(rowsOf(res).length || (res.meta && res.meta.subgroups))) return null
        return buildOption(type, res, this.p)
      }
    },
    template: `<EChart v-if="option" :option="option" :theme="theme"/><div v-else class="fb-widget-state">暂无数据</div>`
  }
}

// ---------- 表格 ----------
const TableWidget = {
  name: 'TableWidget', mixins: [num],
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ page: 1, sortKey: null, sortDir: 1 }),
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    cols() {
      if (this.p.columns && this.p.columns.length) return this.p.columns
      const res = this.res
      if (!res) return []
      return (res.columns || []).map(c => ({ field: colKey(c), title: colTitle(c), format: c.format }))
    },
    rows() {
      let r = rowsOf(this.res)
      if (this.sortKey) {
        const k = this.sortKey, d = this.sortDir
        r = [...r].sort((a, b) => (a[k] > b[k] ? d : a[k] < b[k] ? -d : 0))
      }
      return r
    },
    pageSize() { return this.p.pageSize || 20 },
    pages() { return Math.ceil(this.rows.length / this.pageSize) || 1 },
    pageRows() { return this.rows.slice((this.page - 1) * this.pageSize, this.page * this.pageSize) },
    totalRow() {
      if (!this.p.showTotal) return null
      const t = { _total: true }
      for (const c of this.cols) {
        const vals = this.rows.map(r => Number(r[c.field])).filter(v => !Number.isNaN(v))
        t[c.field] = vals.length && vals.every((v, i) => typeof this.rows[i][c.field] === 'number') ? vals.reduce((a, b) => a + b, 0) : (vals.length ? '合计' : '')
      }
      return t
    }
  },
  methods: {
    clickCol(c) {
      if (this.p.sortable === false) return
      if (this.sortKey === c.field) this.sortDir = -this.sortDir
      else { this.sortKey = c.field; this.sortDir = 1 }
    },
    cellStyle(c, r) {
      const st = statusOf(r[c.field], c.thresholds)
      return st ? { color: STATUS_COLORS[st] } : {}
    }
  },
  template: `
  <div style="flex:1;overflow:auto;display:flex;flex-direction:column">
    <table class="fb-table" style="flex:1">
      <thead><tr>
        <th v-for="c in cols" :key="c.field" :class="{sortable:p.sortable!==false, num:c.format!=='string'}" :style="{width:c.width?c.width+'px':''}" @click="clickCol(c)">
          {{ c.title || c.field }}<span v-if="sortKey===c.field">{{ sortDir>0?' ▲':' ▼' }}</span>
        </th>
      </tr></thead>
      <tbody>
        <tr v-if="totalRow"><td v-for="c in cols" :key="c.field" class="num" style="font-weight:600">
          {{ c.field===cols[0].field?'合计':fmtValue(totalRow[c.field], c.format) }}</td></tr>
        <tr v-for="(r,i) in pageRows" :key="i">
          <td v-for="c in cols" :key="c.field" :class="{num:typeof r[c.field]==='number'}" :style="cellStyle(c,r)">
            {{ fmtValue(r[c.field], c.format, {decimals:c.decimals}) }}</td>
        </tr>
        <tr v-if="!pageRows.length"><td :colspan="cols.length||1" class="fb-muted" style="text-align:center;padding:20px">暂无数据</td></tr>
      </tbody>
    </table>
    <div style="display:flex;justify-content:flex-end;padding-top:6px" v-if="pages>1">
      <button class="fb-btn small" :disabled="page<=1" @click="page--">上一页</button>
      <span class="fb-muted" style="padding:2px 8px">{{ page }}/{{ pages }}</span>
      <button class="fb-btn small" :disabled="page>=pages" @click="page++">下一页</button>
    </div>
  </div>`
}

// ---------- 排行榜 ----------
const RankListWidget = {
  name: 'RankListWidget', mixins: [num],
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    items() {
      const rows = rowsOf(resultOf(this.data, 'main'))
      const arr = rows.map(r => ({ name: r[this.p.name], value: Number(r[this.p.value]) || 0 }))
      arr.sort((a, b) => b.value - a.value)
      return arr.slice(0, this.p.topN || 10)
    },
    max() { return Math.max(...this.items.map(i => i.value), 1) }
  },
  template: `
  <div style="flex:1;overflow:auto;padding-top:4px" v-if="items.length">
    <div class="fb-rank-row" v-for="(it,i) in items" :key="i">
      <span class="no" :style="i<3?{color:'var(--fb-accent)',fontWeight:600}:{}">{{ i+1 }}</span>
      <span class="name">{{ it.name }}</span>
      <span class="bar"><i :style="{width:(it.value/max*100)+'%',background:statusColor(it.value,p.thresholds,'var(--fb-accent)')}"></i></span>
      <span class="v">{{ fmtValue(it.value, p.format, {decimals:p.decimals}) }}{{ p.unit||'' }}</span>
    </div>
  </div>
  <div v-else class="fb-widget-state">暂无数据</div>`
}

// ---------- 面板容器 ----------
const PanelWidget = {
  name: 'PanelWidget',
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    children() { return this.p.widgets || [] }
  },
  methods: {
    compOf(t) { return resolveWidget(t) },
    dataOf(w) { const s = state.widgetData[w.id]; return s && s.data }
  },
  template: `
  <div style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:8px">
    <div v-if="!children.length" class="fb-widget-state">空面板（在管理端添加子控件）</div>
    <div v-for="w in children" :key="w.id" class="fb-card" style="padding:8px;min-height:80px;display:flex;flex-direction:column">
      <div class="fb-muted" style="margin-bottom:4px">{{ w.title }}</div>
      <component :is="compOf(w.type)" :widget="w" :data="dataOf(w)" :theme="theme" style="flex:1;min-height:0"/>
    </div>
  </div>`
}

// ---------- 文本（受限 Markdown）----------
const TextWidget = {
  name: 'TextWidget',
  props: { widget: Object, data: Object, theme: String },
  computed: {
    html() { return renderMarkdown((this.widget.props || {}).markdown ?? (this.widget.props || {}).text ?? '') }
  },
  template: '<div class="fb-md" style="flex:1" v-html="html"></div>'
}

// ---------- 班次信息条 ----------
const HeaderInfoWidget = {
  name: 'HeaderInfoWidget',
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ now: new Date() }),
  mounted() { this._t = setInterval(() => { this.now = new Date() }, 1000) },
  beforeUnmount() { clearInterval(this._t) },
  computed: {
    p() { return this.widget.props || {} },
    shift() {
      const shifts = state.board && state.board.settings && state.board.settings.shifts
      return currentShift(shifts, this.now)
    },
    clock() { return fmtTime(this.now) }
  },
  template: `
  <div style="flex:1;display:flex;align-items:center;gap:24px;font-size:14px">
    <span v-if="p.showShift!==false && shift">当前班次：<b>{{ shift }}</b></span>
    <span v-if="p.showClock!==false" class="num" style="font-size:20px">{{ clock }}</span>
    <span v-if="p.showUpdated!==false" class="fb-muted">数据更新于 {{ state.updatedAt ? fmtTime(state.updatedAt) : '—' }}</span>
  </div>`,
  methods: { fmtTime },
  setup() { return { state } }
}

// ---------- 页面筛选栏（控件形式）----------
const FilterBarWidget = {
  name: 'FilterBarWidget',
  props: { widget: Object, data: Object, theme: String },
  inject: ['fbFilters'],
  computed: {
    defs() { return (state.page && state.page.filters) || [] },
    filters() { return this.fbFilters ? this.fbFilters() : {} }
  },
  methods: {
    setVal(k, v) { this.$emit('filter', k, v) }
  },
  emits: ['filter'],
  template: `
  <div class="fb-filters" style="margin:0;border:none;padding:4px 0" v-if="defs.length">
    <div class="f" v-for="f in defs" :key="f.key">
      <span>{{ f.title || f.key }}</span>
      <input v-if="f.type==='date'" type="date" class="fb-input" :value="(filters[f.key]||'').split(',')[0]" @change="$emit('filter',f.key,$event.target.value)" />
      <span v-else-if="f.type==='dateRange'||f.type==='date-range'">
        <input type="date" class="fb-input" :value="(filters[f.key]||[])[0]" @change="$emit('filter',f.key,[$event.target.value,(filters[f.key]||[])[1]])" />
        ~ <input type="date" class="fb-input" :value="(filters[f.key]||[])[1]" @change="$emit('filter',f.key,[(filters[f.key]||[])[0],$event.target.value])" />
      </span>
      <select v-else class="fb-select" :value="filters[f.key]" @change="$emit('filter',f.key,$event.target.value||undefined)">
        <option value="">全部</option>
        <option v-for="o in (f.options||[])" :key="o" :value="o">{{ o }}</option>
      </select>
    </div>
    <span v-if="!defs.length" class="fb-muted">无筛选器</span>
  </div>`
}

// ---------- P2 占位 ----------
const PlaceholderWidget = {
  name: 'PlaceholderWidget',
  props: { widget: Object },
  computed: { label() { return (this.widget.type || '') + ' 控件将在后续版本支持' } },
  template: '<div class="fb-widget-state">{{ label }}</div>'
}

// ---------- 自定义控件 ----------
const customCache = {} // name -> component | 'loading' | 'error'
const injectedCss = new Set()

function scopeCss(css, cls) {
  // 简化作用域：每条规则选择器前加根类名
  return String(css || '').replace(/(^|\})\s*([^{}@]+)\s*\{/g, (m, sep, sel) => {
    const scoped = sel.split(',').map(s => s.trim().startsWith('.' + cls) ? s.trim() : `.${cls} ` + s.trim()).join(',')
    return sep + ' ' + scoped + '{'
  })
}

export function loadCustomComponent(name) {
  if (customCache[name]) return customCache[name]
  customCache[name] = 'loading'
  import(/* @vite-ignore */ `/custom/${name}.js`).then(mod => {
    const def = mod.default
    if (!def || !def.template) { customCache[name] = 'error'; return }
    if (def.css && !injectedCss.has(name)) {
      const style = document.createElement('style')
      style.textContent = scopeCss(def.css, def.name || name)
      document.head.appendChild(style)
      injectedCss.add(name)
    }
    const inner = {
      name: 'custom-' + name,
      props: { data: Object, props: Object, size: Object, theme: String },
      template: def.template,
      setup(props) {
        const extra = def.setup ? (def.setup(props) || {}) : {}
        return { fb: window.FB, ...extra }
      }
    }
    // 错误边界包装 + 尺寸注入
    customCache[name] = {
      name: 'CustomWrap-' + name,
      components: { Inner: inner },
      props: { widget: Object, data: Object, theme: String },
      data: () => ({ err: null, size: { width: 0, height: 0 } }),
      errorCaptured(e) { this.err = e; return false },
      mounted() {
        this._ro = new ResizeObserver(() => {
          const el = this.$refs.box
          if (el) this.size = { width: el.clientWidth, height: el.clientHeight }
        })
        this._ro.observe(this.$refs.box)
      },
      beforeUnmount() { this._ro && this._ro.disconnect() },
      computed: {
        res() { return resultOf(this.data, (this.widget.props || {}).query || 'main') },
        p() { return this.widget.props || {} }
      },
      template: `
      <div ref="box" style="flex:1;min-height:0;display:flex;flex-direction:column" :class="'${name}'">
        <div v-if="err" class="fb-widget-state error">自定义控件运行异常：{{ err.message }}</div>
        <Inner v-else :data="res||{columns:[],rows:[]}" :props="p" :size="size" :theme="theme"/>
      </div>`
    }
  }).catch(() => { customCache[name] = 'error' })
  return customCache[name]
}

const CustomWidget = {
  name: 'CustomWidget',
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ comp: null, failed: false }),
  created() {
    const name = this.widget.customName || this.widget.type.replace(/^custom:/, '') || (this.widget.props || {}).component
    const tick = () => {
      const c = loadCustomComponent(name)
      if (c === 'loading') { setTimeout(tick, 100); return }
      if (c === 'error') this.failed = true
      else this.comp = c
    }
    tick()
  },
  template: `
  <div v-if="failed" class="fb-widget-state error">自定义控件加载失败（/custom/{{ widget.customName || widget.type }}）</div>
  <div v-else-if="!comp" class="fb-widget-state">加载中…</div>
  <component v-else :is="comp" :widget="widget" :data="data" :theme="theme"/>`
}

// ---------- 注册表 ----------
export const builtinTypes = {
  'kpi': { title: '指标卡', comp: KpiWidget },
  'kpi-group': { title: '指标组', comp: KpiGroupWidget },
  'gauge': { title: '仪表盘', comp: chartWidget('gauge') },
  'progress': { title: '进度条', comp: ProgressWidget },
  'line': { title: '折线/面积图', comp: chartWidget('line') },
  'bar': { title: '柱状/条形图', comp: chartWidget('bar') },
  'combo': { title: '柱线组合图', comp: chartWidget('combo') },
  'pie': { title: '饼图/环形图', comp: chartWidget('pie') },
  'pareto': { title: '柏拉图', comp: chartWidget('pareto') },
  'spc': { title: 'SPC 控制图', comp: chartWidget('spc') },
  'heatmap': { title: '热力图', comp: chartWidget('heatmap') },
  'table': { title: '数据表', comp: TableWidget },
  'rank-list': { title: '排行榜', comp: RankListWidget },
  'panel': { title: '面板容器', comp: PanelWidget },
  'text': { title: '文本说明', comp: TextWidget },
  'header-info': { title: '班次信息条', comp: HeaderInfoWidget },
  'filter-bar': { title: '筛选栏', comp: FilterBarWidget }
}
const P2_TYPES = ['histogram', 'scatter', 'status-timeline', 'pivot', 'andon-grid', 'image']

export function widgetTitle(type) {
  if (builtinTypes[type]) return builtinTypes[type].title
  if (type && type.startsWith('custom:')) return '自定义：' + type.slice(7)
  if (P2_TYPES.includes(type)) return type + '（后续版本）'
  return type
}
export function resolveWidget(type) {
  if (builtinTypes[type]) return builtinTypes[type].comp
  if (type && (type.startsWith('custom:') || !P2_TYPES.includes(type) && !builtinTypes[type])) {
    if (type && type.startsWith('custom:')) return CustomWidget
    if (!P2_TYPES.includes(type)) return CustomWidget // 未知类型尝试自定义控件
  }
  return PlaceholderWidget
}
export function listWidgetTypes(serverTypes) {
  const list = Object.entries(builtinTypes).map(([type, v]) => ({ type, title: v.title, builtin: true }))
  for (const t of P2_TYPES) list.push({ type: t, title: t + '（后续版本支持）', builtin: true, disabled: false })
  for (const t of serverTypes || []) {
    if (!builtinTypes[t.type] && !P2_TYPES.includes(t.type)) list.push({ ...t, custom: true })
  }
  return list
}
