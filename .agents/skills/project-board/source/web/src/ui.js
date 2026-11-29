// 自研 UI 基础组件库：浮层(FloatPanel)/下拉(Select)/多选/日期/菜单/对话框/抽屉/Toast/空状态/骨架/表单
import { toasts, dismissToast } from './store.js'
import { Icon } from './icons.js'
import { parseDate, toISODate, addDays, observeResize } from './util.js'

// ============ 浮层栈：Esc 只关闭最上层 ============
const layers = []
let escBound = false
function bindEsc() {
  if (escBound) return
  escBound = true
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !layers.length) return
    const top = layers[layers.length - 1]
    if (top && top.onEsc) { e.stopPropagation(); top.onEsc() }
  }, true)
}
const layerMixin = {
  mounted() { bindEsc(); layers.push(this) },
  beforeUnmount() { const i = layers.indexOf(this); if (i >= 0) layers.splice(i, 1) }
}

// 对话框打开期间保持焦点在对话框内，关闭后归还
const focusMixin = {
  mounted() {
    this._prevFocus = document.activeElement
    this.$nextTick(() => { const el = this.$refs.dlg; if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }) })
  },
  beforeUnmount() {
    const p = this._prevFocus
    if (p && p.focus && document.contains(p)) { try { p.focus({ preventScroll: true }) } catch (e) { /* ignore */ } }
  },
  methods: {
    onKey(e) {
      if (e.key !== 'Tab') return
      const root = this.$refs.dlg
      if (!root) return
      const list = [...root.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
        .filter(el => el.offsetParent !== null)
      if (!list.length) { e.preventDefault(); return }
      const first = list[0], last = list[list.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
  }
}

// ============ Toast ============
const TOAST_ICON = { ok: 'check-circle', error: 'x-circle', warn: 'alert', info: 'info' }
export const ToastHost = {
  components: { Icon },
  computed: { toasts: () => toasts },
  methods: { dismissToast, icon(t) { return TOAST_ICON[t.type] || 'info' } },
  template: `
  <div class="fb-toasts" role="status" aria-live="polite">
    <transition-group name="fb-fade">
      <div v-for="t in toasts" :key="t.id" class="fb-toast" :class="t.type">
        <Icon class="ico" :name="icon(t)" :size="18" />
        <span class="msg">{{ t.message }}</span>
        <button class="fb-iconbtn small" aria-label="关闭提示" @click="dismissToast(t.id)"><Icon name="close" :size="14" /></button>
      </div>
    </transition-group>
  </div>`
}

// ============ 对话框 / 抽屉 ============
export const Modal = {
  components: { Icon },
  mixins: [layerMixin, focusMixin],
  props: { title: String, width: String, top: Boolean },
  emits: ['close'],
  data: () => ({ mdown: false }),
  computed: { style() { return this.width ? { width: this.width, minWidth: this.width } : {} } },
  methods: {
    onEsc() { this.$emit('close') },
    onDown(e) { this.mdown = e.target === e.currentTarget },
    onUp(e) { if (this.mdown && e.target === e.currentTarget) this.$emit('close'); this.mdown = false }
  },
  template: `
  <Teleport to="body">
    <div class="fb-mask" :class="{top}" @mousedown="onDown" @mouseup="onUp">
      <div ref="dlg" class="fb-modal" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" :style="style" @keydown="onKey">
        <div class="fb-modal-head"><span>{{ title }}</span>
          <button class="fb-iconbtn" aria-label="关闭" @click="$emit('close')"><Icon name="close" :size="18" /></button></div>
        <div class="fb-modal-body"><slot/></div>
        <div class="fb-modal-foot" v-if="$slots.foot"><slot name="foot"/></div>
      </div>
    </div>
  </Teleport>`
}

export const Drawer = {
  components: { Icon },
  mixins: [layerMixin, focusMixin],
  props: { title: String, width: { type: String, default: '560px' } },
  emits: ['close'],
  methods: { onEsc() { this.$emit('close') } },
  template: `
  <Teleport to="body">
    <div class="fb-mask drawer-mask" @mousedown.self="$emit('close')"></div>
    <aside ref="dlg" class="fb-drawer" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" :style="{width}" @keydown="onKey">
      <div class="fb-drawer-head"><span>{{ title }}</span>
        <button class="fb-iconbtn" aria-label="关闭" @click="$emit('close')"><Icon name="close" :size="18" /></button></div>
      <div class="fb-drawer-body"><slot/></div>
      <div class="fb-drawer-foot" v-if="$slots.foot"><slot name="foot"/></div>
    </aside>
  </Teleport>`
}

// 破坏性操作确认：输入名称确认
export const ConfirmName = {
  props: { title: String, message: String, name: String, label: { type: String, default: '确认' } },
  emits: ['close', 'confirm'],
  components: { Modal },
  data: () => ({ input: '' }),
  computed: { ok() { return this.input.trim() === this.name } },
  template: `
  <Modal :title="title || '确认操作'" @close="$emit('close')">
    <p style="margin-top:0;line-height:1.7">{{ message }}</p>
    <p class="fb-muted">请输入 <b>{{ name }}</b> 以确认：</p>
    <input class="fb-input" style="width:100%" v-model="input" :placeholder="name" @keydown.enter="ok && $emit('confirm')" />
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn danger solid" :disabled="!ok" @click="$emit('confirm')">{{ label }}</button>
    </template>
  </Modal>`
}

// 轻量确认（无需输入）
export const Confirm = {
  props: { title: String, message: String, confirmText: { type: String, default: '确定' }, danger: Boolean, top: Boolean },
  emits: ['close', 'confirm'],
  components: { Modal },
  template: `
  <Modal :title="title || '确认操作'" width="420px" :top="top" @close="$emit('close')">
    <p style="margin:0;line-height:1.7">{{ message }}</p>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" :class="danger ? 'danger solid' : 'primary'" @click="$emit('confirm')">{{ confirmText }}</button>
    </template>
  </Modal>`
}

// ============ 浮层面板（定位 / 外部点击关闭 / 翻转） ============
export const FloatPanel = {
  mixins: [layerMixin],
  props: {
    anchor: { type: Object, default: null },
    point: { type: Object, default: null },        // 右键菜单：{x,y}
    matchWidth: Boolean,
    align: { type: String, default: 'start' },     // start | end
    panelClass: String
  },
  emits: ['close'],
  data: () => ({ style: { left: '0px', top: '0px', visibility: 'hidden' } }),
  mounted() {
    this.place()
    this._onDoc = e => {
      const box = this.$refs.box
      if (box && box.contains(e.target)) return
      if (this.anchor && this.anchor.contains && this.anchor.contains(e.target)) return
      this.$emit('close')
    }
    this._onScroll = e => { const box = this.$refs.box; if (box && e.target && box.contains(e.target)) return; this.place() }
    document.addEventListener('mousedown', this._onDoc, true)
    window.addEventListener('resize', this.place)
    window.addEventListener('scroll', this._onScroll, true)
    this._ro = observeResize(this.$refs.box, () => this.place())
  },
  beforeUnmount() {
    document.removeEventListener('mousedown', this._onDoc, true)
    window.removeEventListener('resize', this.place)
    window.removeEventListener('scroll', this._onScroll, true)
    if (this._ro) this._ro.disconnect()
  },
  methods: {
    onEsc() { this.$emit('close') },
    place() {
      const el = this.$refs.box
      if (!el) return
      const vw = window.innerWidth, vh = window.innerHeight
      const pw = el.offsetWidth, ph = el.offsetHeight
      let left, top, minWidth
      if (this.point) {
        left = this.point.x; top = this.point.y
        if (left + pw > vw - 8) left = vw - pw - 8
        if (top + ph > vh - 8) top = vh - ph - 8
      } else if (this.anchor && this.anchor.getBoundingClientRect) {
        const a = this.anchor.getBoundingClientRect()
        left = this.align === 'end' ? a.right - pw : a.left
        top = a.bottom + 4
        if (top + ph > vh - 8 && a.top - ph - 4 > 8) top = a.top - ph - 4
        else if (top + ph > vh - 8) top = Math.max(8, vh - ph - 8)
        if (this.matchWidth) minWidth = a.width + 'px'
      } else { left = 8; top = 8 }
      left = Math.max(8, Math.min(left, vw - pw - 8))
      this.style = { left: left + 'px', top: Math.max(8, top) + 'px', minWidth, visibility: 'visible' }
    }
  },
  template: `<Teleport to="body"><div ref="box" class="fb-pop" :class="panelClass" :style="style"><slot/></div></Teleport>`
}

function normOpts(options) {
  return (options || []).map(o => (o !== null && typeof o === 'object') ? o : { value: o, label: String(o) })
}

// ============ 下拉选择 ============
export const Select = {
  components: { FloatPanel, Icon },
  props: {
    modelValue: [String, Number, Boolean, null],
    options: Array,                 // 字符串数组或 [{value,label,hint,disabled}]
    placeholder: { type: String, default: '请选择' },
    emptyLabel: String,             // 提供后，首项为“空值”（如 全部）
    searchable: { type: Boolean, default: undefined },
    clearable: Boolean,
    size: String,
    block: Boolean,
    disabled: Boolean,
    bare: Boolean
  },
  emits: ['update:modelValue', 'change'],
  data: () => ({ open: false, anchorEl: null, q: '', active: -1 }),
  computed: {
    all() {
      const list = normOpts(this.options)
      return this.emptyLabel !== undefined ? [{ value: '', label: this.emptyLabel }, ...list] : list
    },
    canSearch() { return this.searchable === undefined ? this.all.length > 8 : this.searchable },
    filtered() {
      const q = this.q.trim().toLowerCase()
      return q ? this.all.filter(o => String(o.label).toLowerCase().includes(q) || String(o.value).toLowerCase().includes(q)) : this.all
    },
    current() { return this.all.find(o => o.value === this.modelValue) },
    hasValue() { return this.modelValue !== '' && this.modelValue !== null && this.modelValue !== undefined },
    label() { return this.current ? this.current.label : (this.hasValue ? String(this.modelValue) : (this.emptyLabel !== undefined ? this.emptyLabel : this.placeholder)) }
  },
  methods: {
    toggle() {
      if (this.disabled) return
      if (this.open) { this.open = false; return }
      this.anchorEl = this.$refs.trigger
      this.q = ''
      this.active = Math.max(0, this.filtered.findIndex(o => o.value === this.modelValue))
      this.open = true
      this.$nextTick(() => { if (this.canSearch && this.$refs.search) this.$refs.search.focus(); this.scrollActive() })
    },
    pick(o) {
      if (!o || o.disabled) return
      this.open = false
      this.$emit('update:modelValue', o.value)
      this.$emit('change', o.value)
      this.$refs.trigger && this.$refs.trigger.focus()
    },
    clear(e) { e.stopPropagation(); this.$emit('update:modelValue', ''); this.$emit('change', '') },
    scrollActive() {
      const el = this.$refs.list && this.$refs.list.children[this.active]
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' })
    },
    onKey(e) {
      if (!this.open) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); this.toggle() }
        return
      }
      const n = this.filtered.length
      if (e.key === 'ArrowDown') { e.preventDefault(); this.active = Math.min(n - 1, this.active + 1); this.scrollActive() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.active = Math.max(0, this.active - 1); this.scrollActive() }
      else if (e.key === 'Enter') { e.preventDefault(); this.pick(this.filtered[this.active]) }
      else if (e.key === 'Tab') this.open = false
    }
  },
  template: `
  <div class="fb-select-wrap" :class="{open, block, sm: size==='sm', disabled, bare}">
    <button type="button" ref="trigger" class="fb-select-trigger" :disabled="disabled" aria-haspopup="listbox" :aria-expanded="open"
            @click="toggle" @keydown="onKey">
      <span class="val" :class="{ph: !hasValue && emptyLabel===undefined}">{{ label }}</span>
      <span v-if="clearable && hasValue" class="clear" role="button" aria-label="清除" @click="clear"><Icon name="close" :size="13" /></span>
      <Icon class="chev" name="chevron-down" :size="14" />
    </button>
    <FloatPanel v-if="open" :anchor="anchorEl" match-width @close="open=false">
      <div v-if="canSearch" class="fb-pop-search"><Icon name="search" :size="14" />
        <input ref="search" v-model="q" placeholder="搜索…" @keydown="onKey" @input="active=0" /></div>
      <div ref="list" role="listbox">
        <div v-for="(o,i) in filtered" :key="String(o.value)+i" class="fb-opt" role="option" :aria-selected="o.value===modelValue"
             :class="{sel: o.value===modelValue, act: i===active, disabled: o.disabled}" @mousemove="active=i" @click="pick(o)">
          <span class="grow">{{ o.label }}</span><span v-if="o.hint" class="hint">{{ o.hint }}</span>
          <Icon v-if="o.value===modelValue" name="check" :size="14" />
        </div>
        <div v-if="!filtered.length" class="fb-pop-empty">无匹配项</div>
      </div>
    </FloatPanel>
  </div>`
}

