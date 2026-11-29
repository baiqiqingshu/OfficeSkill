// 甘特图控件（SVG 自绘）：项目排期，今日线 / 延期标红 / 进度填充 / 分组折叠 / 缩放 / 横向滚动
// props: {name,start,end,group?,progress?,status?,actualStart?,actualEnd?}；查询为行模式（rows）
import { Icon } from './icons.js'
import { resultOf, rowsOf } from './options.js'
import { parseDate, toISODate, addDays, daysBetween, clamp, fmtNumber, isElement, observeResize } from './util.js'

const ROW_H = 36
const HEAD_H = 52
const LABEL_W = 200
const STATE_LABEL = { todo: '未开始', doing: '进行中', done: '已完成', delayed: '延期', risk: '有风险' }
const STATE_COLOR = { todo: 'var(--fb-status-stop)', doing: 'var(--fb-accent)', done: 'var(--fb-status-run)', delayed: 'var(--fb-status-alarm)', risk: 'var(--fb-status-warn)' }

function normProgress(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (Number.isNaN(n)) return null
  return clamp(n > 1 ? n / 100 : n, 0, 1)
}
function classify(it, todayD) {
  const st = String(it.status || '').toLowerCase()
  const done = /完成|done|complete|closed|已交付|关闭/.test(st) || (it.progress !== null && it.progress >= 1)
  const lateWord = /延期|延误|逾期|超期|delay|overdue|late/.test(st)
  let delay = 0
  if (it.ae) delay = Math.max(0, daysBetween(it.e, it.ae))
  else if (!done && it.e < todayD) delay = daysBetween(it.e, todayD)
  if (delay > 0 || lateWord) return { state: 'delayed', delay, done }
  if (done) return { state: 'done', delay: 0, done: true }
  if (/风险|预警|risk|warn/.test(st)) return { state: 'risk', delay: 0, done: false }
  if ((it.progress || 0) > 0 || it.as || /进行|doing|active|progress|running/.test(st)) return { state: 'doing', delay: 0, done: false }
  return { state: 'todo', delay: 0, done: false }
}
function textWidth(s) { let w = 0; for (const ch of String(s)) w += ch.charCodeAt(0) > 255 ? 12 : 6.6; return w }
function truncate(s, maxW) {
  s = String(s ?? '')
  if (textWidth(s) <= maxW) return s
  let out = ''
  for (const ch of s) { if (textWidth(out + ch + '…') > maxW) break; out += ch }
  return out + '…'
}

