// 内置控件库 + 自定义控件加载 + 样式白名单
import { markRaw } from 'vue'
import { EChart } from './echarts.js'
import { buildOption, resultOf, rowsOf, colKey, colTitle } from './options.js'
import { fmtValue, fmtNumber, fmtPercent, statusOf, statusColor, STATUS_COLORS, renderMarkdown, currentShift, fmtTime, clamp, observeResize } from './util.js'
import { state } from './store.js'
import { Icon, widgetIconName } from './icons.js'
import { FilterField } from './filters.js'
import { GanttWidget } from './gantt.js'
import { MultiTable } from './multiTable.js'

// ---------- 控件级 style 白名单 ----------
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

// 空数据态（统一样式）
const NoData = {
  components: { Icon },
  props: { text: { type: String, default: '暂无数据' }, icon: { type: String, default: 'database' } },
  template: '<div class="fb-widget-state"><span class="ic"><Icon :name="icon" :size="18" /></span>{{ text }}</div>'
}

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

// 状态着色：仅告警/预警染数字，达标保持中性，状态点承载颜色
function numColor(status) {
  return status === 'alarm' || status === 'warn' ? STATUS_COLORS[status] : 'var(--fb-text)'
}

// 迷你趋势线（纯 SVG，无 v-html）
const Spark = {
  props: { pts: Array, w: { type: Number, default: 96 }, h: { type: Number, default: 30 }, color: { type: String, default: 'var(--fb-accent)' } },
  computed: {
    d() {
      const pts = (this.pts || []).map(Number).filter(v => !Number.isNaN(v))
      if (pts.length < 2) return null
      const min = Math.min(...pts), max = Math.max(...pts), rng = max - min || 1
      const step = this.w / (pts.length - 1)
      const xy = pts.map((v, i) => [i * step, this.h - 3 - (v - min) / rng * (this.h - 6)])
      const line = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
      return { line, area: line + ` L${this.w},${this.h} L0,${this.h} Z` }
    }
  },
  template: `<svg v-if="d" class="fb-spark" :width="w" :height="h" aria-hidden="true">
    <path :d="d.area" :fill="color" opacity=".12" /><path :d="d.line" fill="none" :stroke="color" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>`
}

// ---------- KPI ----------
const KpiWidget = {
  name: 'KpiWidget', mixins: [num],
  components: { Icon, Spark, NoData },
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    targetRes() { return this.data && this.data.target ? resultOf(this.data, 'target') : null },
    v() { return scalar(this.res, this.p.value) },
    tv() {
      if (this.p.target !== undefined && typeof this.p.target === 'number') return this.p.target
      return this.targetRes ? scalar(this.targetRes, this.p.targetField) : null
    },
    status() { return statusOf(this.v, this.p.thresholds) },
    color() { return { color: numColor(this.status) } },
    dotColor() { return this.status ? STATUS_COLORS[this.status] : null },
    achieve() { return this.tv ? this.v / this.tv : null },
    delta() {
      const c = this.p.compare
      if (c === undefined || c === null || c === 0 || this.v === null) return null
      const d = (this.v - c) / Math.abs(c)
      const good = this.p.lowerIsBetter ? d <= 0 : d >= 0
      return { text: (d >= 0 ? '+' : '') + (d * 100).toFixed(1) + '%', up: d >= 0, good, flat: Math.abs(d) < 0.0005 }
    },
    trendPts() {
      if (!this.p.trend || !this.res) return null
      return rowsOf(this.res).map(r => r[this.p.trend]).filter(v => v !== null && v !== undefined)
    }
  },
  template: `
  <div class="fb-kpi" v-if="v!==null && v!==undefined">
    <div class="value" :style="color">
      <i class="dot" v-if="dotColor" :style="{background: dotColor}"></i>{{ fmtValue(v, p.format, {decimals:p.decimals, wan:p.wan}) }}<span class="unit" v-if="p.unit">{{ p.unit }}</span>
    </div>
    <div class="sub">
      <span v-if="tv!==null && tv!==undefined">目标 {{ fmtValue(tv, p.format, {decimals:p.decimals}) }}</span>
      <span v-if="achieve!==null" class="fb-trend" :class="achieve>=1?'up':'down'">达成 {{ fmtPercent(achieve) }}</span>
      <span v-if="delta" class="fb-trend" :class="delta.flat?'flat':(delta.good?'up':'down')">
        <Icon :name="delta.up?'arrow-up':'arrow-down'" :size="11" />{{ delta.text }}</span>
      <span v-if="delta">较上期</span>
      <Spark v-if="trendPts && trendPts.length>1" :pts="trendPts" :color="dotColor || 'var(--fb-accent)'" />
    </div>
  </div>
  <NoData v-else />`
}