// ============ 多选（弹层复选） ============
export const MultiSelect = {
  components: { FloatPanel, Icon },
  props: { modelValue: Array, options: Array, placeholder: { type: String, default: '全部' }, searchable: { type: Boolean, default: undefined }, size: String, block: Boolean, disabled: Boolean },
  emits: ['update:modelValue', 'change'],
  data: () => ({ open: false, anchorEl: null, q: '' }),
  computed: {
    all() { return normOpts(this.options) },
    canSearch() { return this.searchable === undefined ? this.all.length > 8 : this.searchable },
    filtered() {
      const q = this.q.trim().toLowerCase()
      return q ? this.all.filter(o => String(o.label).toLowerCase().includes(q)) : this.all
    },
    sel() { return Array.isArray(this.modelValue) ? this.modelValue : (this.modelValue ? [this.modelValue] : []) },
    label() {
      const s = this.sel
      if (!s.length) return this.placeholder
      const names = s.map(v => { const o = this.all.find(x => x.value === v); return o ? o.label : String(v) })
      return names.length <= 2 ? names.join('、') : `已选 ${names.length} 项`
    }
  },
  methods: {
    toggle() {
      if (this.disabled) return
      if (this.open) { this.open = false; return }
      this.anchorEl = this.$refs.trigger; this.q = ''; this.open = true
      this.$nextTick(() => { if (this.canSearch && this.$refs.search) this.$refs.search.focus() })
    },
    has(v) { return this.sel.includes(v) },
    flip(v) {
      const s = new Set(this.sel)
      s.has(v) ? s.delete(v) : s.add(v)
      this.commit([...s])
    },
    selectAll() { this.commit(this.filtered.filter(o => !o.disabled).map(o => o.value)) },
    clearAll() { this.commit([]) },
    commit(v) { this.$emit('update:modelValue', v); this.$emit('change', v) }
  },
  template: `
  <div class="fb-select-wrap" :class="{open, block, sm: size==='sm', disabled}">
    <button type="button" ref="trigger" class="fb-select-trigger" :disabled="disabled" aria-haspopup="listbox" :aria-expanded="open" @click="toggle">
      <span class="val" :class="{ph: !sel.length}">{{ label }}</span>
      <Icon class="chev" name="chevron-down" :size="14" />
    </button>
    <FloatPanel v-if="open" :anchor="anchorEl" match-width @close="open=false">
      <div v-if="canSearch" class="fb-pop-search"><Icon name="search" :size="14" /><input ref="search" v-model="q" placeholder="搜索…" /></div>
      <div role="listbox" aria-multiselectable="true">
        <label v-for="o in filtered" :key="String(o.value)" class="fb-opt" :class="{disabled:o.disabled}">
          <span class="fb-check" @click.stop>
            <input type="checkbox" :checked="has(o.value)" @change="flip(o.value)" /><span class="box"><Icon name="check" :size="12" /></span>
          </span>
          <span class="grow">{{ o.label }}</span>
        </label>
        <div v-if="!filtered.length" class="fb-pop-empty">无匹配项</div>
      </div>
      <div class="fb-pop-foot">
        <button class="fb-btn small text" @click="selectAll">全选</button>
        <button class="fb-btn small text" @click="clearAll">清空</button>
      </div>
    </FloatPanel>
  </div>`
}