export const GanttWidget = {
  name: 'GanttWidget',
  components: { Icon },
  props: { widget: Object, data: Object, theme: String },
  data: () => ({ cw: 900, ch: 360, zoom: 1, scrollTop: 0, collapsed: {}, tip: null }),
  setup() { return { ROW_H, HEAD_H, LABEL_W, STATE_LABEL, STATE_COLOR } },
  computed: {
    p() { return this.widget.props || {} },
    res() { return resultOf(this.data, this.p.query || 'main') },
    today() { return toISODate(new Date()) },
    parsed() {
      const p = this.p
      const out = []
      let bad = 0
      for (const r of rowsOf(this.res)) {
        let s = parseDate(r[p.start]), e = parseDate(r[p.end])
        if (!s && !e) { bad++; continue }
        if (!s) s = e
        if (!e) e = s
        if (e < s) [s, e] = [e, s]
        const as = p.actualStart ? parseDate(r[p.actualStart]) : null
        const ae = p.actualEnd ? parseDate(r[p.actualEnd]) : null
        const it = {
          name: r[p.name] ?? '', group: p.group ? String(r[p.group] ?? '') : '',
          s, e, as, ae,
          progress: p.progress ? normProgress(r[p.progress]) : null,
          status: p.status ? r[p.status] : ''
        }
        Object.assign(it, classify(it, parseDate(this.today)))
        out.push(it)
      }
      return { items: out, bad }
    },
    items() { return this.parsed.items },
    // 时间范围
    range() {
      const items = this.items
      const todayD = parseDate(this.today)
      if (!items.length) return { min: addDays(todayD, -7), max: addDays(todayD, 30), days: 38 }
      let min = items[0].s, max = items[0].e
      for (const it of items) {
        for (const d of [it.s, it.as]) if (d && d < min) min = d
        for (const d of [it.e, it.ae]) if (d && d > max) max = d
      }
      if (todayD < min) min = todayD
      if (todayD > max) max = todayD
      min = addDays(min, -3); max = addDays(max, 5)
      return { min, max, days: daysBetween(min, max) + 1 }
    },
    fit() { return clamp((this.cw - LABEL_W - 4) / this.range.days, 1.5, 44) },
    ppd() { return clamp(this.fit * this.zoom, 1, 80) },
    W() { return Math.ceil(this.range.days * this.ppd) },
    rows() {
      const groups = new Map()
      const hasGroup = this.items.some(i => i.group)
      for (const it of this.items) {
        const g = hasGroup ? (it.group || '未分组') : ''
        if (!groups.has(g)) groups.set(g, [])
        groups.get(g).push(it)
      }
      const list = []
      for (const [g, arr] of groups) {
        arr.sort((a, b) => a.s - b.s || a.e - b.e)
        if (hasGroup) list.push({ type: 'group', name: g, count: arr.length, collapsed: !!this.collapsed[g] })
        if (!(hasGroup && this.collapsed[g])) for (const it of arr) list.push({ type: 'task', it })
      }
      return list.map((r, i) => ({ ...r, y: HEAD_H + i * ROW_H, i }))
    },
    H() { return HEAD_H + this.rows.length * ROW_H + 6 },
    visible() {
      const a = Math.max(0, Math.floor((this.scrollTop - HEAD_H) / ROW_H) - 6)
      const b = Math.ceil((this.scrollTop + this.ch) / ROW_H) + 6
      return this.rows.slice(a, b)
    },
    months() {
      const out = []
      const { min, days } = this.range
      let d = new Date(min.getFullYear(), min.getMonth(), 1)
      const end = addDays(min, days)
      while (d < end) {
        const next = new Date(d.getFullYear(), d.getMonth() + 1, 1)
        const x0 = Math.max(0, daysBetween(min, d)) * this.ppd
        const x1 = Math.min(days, daysBetween(min, next)) * this.ppd
        out.push({ x: x0, w: x1 - x0, label: this.ppd >= 3 ? `${d.getFullYear()}年${d.getMonth() + 1}月` : `${d.getMonth() + 1}月`, key: d.getTime() })
        d = next
      }
      return out
    },
    ticks() {
      const { min, days } = this.range
      const out = []
      const ppd = this.ppd
      if (ppd >= 18) {
        for (let i = 0; i < days; i++) {
          const d = addDays(min, i)
          out.push({ x: i * ppd, label: String(d.getDate()), weekend: d.getDay() === 0 || d.getDay() === 6, key: i, w: ppd })
        }
      } else if (ppd >= 5) {
        for (let i = 0; i < days; i++) {
          const d = addDays(min, i)
          if (d.getDay() === 1) out.push({ x: i * ppd, label: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, key: i, w: ppd * 7 })
        }
      }
      return out
    },
    todayX() {
      const d = parseDate(this.today)
      return (daysBetween(this.range.min, d) + 0.5) * this.ppd
    },
    todayVisible() { const d = parseDate(this.today); return d >= this.range.min && d <= addDays(this.range.min, this.range.days) },
    legend() {
      const used = new Set(this.items.map(i => i.state))
      return ['todo', 'doing', 'done', 'risk', 'delayed'].filter(k => used.has(k))
    },
    summary() {
      const n = this.items.length
      const late = this.items.filter(i => i.state === 'delayed').length
      return { n, late }
    }
  },
  mounted() {
    this.attachResize()
    this.$nextTick(() => this.toToday(true))
  },
  beforeUnmount() {
    if (this._ro) { this._ro.disconnect(); this._ro = null }
    this._observed = null
    cancelAnimationFrame(this._raf)
  },
  watch: {
    // 滚动容器在“暂无数据”与“有数据”之间条件切换，ref 会在数据到达后才出现；
    // 每次渲染后重新挂接，既不能 observe(undefined)，也不能漏掉后来出现的容器。
    items() { this.$nextTick(() => this.attachResize()) }
  },
  methods: {
    attachResize() {
      const el = this.$refs.scroll
      if (this._observed && this._observed !== el) {
        if (this._ro) { this._ro.disconnect(); this._ro = null }
        this._observed = null
      }
      if (!isElement(el) || this._observed === el) return
      this._ro = observeResize(el, () => {
        const cur = this.$refs.scroll
        if (cur) { this.cw = cur.clientWidth; this.ch = cur.clientHeight }
      })
      if (this._ro) {
        this._observed = el
        this.cw = el.clientWidth
        this.ch = el.clientHeight
      }
    },
    onScroll() {
      cancelAnimationFrame(this._raf)
      this._raf = requestAnimationFrame(() => { const el = this.$refs.scroll; if (el) this.scrollTop = el.scrollTop })
    },
    zoomBy(f) { this.zoom = clamp(this.zoom * f, 0.4, 10); this.tip = null },
    zoomFit() { this.zoom = 1; this.$nextTick(() => { if (this.$refs.scroll) this.$refs.scroll.scrollLeft = 0 }) },
    toToday(soft) {
      const el = this.$refs.scroll
      if (!el || !this.todayVisible) return
      // 仅当图表比容器宽（需要横向滚动）时才滚到今日附近
      if (this.W + LABEL_W > el.clientWidth) el.scrollLeft = Math.max(0, this.todayX - (el.clientWidth - LABEL_W) / 2)
      else if (!soft) el.scrollLeft = 0
    },
    toggle(g) { this.collapsed = { ...this.collapsed, [g]: !this.collapsed[g] } },
    xOf(d) { return daysBetween(this.range.min, d) * this.ppd },
    barOf(it) {
      const x = this.xOf(it.s)
      const w = Math.max((daysBetween(it.s, it.e) + 1) * this.ppd, 5)
      const hasActual = !!(it.as || it.ae) && this.p.showActual !== false
      const pct = it.progress === null ? (it.done ? 1 : 0) : it.progress
      let actual = null
      if (hasActual) {
        const as = it.as || it.s
        const ae = it.ae || (it.done ? it.e : parseDate(this.today))
        const ax = this.xOf(as), aw = Math.max((daysBetween(as, ae < as ? as : ae) + 1) * this.ppd, 4)
        actual = { x: ax, w: aw }
      }
      return { x, w, pct, actual, hasActual }
    },
    trunc(s, maxW) { return truncate(s, maxW) },
    showTip(e, it) {
      const box = this.$refs.wrap.getBoundingClientRect()
      this.tip = { x: Math.min(e.clientX - box.left + 14, box.width - 250), y: Math.max(4, e.clientY - box.top + 14), it }
    },
    fmtD(d) { return d ? toISODate(d) : '—' },
    fmtPct(v) { return v === null ? '—' : fmtNumber(v * 100, { decimals: 0 }) + '%' }
  },
  template: `
  <div class="fb-gantt" ref="wrap" @mouseleave="tip=null">
    <div class="fb-gantt-tools">
      <span class="fb-legend">
        <span v-for="k in legend" :key="k"><i :style="{background: STATE_COLOR[k]}"></i>{{ STATE_LABEL[k] }}</span>
        <span v-if="todayVisible"><i style="background:transparent;border-top:2px dashed var(--fb-status-alarm);border-radius:0;height:0;width:12px"></i>今日</span>
      </span>
      <span class="fb-muted" v-if="summary.n">共 {{ summary.n }} 项<template v-if="summary.late">，延期 <b class="fb-danger-text">{{ summary.late }}</b> 项</template></span>
      <span class="fb-muted" v-if="parsed.bad">（{{ parsed.bad }} 行日期无效已忽略）</span>
      <span style="flex:1"></span>
      <button class="fb-iconbtn small" v-tip="'缩小'" @click="zoomBy(0.8)"><Icon name="minus" :size="14" /></button>
      <button class="fb-iconbtn small" v-tip="'放大'" @click="zoomBy(1.25)"><Icon name="plus" :size="14" /></button>
      <button class="fb-btn small text" @click="zoomFit">适应宽度</button>
      <button class="fb-btn small text" v-if="todayVisible" @click="toToday(false)">回到今日</button>
    </div>
    <div v-if="!items.length" class="fb-widget-state"><span class="ic"><Icon name="w-gantt" :size="18" /></span>暂无排期数据</div>
    <div v-else class="fb-gantt-scroll" ref="scroll" @scroll.passive="onScroll">
      <div style="display:flex;width:max-content;min-width:100%">
        <svg class="g-left" :width="LABEL_W" :height="H" style="position:sticky;left:0;z-index:3;background:var(--fb-surface);flex-shrink:0">
          <rect :width="LABEL_W" :height="HEAD_H" class="g-head" />
          <text x="14" :y="HEAD_H/2+4" class="g-txt2">任务</text>
          <line :x1="LABEL_W-.5" y1="0" :x2="LABEL_W-.5" :y2="H" class="g-grid" />
          <g v-for="r in visible" :key="r.i">
            <rect v-if="r.i%2===1" x="0" :y="r.y" :width="LABEL_W" :height="ROW_H" class="g-row-alt" />
            <g v-if="r.type==='group'" style="cursor:pointer" @click="toggle(r.name)">
              <rect x="0" :y="r.y" :width="LABEL_W" :height="ROW_H" fill="transparent" />
              <path :d="r.collapsed ? 'M12 '+(r.y+12)+' l5 6 l-5 6' : 'M10 '+(r.y+14)+' l6 5 l6 -5'" fill="none" stroke="var(--fb-text-2)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              <text x="30" :y="r.y+ROW_H/2+4" class="g-txt g-group">{{ trunc(r.name, LABEL_W-70) }}</text>
              <text :x="LABEL_W-14" :y="r.y+ROW_H/2+4" text-anchor="end" class="g-txt2">{{ r.count }}</text>
            </g>
            <g v-else>
              <text :x="items.some(i=>i.group) ? 30 : 14" :y="r.y+ROW_H/2+4" class="g-txt"><title>{{ r.it.name }}</title>{{ trunc(r.it.name, LABEL_W-(items.some(i=>i.group)?46:30)) }}</text>
            </g>
          </g>
        </svg>
        <svg class="g-right" :width="W" :height="H" style="flex-shrink:0">
          <rect :width="W" :height="HEAD_H" class="g-head" />
          <g v-for="m in months" :key="m.key">
            <line :x1="m.x" y1="0" :x2="m.x" :y2="H" class="g-grid" />
            <text :x="m.x+8" y="17" class="g-txt2" style="font-weight:600">{{ m.w > 40 ? m.label : '' }}</text>
          </g>
          <line x1="0" :y1="HEAD_H/2" :x2="W" :y2="HEAD_H/2" class="g-grid" />
          <line x1="0" :y1="HEAD_H" :x2="W" :y2="HEAD_H" class="g-grid" />
          <g v-for="t in ticks" :key="t.key">
            <rect v-if="t.weekend" :x="t.x" :y="HEAD_H" :width="t.w" :height="H-HEAD_H" fill="var(--fb-surface-2)" opacity=".7" />
            <line :x1="t.x" :y1="HEAD_H/2" :x2="t.x" :y2="H" class="g-grid" opacity=".6" />
            <text :x="t.x + (ppd>=18 ? t.w/2 : 4)" :text-anchor="ppd>=18?'middle':'start'" :y="HEAD_H/2+19" class="g-txt2">{{ t.label }}</text>
          </g>
          <g v-for="r in visible" :key="'r'+r.i">
            <rect v-if="r.i%2===1" x="0" :y="r.y" :width="W" :height="ROW_H" class="g-row-alt" />
            <rect v-if="r.type==='group'" x="0" :y="r.y" :width="W" :height="ROW_H" fill="var(--fb-hover)" opacity=".6" />
            <g v-else class="g-bar" @mousemove="showTip($event, r.it)" @mouseleave="tip=null">
              <template v-if="true">
                <rect :x="barOf(r.it).x" :y="r.y + (barOf(r.it).hasActual ? 6 : 9)" :width="barOf(r.it).w" :height="barOf(r.it).hasActual ? 14 : 18" rx="5"
                      :style="{fill: STATE_COLOR[r.it.state], opacity: .24}" />
                <rect v-if="barOf(r.it).pct>0" :x="barOf(r.it).x" :y="r.y + (barOf(r.it).hasActual ? 6 : 9)" :width="Math.max(barOf(r.it).w*barOf(r.it).pct, 4)" :height="barOf(r.it).hasActual ? 14 : 18" rx="5"
                      :style="{fill: STATE_COLOR[r.it.state]}" />
                <rect v-else :x="barOf(r.it).x" :y="r.y + (barOf(r.it).hasActual ? 6 : 9)" :width="barOf(r.it).w" :height="barOf(r.it).hasActual ? 14 : 18" rx="5" fill="none"
                      :style="{stroke: STATE_COLOR[r.it.state]}" stroke-width="1.2" />
                <rect v-if="barOf(r.it).actual" :x="barOf(r.it).actual.x" :y="r.y + 23" :width="barOf(r.it).actual.w" height="5" rx="2.5"
                      :style="{fill: r.it.delay>0 ? 'var(--fb-status-alarm)' : 'var(--fb-text-2)'}" />
                <text :x="barOf(r.it).x + barOf(r.it).w + 8" :y="r.y + ROW_H/2 + 4" class="g-txt2">
                  <tspan v-if="r.it.progress!==null">{{ fmtPct(r.it.progress) }}</tspan>
                  <tspan v-if="r.it.delay>0" style="fill:var(--fb-status-alarm);font-weight:600" dx="6">延期 {{ r.it.delay }} 天</tspan>
                </text>
              </template>
            </g>
          </g>
          <g v-if="todayVisible">
            <line :x1="todayX" :y1="HEAD_H" :x2="todayX" :y2="H" class="g-today" />
            <rect :x="todayX-16" :y="HEAD_H/2+3" width="32" height="16" rx="8" style="fill:var(--fb-status-alarm)" />
            <text :x="todayX" :y="HEAD_H/2+15" text-anchor="middle" style="fill:#fff;font-size:11px;font-weight:600;font-family:var(--fb-font)">今天</text>
          </g>
        </svg>
      </div>
    </div>
    <div v-if="tip" class="fb-pop no-limit" style="position:absolute;pointer-events:none;min-width:200px;padding:10px 12px;visibility:visible;z-index:20" :style="{left:tip.x+'px', top:tip.y+'px'}">
      <div style="font-weight:600;margin-bottom:6px">{{ tip.it.name }}</div>
      <div class="fb-row" style="margin-bottom:4px"><span class="fb-tag dot" :style="{color: STATE_COLOR[tip.it.state]}">{{ STATE_LABEL[tip.it.state] }}</span>
        <span v-if="tip.it.delay>0" class="fb-danger-text">延期 {{ tip.it.delay }} 天</span></div>
      <div class="fb-muted">计划：{{ fmtD(tip.it.s) }} ~ {{ fmtD(tip.it.e) }}</div>
      <div class="fb-muted" v-if="tip.it.as || tip.it.ae">实际：{{ fmtD(tip.it.as) }} ~ {{ fmtD(tip.it.ae) }}</div>
      <div class="fb-muted" v-if="tip.it.progress!==null">进度：{{ fmtPct(tip.it.progress) }}</div>
      <div class="fb-muted" v-if="tip.it.group">分组：{{ tip.it.group }}</div>
    </div>
  </div>`
}