// ---------- KPI 组 ----------
const KpiGroupWidget = {
  name: 'KpiGroupWidget', mixins: [num],
  components: { NoData },
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    items() {
      const list = this.p.items || []
      const rows = rowsOf(this.res)
      return list.map(it => {
        const v = rows.length ? rows[0][it.field ?? it.value] : null
        const st = statusOf(v, it.thresholds)
        return { ...it, v, st }
      })
    }
  },
  methods: { numColor },
  template: `
  <div class="fb-kpi-group" v-if="items.length">
    <div class="item" v-for="it in items" :key="it.label||it.field||it.value">
      <div class="label"><i class="fb-dot" v-if="it.st" :class="it.st"></i>{{ it.label || it.field || it.value }}</div>
      <div class="v" :style="{color: numColor(it.st)}">
        {{ fmtValue(it.v, it.format, {decimals:it.decimals, wan:it.wan}) }}<span class="unit" v-if="it.unit">{{ it.unit }}</span>
      </div>
      <div class="tg" v-if="it.target!==undefined">目标 {{ fmtValue(it.target, it.format) }}</div>
    </div>
  </div>
  <NoData v-else />`
}

// ---------- 进度 ----------
const ProgressWidget = {
  name: 'ProgressWidget', mixins: [num],
  components: { NoData },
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
    pct(it) { const t = it.target || 100; return clamp((it.value || 0) / t * 100, 0, 100) },
    fillColor(it) {
      const c = statusColor(it.target ? it.value / it.target : it.value, it.thresholds || this.p.thresholds, null)
      return c || 'var(--fb-accent)'
    },
    valText(it) {
      const f = it.format || this.p.format
      if (f === 'percent' || (it.target === 1 && !f)) return fmtPercent(it.value, 0)
      return fmtValue(it.value, f, { decimals: it.decimals }) + (it.unit || this.p.unit || '')
    }
  },
  template: `
  <div class="fb-progress-list" v-if="items.length">
    <div class="fb-progress-row" v-for="(it,i) in items" :key="i">
      <div class="lbl"><span class="nm">{{ it.label }}</span>
        <span class="vv num">{{ valText(it) }}<template v-if="it.target && it.target!==1 && (it.format||p.format)!=='percent'"> / {{ fmtValue(it.target, it.format||p.format) }}</template></span></div>
      <div class="fb-progress-track"><div class="fb-progress-fill" :style="{width:pct(it)+'%',background:fillColor(it)}"></div></div>
    </div>
  </div>
  <NoData v-else />`
}

// ---------- 通用 ECharts 控件 ----------
function chartWidget(type) {
  return {
    name: type + '-widget', mixins: [num],
    components: { EChart, NoData },
    props: { widget: Object, data: Object, theme: String },
    computed: {
      p() { return this.widget.props || {} },
      built() {
        const res = resultOf(this.data, this.p.query || 'main')
        if (!res || !(rowsOf(res).length || (res.meta && res.meta.subgroups))) return { option: null }
        try { return { option: buildOption(type, res, this.p, this.theme) } } catch (e) { return { option: null, error: e } }
      }
    },
    template: `<EChart v-if="built.option" :option="built.option" :theme="theme"/>
      <NoData v-else-if="built.error" icon="alert" :text="'图表配置有误：' + built.error.message" /><NoData v-else />`
  }
}

// ---------- 表格 ----------
// 状态胶囊：按文本语义映射到 run/warn/alarm/stop/info
const PILL_RULES = [
  ['alarm', /^(严重|高危|紧急|阻塞|失败|超限|异常|报警|延期|逾期|超期|致命|P0|P1|高|critical|blocker|high|delayed|overdue|failed|alarm)$|延期|逾期|超期|阻塞/i],
  ['warn', /^(中|一般|预警|警告|有风险|风险|待处理|待办|P2|medium|warn|warning|risk|pending)$|风险|预警/i],
  ['run', /^(完成|已完成|正常|已关闭|关闭|通过|达标|已交付|已解决|已修复|运行|良好|低风险|done|ok|pass|passed|closed|resolved|complete|completed|normal|run|running)$|完成|已关闭|已解决|已交付/i],
  ['info', /进行中|处理中|开发中|测试中|验证中|评审中|in.?progress|doing|active|open|ongoing/i],
  ['stop', /^(未开始|计划中|计划|低|停机|暂停|搁置|取消|已取消|无|todo|low|stop|hold|planned|cancel|cancelled|none)$/i]
]
export function pillStatus(v, map, fallback = 'stop') {
  if (v === null || v === undefined || v === '') return null
  const s = String(v)
  if (map && typeof map === 'object' && map[s]) return map[s]
  if (map === true || map === undefined) { /* 走默认规则 */ }
  for (const [st, re] of PILL_RULES) if (re.test(s)) return st
  return fallback
}