// ============ 复选 / 单选 / 开关 ============
export const Checkbox = {
  components: { Icon },
  props: { modelValue: Boolean, indeterminate: Boolean, disabled: Boolean },
  emits: ['update:modelValue', 'change'],
  template: `
  <label class="fb-check" :class="{indeterminate}">
    <input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit('update:modelValue',$event.target.checked);$emit('change',$event.target.checked)" />
    <span class="box"><Icon :name="indeterminate ? 'minus' : 'check'" :size="12" /></span>
    <span v-if="$slots.default"><slot/></span>
  </label>`
}
export const Radio = {
  props: { modelValue: null, value: null, name: String, disabled: Boolean },
  emits: ['update:modelValue'],
  template: `
  <label class="fb-check radio">
    <input type="radio" :name="name" :checked="modelValue===value" :disabled="disabled" @change="$emit('update:modelValue', value)" />
    <span class="box"></span><span v-if="$slots.default"><slot/></span>
  </label>`
}
export const Switch = {
  props: { modelValue: Boolean, disabled: Boolean },
  emits: ['update:modelValue', 'change'],
  template: `
  <label class="fb-switch">
    <input type="checkbox" role="switch" :checked="modelValue" :disabled="disabled" @change="$emit('update:modelValue',$event.target.checked);$emit('change',$event.target.checked)" />
    <span class="track"></span><span v-if="$slots.default"><slot/></span>
  </label>`
}