export function isRawRowsWidget(w) {
  const q = w && w.query
  return !!(w && w.type === 'table' && q && q.rows && !(q.dimensions && q.dimensions.length) && !(q.measures && q.measures.length) && !(q.post && q.post.length))
}

const TableWidget = {
  name: 'TableWidget', mixins: [num],
  components: { Icon, NoData },
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ page: 1, sortKey: null, sortDir: 1 }),
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, 'main') },
    srcRows() { return rowsOf(this.res) },
    cols() {
      const resCols = this.res ? this.res.columns || [] : []
      const titles = {}
      for (const c of resCols) titles[colKey(c)] = colTitle(c)
      let cols
      // 列定义既接受 field 也接受 key；标题缺省时取查询结果列标题
      if (this.p.columns && this.p.columns.length) cols = this.p.columns.map(c => { const f = c.field || c.key; return { ...c, field: f, title: c.title || titles[f] || f } })
      else cols = resCols.map(c => ({ field: colKey(c), title: colTitle(c), format: c.format }))
      const first = this.srcRows[0] || {}
      return cols.map(c => ({ ...c, numeric: c.format === 'string' ? false : (c.align ? c.align === 'right' : typeof first[c.field] === 'number') }))
    },
    rows() {
      let r = this.srcRows
      if (this.sortKey) {
        const k = this.sortKey, d = this.sortDir
        r = [...r].sort((a, b) => {
          const x = a[k], y = b[k]
          if (x === y) return 0
          if (x === null || x === undefined || x === '') return 1
          if (y === null || y === undefined || y === '') return -1
          return (x > y ? 1 : -1) * d
        })
      }
      return r
    },
    pageSize() { return this.p.pageSize || 20 },
    pages() { return Math.ceil(this.rows.length / this.pageSize) || 1 },
    pageRows() { return this.rows.slice((this.page - 1) * this.pageSize, this.page * this.pageSize) },
    totalRow() {
      if (!this.p.showTotal) return null
      const t = {}
      for (const c of this.cols) {
        const vals = this.rows.map(r => r[c.field])
        t[c.field] = c.numeric && vals.every(v => v === null || v === undefined || typeof v === 'number') ? vals.reduce((a, b) => a + (b || 0), 0) : ''
      }
      return t
    }
  },
  watch: { srcRows() { if (this.page > this.pages) this.page = this.pages } },
  methods: {
    clickCol(c) {
      if (this.p.sortable === false) return
      if (this.sortKey === c.field) { if (this.sortDir === 1) this.sortDir = -1; else { this.sortKey = null; this.sortDir = 1 } }
      else { this.sortKey = c.field; this.sortDir = 1 }
    },
    cellStyle(c, r) {
      const st = statusOf(r[c.field], c.thresholds)
      return st ? { color: STATUS_COLORS[st], fontWeight: 600 } : {}
    },
    pill(c, v) { return (c.pill || c.statusMap) ? pillStatus(v, c.statusMap) : null },
    disp(c, v) { return (v === null || v === undefined || v === '') ? '—' : fmtValue(v, c.format, { decimals: c.decimals }) }
  },
  template: `
  <div class="fb-inline-edit" v-if="cols.length">
    <div class="fb-table-wrap">
      <table class="fb-table">
        <thead><tr>
          <th v-for="c in cols" :key="c.field" :class="{sortable:p.sortable!==false, num:c.numeric}" :style="{width:c.width?c.width+'px':''}" @click="clickCol(c)">
            {{ c.title || c.field }}<span class="sort" v-if="sortKey===c.field"><Icon :name="sortDir>0?'arrow-up':'arrow-down'" :size="12" /></span>
          </th>
        </tr></thead>
        <tbody>
          <tr v-if="totalRow" class="total"><td v-for="(c,i) in cols" :key="c.field" :class="{num:c.numeric}">
            {{ i===0 ? '合计' : (totalRow[c.field]==='' ? '' : fmtValue(totalRow[c.field], c.format)) }}</td></tr>
          <tr v-for="(r,i) in pageRows" :key="i">
            <td v-for="c in cols" :key="c.field" :class="{num:c.numeric}" :style="cellStyle(c,r)">
              <span v-if="pill(c, r[c.field])" class="fb-tag dot" :class="pill(c, r[c.field])">{{ r[c.field] }}</span>
              <template v-else>{{ disp(c, r[c.field]) }}</template></td>
          </tr>
          <tr v-if="!pageRows.length"><td :colspan="cols.length||1" class="empty">暂无数据</td></tr>
        </tbody>
      </table>
    </div>
    <div class="fb-row" style="justify-content:flex-end" v-if="pages>1">
      <span class="fb-muted">共 {{ rows.length }} 行</span>
      <button class="fb-iconbtn small" aria-label="上一页" :disabled="page<=1" @click="page--"><Icon name="chevron-left" :size="14" /></button>
      <span class="fb-muted num">{{ page }} / {{ pages }}</span>
      <button class="fb-iconbtn small" aria-label="下一页" :disabled="page>=pages" @click="page++"><Icon name="chevron-right" :size="14" /></button>
    </div>
  </div>
  <NoData v-else />`
}