// ============ 分段标签 ============
export const Tabs = {
  components: { Icon },
  props: { modelValue: String, items: Array },
  emits: ['update:modelValue'],
  template: `
  <div class="fb-tabs" role="tablist">
    <button v-for="t in items" :key="t.key" role="tab" :aria-selected="modelValue===t.key" :class="{active: modelValue===t.key}" @click="$emit('update:modelValue', t.key)">
      <Icon v-if="t.icon" :name="t.icon" :size="14" />{{ t.label }}
    </button>
  </div>`
}

// ============ 日历 / 日期 / 日期区间 ============
const WEEK = ['一', '二', '三', '四', '五', '六', '日']
const Calendar = {
  components: { Icon },
  props: { modelValue: String, start: String, end: String, range: Boolean },
  emits: ['pick'],
  data() {
    const d = parseDate(this.modelValue || this.start) || new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  },
  computed: {
    today() { return toISODate(new Date()) },
    cells() {
      const first = new Date(this.y, this.m, 1)
      const lead = (first.getDay() + 6) % 7
      const s = addDays(first, -lead)
      return Array.from({ length: 42 }, (_, i) => {
        const d = addDays(s, i)
        return { iso: toISODate(d), day: d.getDate(), out: d.getMonth() !== this.m }
      })
    }
  },
  setup() { return { WEEK } },
  methods: {
    shift(dm, dy = 0) {
      const d = new Date(this.y + dy, this.m + dm, 1)
      this.y = d.getFullYear(); this.m = d.getMonth()
    },
    cls(c) {
      const sel = this.range ? (c.iso === this.start || c.iso === this.end) : c.iso === this.modelValue
      return {
        out: c.out, sel, today: c.iso === this.today,
        inrange: this.range && this.start && this.end && c.iso > this.start && c.iso < this.end
      }
    }
  },
  template: `
  <div class="fb-cal">
    <div class="fb-cal-head">
      <span class="fb-row" style="gap:0">
        <button class="fb-iconbtn small" aria-label="上一年" @click="shift(0,-1)"><Icon name="chevron-left" :size="14" /><Icon name="chevron-left" :size="14" style="margin-left:-9px" /></button>
        <button class="fb-iconbtn small" aria-label="上个月" @click="shift(-1)"><Icon name="chevron-left" :size="14" /></button>
      </span>
      <span>{{ y }} 年 {{ m + 1 }} 月</span>
      <span class="fb-row" style="gap:0">
        <button class="fb-iconbtn small" aria-label="下个月" @click="shift(1)"><Icon name="chevron-right" :size="14" /></button>
        <button class="fb-iconbtn small" aria-label="下一年" @click="shift(0,1)"><Icon name="chevron-right" :size="14" /><Icon name="chevron-right" :size="14" style="margin-left:-9px" /></button>
      </span>
    </div>
    <div class="fb-cal-grid">
      <div class="fb-cal-wd" v-for="w in WEEK" :key="w">{{ w }}</div>
      <button v-for="c in cells" :key="c.iso" type="button" class="fb-cal-day" :class="cls(c)" @click="$emit('pick', c.iso)">{{ c.day }}</button>
    </div>
  </div>`
}

export const DatePicker = {
  components: { FloatPanel, Calendar, Icon },
  props: { modelValue: String, placeholder: String, size: String, disabled: Boolean, bare: Boolean, clearable: { type: Boolean, default: true } },
  emits: ['update:modelValue', 'change'],
  data: () => ({ open: false, anchorEl: null, text: '' }),
  watch: { modelValue: { immediate: true, handler(v) { this.text = v || '' } } },
  methods: {
    openPanel() { if (this.disabled) return; this.anchorEl = this.$refs.box; this.open = true },
    emit(v) { this.$emit('update:modelValue', v); this.$emit('change', v) },
    commitText() {
      const t = this.text.trim()
      if (!t) { if (this.modelValue) this.emit(''); return }
      const d = parseDate(t)
      if (d && /^\d{4}-\d{1,2}-\d{1,2}$/.test(t)) { const iso = toISODate(d); this.text = iso; if (iso !== this.modelValue) this.emit(iso) }
      else this.text = this.modelValue || ''
    },
    pick(iso) { this.emit(iso); this.open = false },
    today() { this.pick(toISODate(new Date())) },
    clear() { this.emit(''); this.open = false }
  },
  template: `
  <div ref="box" class="fb-date-input" :class="{bare}">
    <input class="fb-input" :class="{small: size==='sm'}" type="text" inputmode="numeric" v-model="text" :placeholder="placeholder || 'YYYY-MM-DD'"
           :disabled="disabled" @focus="openPanel" @click="openPanel" @change="commitText" @keydown.enter="commitText" />
    <button type="button" class="fb-iconbtn small cal" tabindex="-1" aria-label="打开日历" :disabled="disabled" @click="open ? (open=false) : openPanel()"><Icon name="calendar" :size="14" /></button>
    <FloatPanel v-if="open" :anchor="anchorEl" @close="open=false">
      <Calendar :modelValue="modelValue" @pick="pick" />
      <div class="fb-pop-foot">
        <button class="fb-btn small text" @click="today">今天</button>
        <button v-if="clearable" class="fb-btn small text" @click="clear">清除</button>
      </div>
    </FloatPanel>
  </div>`
}