// ---------- 排行榜 ----------
const RankListWidget = {
  name: 'RankListWidget', mixins: [num],
  components: { NoData },
  props: { widget: Object, data: Object, theme: String },
  computed: {
    p() { return this.widget.props || {} },
    items() {
      const rows = rowsOf(resultOf(this.data, 'main'))
      const arr = rows.map(r => ({ name: r[this.p.name], value: Number(r[this.p.value]) || 0 }))
      arr.sort((a, b) => b.value - a.value)
      return arr.slice(0, this.p.topN || this.p.top || 10)
    },
    max() { return Math.max(...this.items.map(i => i.value), 1) }
  },
  template: `
  <div class="fb-rank" v-if="items.length">
    <div class="fb-rank-row" v-for="(it,i) in items" :key="i">
      <span class="no" :class="{top:i<3}">{{ i+1 }}</span>
      <span class="name" :title="it.name">{{ it.name }}</span>
      <span class="bar"><i :style="{width:(it.value/max*100)+'%',background:statusColor(it.value,p.thresholds,'var(--fb-accent)')}"></i></span>
      <span class="v">{{ fmtValue(it.value, p.format, {decimals:p.decimals}) }}{{ p.unit||'' }}</span>
    </div>
  </div>
  <NoData v-else />`
}