export const DateRangePicker = {
  components: { FloatPanel, Calendar, Icon },
  props: { modelValue: Array, size: String, block: Boolean },
  emits: ['update:modelValue', 'change'],
  data: () => ({ open: false, anchorEl: null, a: '', b: '' }),
  computed: {
    v() { return Array.isArray(this.modelValue) ? this.modelValue : [] },
    label() {
      const [x, y] = this.v
      if (!x && !y) return '选择日期范围'
      return `${x || '…'} ~ ${y || '…'}`
    },
    presets() {
      const t = new Date()
      const iso = d => toISODate(d)
      const monthStart = new Date(t.getFullYear(), t.getMonth(), 1)
      const lastMonthStart = new Date(t.getFullYear(), t.getMonth() - 1, 1)
      const lastMonthEnd = new Date(t.getFullYear(), t.getMonth(), 0)
      return [
        { label: '今天', r: [iso(t), iso(t)] },
        { label: '近 7 天', r: [iso(addDays(t, -6)), iso(t)] },
        { label: '近 30 天', r: [iso(addDays(t, -29)), iso(t)] },
        { label: '本月', r: [iso(monthStart), iso(t)] },
        { label: '上月', r: [iso(lastMonthStart), iso(lastMonthEnd)] },
        { label: '今年', r: [`${t.getFullYear()}-01-01`, iso(t)] }
      ]
    }
  },
  methods: {
    toggle() {
      if (this.open) { this.open = false; return }
      this.anchorEl = this.$refs.trigger
      this.a = this.v[0] || ''; this.b = this.v[1] || ''
      this.open = true
    },
    emit(r) { this.$emit('update:modelValue', r); this.$emit('change', r) },
    pick(iso) {
      if (!this.a || (this.a && this.b)) { this.a = iso; this.b = ''; return }
      let s = this.a, e = iso
      if (e < s) [s, e] = [e, s]
      this.a = s; this.b = e
      this.emit([s, e]); this.open = false
    },
    preset(p) { this.emit(p.r); this.open = false },
    clear() { this.emit([]); this.open = false }
  },
  template: `
  <div class="fb-select-wrap" :class="{open, block, sm: size==='sm'}">
    <button type="button" ref="trigger" class="fb-select-trigger" aria-haspopup="dialog" :aria-expanded="open" @click="toggle">
      <Icon name="calendar" :size="14" style="color:var(--fb-text-3)" />
      <span class="val" :class="{ph: !v.length}">{{ label }}</span>
    </button>
    <FloatPanel v-if="open" :anchor="anchorEl" panel-class="no-limit">
      <div class="fb-range-body">
        <div class="fb-range-presets">
          <button v-for="p in presets" :key="p.label" class="fb-btn small text" style="justify-content:flex-start" @click="preset(p)">{{ p.label }}</button>
        </div>
        <div>
          <Calendar :start="a" :end="b" range @pick="pick" />
          <div class="fb-pop-foot"><span class="fb-muted">{{ a ? (b ? a + ' ~ ' + b : a + ' ~ 请选结束日期') : '请选开始日期' }}</span>
            <button class="fb-btn small text" @click="clear">清除</button></div>
        </div>
      </div>
    </FloatPanel>
  </div>`
}

// ============ 菜单（更多菜单 / 右键菜单） ============
export const Menu = {
  components: { FloatPanel, Icon },
  props: { items: Array, anchor: Object, point: Object, align: String },
  emits: ['select', 'close'],
  methods: {
    pick(it) {
      if (it.disabled) return
      this.$emit('select', it)
      this.$emit('close')
    }
  },
  template: `
  <FloatPanel :anchor="anchor" :point="point" :align="align" @close="$emit('close')">
    <div role="menu">
      <template v-for="(it,i) in items" :key="i">
        <div v-if="it.divider" class="fb-opt-divider"></div>
        <div v-else class="fb-opt" role="menuitem" :class="{danger: it.danger, disabled: it.disabled}" @click="pick(it)">
          <Icon v-if="it.icon" :name="it.icon" :size="15" /><span class="grow">{{ it.label }}</span><span v-if="it.hint" class="hint">{{ it.hint }}</span>
        </div>
      </template>
    </div>
  </FloatPanel>`
}

export const MoreMenu = {
  components: { Menu, Icon },
  props: { items: Array, icon: { type: String, default: 'more' }, label: { type: String, default: '更多操作' }, small: Boolean },
  emits: ['select'],
  data: () => ({ open: false, anchorEl: null }),
  methods: {
    toggle() { this.anchorEl = this.$refs.btn; this.open = !this.open }
  },
  template: `
  <span style="display:inline-flex">
    <button ref="btn" class="fb-iconbtn" :class="{small, on: open}" :aria-label="label" aria-haspopup="menu" :aria-expanded="open" @click.stop="toggle"><Icon :name="icon" :size="small?14:16" /></button>
    <Menu v-if="open" :items="items" :anchor="anchorEl" align="end" @select="it=>$emit('select', it)" @close="open=false" />
  </span>`
}

// ============ Tooltip 指令：v-tip="'文字'" ============
let tipEl = null, tipTimer = null, tipFor = null
function ensureTip() {
  if (!tipEl) {
    tipEl = document.createElement('div')
    tipEl.className = 'fb-tooltip'
    tipEl.setAttribute('role', 'tooltip')
    document.body.appendChild(tipEl)
  }
  return tipEl
}
function hideTip() {
  clearTimeout(tipTimer); tipFor = null
  if (tipEl) tipEl.classList.remove('show')
}
function showTip(el) {
  const text = el._tip && typeof el._tip === 'object' ? el._tip.text : el._tip
  if (!text) return
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => {
    if (!document.contains(el)) return
    const t = ensureTip()
    t.textContent = String(text)
    const r = el.getBoundingClientRect()
    t.style.left = '0px'; t.style.top = '0px'
    const w = t.offsetWidth, h = t.offsetHeight
    let top = r.top - h - 8
    if (top < 8) top = r.bottom + 8
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))
    t.style.left = left + 'px'; t.style.top = top + 'px'
    t.classList.add('show'); tipFor = el
  }, 320)
}
export const vTip = {
  mounted(el, b) {
    el._tip = b.value
    el._tipEnter = () => showTip(el)
    el.addEventListener('mouseenter', el._tipEnter)
    el.addEventListener('mouseleave', hideTip)
    el.addEventListener('mousedown', hideTip)
    if (typeof b.value === 'string' && b.value && !el.getAttribute('aria-label')) el.setAttribute('aria-label', b.value)
  },
  updated(el, b) { el._tip = b.value },
  unmounted(el) {
    el.removeEventListener('mouseenter', el._tipEnter)
    el.removeEventListener('mouseleave', hideTip)
    el.removeEventListener('mousedown', hideTip)
    if (tipFor === el) hideTip()
  }
}

// ============ 空状态 / 错误 / 骨架 / 加载 ============
export const EmptyState = {
  components: { Icon },
  props: { icon: { type: String, default: 'database' }, title: String, desc: String, compact: Boolean },
  template: `
  <div class="fb-empty" :class="{compact}">
    <div class="ic"><Icon :name="icon" :size="compact ? 16 : 22" /></div>
    <div class="t" v-if="title">{{ title }}</div>
    <div class="d" v-if="desc">{{ desc }}</div>
    <slot/>
  </div>`
}
export const ErrorState = {
  components: { Icon },
  props: { title: { type: String, default: '加载失败' }, message: String, retry: Boolean, compact: Boolean },
  emits: ['retry'],
  template: `
  <div class="fb-empty error" :class="{compact}">
    <div class="ic"><Icon name="alert" :size="compact ? 16 : 22" /></div>
    <div class="t">{{ title }}</div>
    <div class="d" v-if="message">{{ message }}</div>
    <button v-if="retry" class="fb-btn small" @click="$emit('retry')"><Icon name="refresh" :size="13" />重试</button>
    <slot/>
  </div>`
}
export const Skeleton = {
  props: { lines: { type: Number, default: 4 } },
  template: `<div class="fb-skel" aria-busy="true" aria-label="加载中"><i v-for="n in lines" :key="n"></i></div>`
}
export const LoadingDots = { template: `<span class="fb-loading" aria-label="加载中"><i></i><i></i><i></i></span>` }