// ---------- 面板容器 ----------
const PanelWidget = {
  name: 'PanelWidget',
  components: { NoData },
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
  <div style="flex:1;overflow:auto;display:flex;flex-direction:column;gap:8px;min-height:0">
    <NoData v-if="!children.length" icon="layers" text="空面板：在编辑模式或管理端添加子控件" />
    <div v-for="w in children" :key="w.id" class="fb-card" style="padding:10px 12px;min-height:80px;display:flex;flex-direction:column" :style="w.type==='multi-table'?{flex:'1 0 260px'}:{}">
      <div class="fb-muted" style="margin-bottom:4px">{{ w.title }}</div>
      <component :is="compOf(w.type)" :widget="w" :data="dataOf(w)" :theme="theme" style="flex:1;min-height:0"/>
    </div>
  </div>`
}

// ---------- 文本（受限 Markdown：renderMarkdown 先整体转义 HTML，仅输出白名单标签） ----------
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
  components: { Icon },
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
  methods: { fmtTime },
  setup() { return { state } },
  template: `
  <div style="flex:1;display:flex;align-items:center;gap:20px;font-size:14px;flex-wrap:wrap">
    <span v-if="p.showShift!==false && shift" class="fb-tag info">当前班次 {{ shift }}</span>
    <span v-if="p.showClock!==false" class="num" style="font-size:22px;font-weight:600">{{ clock }}</span>
    <span v-if="p.showUpdated!==false" class="fb-muted">数据更新于 {{ state.updatedAt ? fmtTime(state.updatedAt) : '—' }}</span>
  </div>`
}

// ---------- 页面筛选栏（控件形式）----------
const FilterBarWidget = {
  name: 'FilterBarWidget',
  components: { FilterField },
  props: { widget: Object, data: Object, theme: String },
  inject: { fbFilters: { default: null } },
  emits: ['filter'],
  computed: {
    defs() { return (state.page && state.page.filters) || [] },
    filters() { return this.fbFilters ? this.fbFilters() : {} }
  },
  template: `
  <div class="fb-filters" style="margin:0;border:none;padding:2px 0;background:transparent" v-if="defs.length">
    <div class="f" v-for="f in defs" :key="f.key">
      <span class="lbl">{{ f.title || f.key }}</span>
      <FilterField :def="f" :modelValue="filters[f.key]" @change="v=>$emit('filter', f.key, v)" />
    </div>
  </div>
  <div class="fb-widget-state" v-else>本页未定义筛选器</div>`
}

// ---------- 占位 ----------
const PlaceholderWidget = {
  name: 'PlaceholderWidget',
  components: { NoData },
  props: { widget: Object },
  computed: { label() { return (this.widget.type || '') + ' 控件将在后续版本支持' } },
  template: '<NoData icon="info" :text="label" />'
}

// ---------- 自定义控件 ----------
// 说明：自定义控件是与看板同源、由工程作者提供的受信代码（/custom/<name>.js），浏览器内无法做强沙箱。
// 这里做的防护：名称白名单（防路径穿越）、模板禁止 v-html / script / 内联事件属性（防数据注入 XSS）、
// CSS 禁止 @import 与外链 url()、setup/渲染异常由错误边界隔离、全局 FB 对象冻结。
const customCache = new Map() // name -> Promise<component>
const injectedCss = new Set()
const CUSTOM_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

function scopeCss(css, cls) {
  let src = String(css || '')
  src = src.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*(['"]?)\s*(?:https?:)?\/\/[^)]*\)/gi, 'none')
  // 简化作用域：每条规则选择器前加根类名（不处理 @media 内嵌规则）
  return src.replace(/(^|\})\s*([^{}@]+)\s*\{/g, (m, sep, sel) => {
    const scoped = sel.split(',').map(s => s.trim()).filter(Boolean).map(s => s.startsWith('.' + cls) ? s : `.${cls} ` + s).join(',')
    return sep + ' ' + scoped + '{'
  })
}
function unsafeTemplate(t) {
  return /v-html|<script|javascript:|\son[a-z]+\s*=/i.test(String(t || ''))
}

export function loadCustomComponent(name) {
  if (!CUSTOM_NAME.test(String(name || ''))) return Promise.reject(new Error('控件名称不合法'))
  if (customCache.has(name)) return customCache.get(name)
  const p = import(/* @vite-ignore */ `/custom/${name}.js`).then(mod => {
    const def = mod.default
    if (!def || !def.template) throw new Error('缺少 template')
    if (unsafeTemplate(def.template)) throw new Error('模板包含被禁止的内容（v-html / script / 内联事件）')
    const cls = 'fbc-' + name
    if (def.css && !injectedCss.has(name)) {
      const style = document.createElement('style')
      style.textContent = scopeCss(def.css, cls)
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
    // 错误边界包装 + 尺寸注入（markRaw：组件定义不应被 Vue 响应式代理）
    return markRaw({
      name: 'CustomWrap-' + name,
      components: { Inner: inner },
      props: { widget: Object, data: Object, theme: String },
      data: () => ({ err: null, size: { width: 0, height: 0 } }),
      errorCaptured(e) { this.err = e; return false },
      mounted() {
        this._ro = observeResize(this.$refs.box, () => {
          const el = this.$refs.box
          if (el) this.size = { width: el.clientWidth, height: el.clientHeight }
        })
      },
      beforeUnmount() { this._ro && this._ro.disconnect() },
      computed: {
        res() { return resultOf(this.data, (this.widget.props || {}).query || 'main') },
        p() { return this.widget.props || {} },
        cls() { return cls }
      },
      template: `
      <div ref="box" style="flex:1;min-height:0;display:flex;flex-direction:column" :class="cls">
        <div v-if="err" class="fb-widget-state error">自定义控件运行异常：{{ err.message }}</div>
        <Inner v-else :data="res||{columns:[],rows:[]}" :props="p" :size="size" :theme="theme"/>
      </div>`
    })
  })
  customCache.set(name, p)
  p.catch(() => customCache.delete(name)) // 失败不缓存，允许刷新后重试
  return p
}

const CustomWidget = {
  name: 'CustomWidget',
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ comp: null, failed: null }),
  created() {
    const w = this.widget
    const name = w.customName || String(w.type || '').replace(/^custom:/, '') || (w.props || {}).component
    let alive = true
    this._stop = () => { alive = false }
    loadCustomComponent(name).then(c => { if (alive) this.comp = c }).catch(e => { if (alive) this.failed = e })
  },
  beforeUnmount() { this._stop && this._stop() },
  template: `
  <div v-if="failed" class="fb-widget-state error"><span class="ic"><Icon name="alert" :size="18" /></span>自定义控件加载失败（/custom/{{ widget.customName || widget.type }}）<span class="fb-muted">{{ failed.message }}</span></div>
  <div v-else-if="!comp" class="fb-widget-state"><span class="fb-loading"><i></i><i></i><i></i></span></div>
  <component v-else :is="comp" :widget="widget" :data="data" :theme="theme"/>`,
  components: { Icon }
}

// ---------- 注册表 ----------
export const builtinTypes = {
  'kpi': { title: '指标卡', desc: '单个核心数字，支持目标、环比、趋势线', comp: KpiWidget },
  'kpi-group': { title: '指标组', desc: '一行多个指标并排展示', comp: KpiGroupWidget },
  'gauge': { title: '仪表盘', desc: '比率类指标，按阈值着色', comp: chartWidget('gauge') },
  'progress': { title: '进度条', desc: '多项目完成进度对比', comp: ProgressWidget },
  'line': { title: '折线/面积图', desc: '时间趋势，可叠加目标线', comp: chartWidget('line') },
  'bar': { title: '柱状/条形图', desc: '分类对比，可堆叠、可横向', comp: chartWidget('bar') },
  'combo': { title: '柱线组合图', desc: '柱表示数量，线表示比率', comp: chartWidget('combo') },
  'pie': { title: '饼图/环形图', desc: '占比分布，最多 6 类', comp: chartWidget('pie') },
  'pareto': { title: '柏拉图', desc: '主要原因排序与累计占比', comp: chartWidget('pareto') },
  'spc': { title: 'SPC 控制图', desc: '均值与控制限，超限标红', comp: chartWidget('spc') },
  'heatmap': { title: '热力图', desc: '两个维度交叉的强度分布', comp: chartWidget('heatmap') },
  'radar': { title: '雷达图', desc: '多维度能力对比，每个系列一条轮廓', comp: chartWidget('radar') },
  'gantt': { title: '甘特图', desc: '项目排期：计划/实际、进度、延期预警', comp: GanttWidget },
  'table': { title: '数据表', desc: '明细或汇总表，支持排序与状态胶囊', comp: TableWidget },
  'multi-table': { title: '多维表格', desc: '自定义列、筛选、排序与树形视图', comp: MultiTable(pillStatus) },
  'rank-list': { title: '排行榜', desc: '按数值排序的榜单', comp: RankListWidget },
  'panel': { title: '面板容器', desc: '把多个小控件组合在一个卡片里', comp: PanelWidget },
  'text': { title: '文本说明', desc: '支持受限 Markdown 的说明文字', comp: TextWidget },
  'header-info': { title: '班次信息条', desc: '当前班次、时钟与更新时间', comp: HeaderInfoWidget },
  'filter-bar': { title: '筛选栏', desc: '把页面筛选器放进控件区域', comp: FilterBarWidget }
}
const P2_TYPES = ['histogram', 'scatter', 'status-timeline', 'pivot', 'andon-grid', 'image']

export function widgetTitle(type) {
  if (builtinTypes[type]) return builtinTypes[type].title
  if (type && type.startsWith('custom:')) return '自定义：' + type.slice(7)
  if (P2_TYPES.includes(type)) return type + '（后续版本）'
  return type
}
export function widgetDesc(type) { return builtinTypes[type] ? builtinTypes[type].desc : '' }
export function widgetIcon(type) { return widgetIconName(type) }
export function resolveWidget(type) {
  if (builtinTypes[type]) return builtinTypes[type].comp
  if (type && type.startsWith('custom:')) return CustomWidget
  if (!P2_TYPES.includes(type)) return CustomWidget // 未知类型尝试自定义控件
  return PlaceholderWidget
}
export function listWidgetTypes(serverTypes) {
  const list = Object.entries(builtinTypes).map(([type, v]) => ({ type, title: v.title, desc: v.desc, builtin: true }))
  for (const t of serverTypes || []) {
    if (!builtinTypes[t.type] && !P2_TYPES.includes(t.type)) list.push({ ...t, desc: t.desc || '自定义控件', custom: true })
  }
  return list
}