// ============ JSON Schema 自动表单 ============
export const SchemaForm = {
  components: { Select, Switch },
  props: { schema: Object, modelValue: Object, context: Object },
  emits: ['update:modelValue'],
  methods: {
    get(k) { return (this.modelValue || {})[k] },
    set(k, v) {
      const o = { ...(this.modelValue || {}) }
      if (v === undefined || v === '') delete o[k]; else o[k] = v
      this.$emit('update:modelValue', o)
    },
    // x-advanced 的属性（阈值、列定义等复杂结构）不在表单里渲染，请到「高级 JSON」编辑
    props2() {
      const all = (this.schema && this.schema.properties) || {}
      return Object.fromEntries(Object.entries(all).filter(([, s]) => !(s && s['x-advanced'])))
    },
    required(k) { return (this.schema && this.schema.required || []).includes(k) },
    typeOf(s) { return s.type || 'string' },
    enumOptions(s) {
      if (s.enum) return s.enum
      if (s['x-options']) {
        const src = this.context && this.context[s['x-options']]
        return Array.isArray(src) ? src : []
      }
      return null
    },
    setArrItem(k, i, v) { const arr = [...(this.get(k) || [])]; arr[i] = v; this.set(k, arr) },
    addArrItem(k, s) {
      const arr = [...(this.get(k) || [])]
      arr.push(s.items && s.items.type === 'object' ? {} : '')
      this.set(k, arr)
    },
    delArrItem(k, i) { const arr = [...(this.get(k) || [])]; arr.splice(i, 1); this.set(k, arr) },
    setObj(k, text) { try { this.set(k, JSON.parse(text || '{}')) } catch (e) { /* 输入过程中的非法 JSON 忽略 */ } }
  },
  template: `
  <div class="fb-schema-form">
    <div class="fb-form-row" v-for="(s,k) in props2()" :key="k">
      <label>{{ s.title || k }}<span v-if="required(k)" class="fb-danger-text"> *</span></label>
      <div class="ctl">
        <Select v-if="enumOptions(s)" block :modelValue="get(k) ?? ''" :options="enumOptions(s)" empty-label="（未设置）" @update:modelValue="v=>set(k,v)" />
        <Switch v-else-if="typeOf(s)==='boolean'" :modelValue="!!get(k)" @update:modelValue="v=>set(k,v)" />
        <input v-else-if="typeOf(s)==='number'||typeOf(s)==='integer'" type="number" class="fb-input" style="width:100%"
               :value="get(k)" @change="set(k, $event.target.value===''?undefined:Number($event.target.value))" />
        <template v-else-if="typeOf(s)==='array'">
          <div v-for="(it,i) in (get(k)||[])" :key="i" class="fb-row" style="margin-bottom:6px">
            <template v-if="s.items && s.items.type==='object'">
              <input v-for="(ps,pk) in (s.items.properties||{})" :key="pk" class="fb-input" style="flex:1"
                     :placeholder="ps.title||pk" :value="it[pk]" @change="setArrItem(k,i,{...it,[pk]:$event.target.value})" />
            </template>
            <input v-else class="fb-input" style="flex:1" :value="it" @change="setArrItem(k,i,$event.target.value)" />
            <button class="fb-btn small danger" @click="delArrItem(k,i)">删除</button>
          </div>
          <button class="fb-btn small" @click="addArrItem(k,s)">添加一项</button>
        </template>
        <textarea v-else-if="typeOf(s)==='object'" class="fb-textarea" style="width:100%" rows="3"
                  :value="JSON.stringify(get(k)||{},null,1)" @change="setObj(k, $event.target.value)"></textarea>
        <input v-else class="fb-input" style="width:100%" :value="get(k)" @change="set(k,$event.target.value)" :placeholder="s.description"/>
        <div class="hint" v-if="s.description">{{ s.description }}</div>
      </div>
    </div>
  </div>`
}

// JSON 编辑器（保存前校验）
export const JsonField = {
  props: { modelValue: [Object, Array, String] },
  emits: ['update:modelValue', 'valid'],
  data() { return { text: '', err: '' } },
  mounted() { this.text = JSON.stringify(this.modelValue ?? {}, null, 2) },
  watch: {
    modelValue: {
      deep: true,
      handler(v) {
        try { if (JSON.stringify(JSON.parse(this.text || 'null')) !== JSON.stringify(v)) this.text = JSON.stringify(v ?? {}, null, 2) } catch (e) { /* 编辑中 */ }
      }
    }
  },
  methods: {
    onInput() {
      try {
        const v = JSON.parse(this.text || 'null')
        this.err = ''
        this.$emit('update:modelValue', v)
        this.$emit('valid', true)
      } catch (e) {
        this.err = 'JSON 语法错误：' + e.message
        this.$emit('valid', false)
      }
    }
  },
  template: `
  <div>
    <textarea class="fb-textarea" style="width:100%;min-height:240px" v-model="text" @input="onInput" spellcheck="false"></textarea>
    <div v-if="err" class="fb-danger-text" style="font-size:12px;margin-top:4px">{{ err }}</div>
  </div>`
}

export const Pager = {
  components: { Icon },
  props: { page: Number, pages: Number, total: Number },
  emits: ['go'],
  template: `
  <div class="fb-row" style="font-size:12px" v-if="pages>1">
    <span class="fb-muted" v-if="total!==undefined">共 {{ total }} 条</span>
    <button class="fb-iconbtn small" aria-label="上一页" :disabled="page<=1" @click="$emit('go',page-1)"><Icon name="chevron-left" :size="14" /></button>
    <span class="num">{{ page }} / {{ pages }}</span>
    <button class="fb-iconbtn small" aria-label="下一页" :disabled="page>=pages" @click="$emit('go',page+1)"><Icon name="chevron-right" :size="14" /></button>
  </div>`
}
