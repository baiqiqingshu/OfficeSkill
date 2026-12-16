// 明细行编辑：管理端数据页、界面编辑模式（表格控件就地编辑）、聚合控件“查看/编辑数据来源”抽屉 共用
// 读：POST /api/admin/query（行模式，带 _rid）；写：POST /api/admin/datasets/:id/rows/batch（事务）
import { adminApi } from './api.js'
import { toast, toastError } from './store.js'
import { Icon } from './icons.js'
import { Select, DatePicker, Switch, Pager, Confirm, Drawer, EmptyState, ErrorState, Skeleton } from './ui.js'
import { debounce } from './util.js'

// ---------- 行内校验（沿用数据集列定义，与服务端 schema 规则一致）----------
export function validateCell(col, v) {
  if (v === null || v === undefined || v === '') {
    return col.rules && col.rules.required ? '必填' : null
  }
  const r = col.rules || {}
  switch (col.type) {
    case 'int': if (!/^-?\d+$/.test(String(v))) return '必须为整数'; break
    case 'number': if (Number.isNaN(Number(v))) return '必须为数字'; break
    case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return '格式 YYYY-MM-DD'; break
    case 'datetime': if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(v))) return '格式 YYYY-MM-DD HH:MM'; break
    case 'bool': if (![true, false, 0, 1, '0', '1', 'true', 'false', '是', '否'].includes(v)) return '须为 是/否'; break
    case 'enum': if (r.enum && !r.enum.includes(String(v))) return '须为：' + r.enum.join(' / '); break
  }
  if (r.min !== undefined && Number(v) < r.min) return `不能小于 ${r.min}`
  if (r.max !== undefined && Number(v) > r.max) return `不能大于 ${r.max}`
  if (r.maxLength !== undefined && String(v).length > r.maxLength) return `长度不能超过 ${r.maxLength}`
  if (r.pattern) {
    try { if (!(new RegExp(r.pattern).test(String(v)))) return '格式不符' } catch (e) { /* 非法正则忽略 */ }
  }
  return null
}

const isNumCol = c => c.type === 'int' || c.type === 'number'
const truthy = v => v === true || v === 1 || v === '1' || v === 'true' || v === '是'

export const RowGrid = {
  name: 'RowGrid',
  components: { Icon, Select, DatePicker, Switch, Pager, Confirm, EmptyState, ErrorState, Skeleton },
  props: {
    dataset: Object,
    fields: Array,                         // 可编辑/展示的列（默认全部非隐藏列）
    baseFilters: { type: Array, default: () => [] },
    baseSort: { type: Array, default: () => [] },
    autoSave: Boolean,                     // 单元格修改后即时保存（界面编辑模式）
    compact: Boolean,
    toolbar: { type: Boolean, default: true },
    columnFilters: Boolean,
    pageSize: { type: Number, default: 50 },
    maxHeight: String
  },
  emits: ['saved'],
  data: () => ({
    rows: [], total: 0, page: 1, loading: false, loadErr: null,
    search: '', sortBy: '', sortDir: 'asc', colFilters: {},
    edits: {}, inserts: [], deletes: new Set(), saving: false, delRow: null
  }),
  computed: {
    cols() {
      const all = (this.dataset.columns || []).filter(c => !(c.display && c.display.hidden))
      if (!this.fields || !this.fields.length) return all
      const m = new Map(all.map(c => [c.key, c]))
      return this.fields.map(k => m.get(k)).filter(Boolean)
    },
    pages() { return Math.max(1, Math.ceil(this.total / this.pageSize)) },
    hasChanges() { return Object.keys(this.edits).length > 0 || this.inserts.length > 0 || this.deletes.size > 0 },
    fieldKeys() { return this.cols.map(c => c.key) },
    searchCol() { return this.cols.find(c => c.type === 'string') }
  },
  created() { this._load = debounce(() => this.load(), 280) },
  mounted() { this.load() },
  watch: {
    dataset() { this.resetState(); this.load() },
    baseFilters: { deep: true, handler() { this.page = 1; this.load() } }
  },
  methods: {
    resetState() { this.edits = {}; this.inserts = []; this.deletes = new Set(); this.page = 1 },
    buildFilters() {
      const f = [...this.baseFilters]
      for (const [k, v] of Object.entries(this.colFilters)) {
        const c = this.cols.find(x => x.key === k)
        if (!c || v === '' || v === undefined) continue
        if (c.type === 'string') f.push({ field: k, op: 'like', value: `%${v}%` })
        else if (isNumCol(c)) { if (!Number.isNaN(Number(v))) f.push({ field: k, op: 'eq', value: Number(v) }) }
        else f.push({ field: k, op: 'like', value: `%${v}%` })
      }
      if (this.search && this.searchCol) f.push({ field: this.searchCol.key, op: 'like', value: `%${this.search}%` })
      return f
    },
    async load() {
      this.loading = true; this.loadErr = null
      const seq = this._seq = (this._seq || 0) + 1
      try {
        const sort = this.sortBy ? [{ by: this.sortBy, dir: this.sortDir }] : (this.baseSort.length ? this.baseSort : [{ by: '_rid', dir: 'desc' }])
        const res = await adminApi.previewQuery({
          dataset: this.dataset.id, filters: this.buildFilters(), sort,
          rows: { fields: ['_rid', ...this.fieldKeys], page: this.page, pageSize: this.pageSize }
        })
        if (seq !== this._seq) return
        this.rows = res.rows || []
        this.total = (res.meta && res.meta.total) ?? this.rows.length
        if (this.page > this.pages) { this.page = this.pages; if (this.rows.length === 0 && this.total > 0) this.load() }
      } catch (e) { if (seq === this._seq) this.loadErr = e }
      if (seq === this._seq) this.loading = false
    },
    onSearch() { this.page = 1; this._load() },
    sort(c) {
      if (this.sortBy === c.key) this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc'
      else { this.sortBy = c.key; this.sortDir = 'asc' }
      this.load()
    },
    cellVal(r, c) {
      if (r._new) return r[c.key]
      const e = this.edits[r._rid]
      return e && c.key in e ? e[c.key] : r[c.key]
    },
    cellErr(r, c) { return validateCell(c, this.cellVal(r, c)) },
    norm(c, v) {
      if (isNumCol(c)) return v === '' || v === null || v === undefined ? null : Number(v)
      if (c.type === 'bool') return v === true || v === false ? v : truthy(v)
      return v === '' ? null : v
    },
    setCell(r, c, raw) {
      const v = this.norm(c, raw)
      if (r._new) { r[c.key] = v; return }
      if (this.cellVal(r, c) === v) return
      this.edits = { ...this.edits, [r._rid]: { ...(this.edits[r._rid] || {}), [c.key]: v } }
      if (this.autoSave) this.saveRow(r)
    },
    rowValid(r, onlyChanged) {
      const e = r._new ? null : this.edits[r._rid]
      for (const c of this.cols) {
        if (onlyChanged && e && !(c.key in e)) continue
        const err = validateCell(c, this.cellVal(r, c))
        if (err) return `「${c.title}」${err}`
      }
      return null
    },
    // 单行即时保存：校验通过后发送整行（避免服务端必填校验对部分字段更新误判）
    saveRow(r) {
      const err = this.rowValid(r, true)
      if (err) { toast(err + '，未保存', 'warn', 3000); return }
      const rid = r._rid
      const patch = this.edits[rid]
      if (!patch) return
      const full = { ...this.fullRow(r), ...patch, _rid: rid }
      this._chain = (this._chain || Promise.resolve()).then(async () => {
        try {
          await adminApi.rowsBatch(this.dataset.id, { inserts: [], updates: [full], deletes: [] })
          Object.assign(r, patch)
          const rest = { ...this.edits }; delete rest[rid]; this.edits = rest
          toast('已保存', 'ok', 1800)
          this.$emit('saved')
        } catch (e) { toastError(e) }
      })
    },
    fullRow(r) {
      const o = {}
      for (const c of this.dataset.columns || []) if (c.key in r) o[c.key] = r[c.key]
      return o
    },
    addRow() {
      const r = { _new: true }
      for (const c of this.dataset.columns || []) r[c.key] = (c.rules && c.rules.default !== undefined) ? this.norm(c, c.rules.default) : (c.type === 'bool' ? false : null)
      this.inserts.unshift(r)
    },
    discardNew(r) { const i = this.inserts.indexOf(r); if (i >= 0) this.inserts.splice(i, 1) },
    async saveNew(r) {
      const err = this.rowValid(r, false)
      if (err) { toast(err, 'error'); return }
      this.saving = true
      try {
        const row = { ...r }; delete row._new
        await adminApi.rowsBatch(this.dataset.id, { inserts: [row], updates: [], deletes: [] })
        this.discardNew(r)
        toast('已新增一行', 'ok', 1800)
        this.$emit('saved'); this.load()
      } catch (e) { toastError(e) }
      this.saving = false
    },
    askDelete(r) {
      if (r._new) { this.discardNew(r); return }
      if (this.autoSave) { this.delRow = r; return }
      this.deletes.has(r._rid) ? this.deletes.delete(r._rid) : this.deletes.add(r._rid)
      this.deletes = new Set(this.deletes)
    },
    async confirmDelete() {
      const r = this.delRow; this.delRow = null
      if (!r) return
      try {
        await adminApi.rowsBatch(this.dataset.id, { inserts: [], updates: [], deletes: [r._rid] })
        toast('已删除一行', 'ok', 1800)
        this.$emit('saved'); this.load()
      } catch (e) { toastError(e) }
    },
    rowClass(r) { return r._new ? 'new' : (this.deletes.has(r._rid) ? 'deleted dirty' : (this.edits[r._rid] ? 'dirty' : '')) },
    // 批量保存（非即时保存模式）
    async saveAll() {
      for (const r of this.inserts) { const e = this.rowValid(r, false); if (e) { toast('新增行' + e, 'error'); return } }
      for (const rid of Object.keys(this.edits)) {
        const r = this.rows.find(x => String(x._rid) === rid)
        if (r) { const e = this.rowValid(r, true); if (e) { toast(`行 ${rid}${e}`, 'error'); return } }
      }
      this.saving = true
      try {
        const updates = Object.entries(this.edits).map(([rid, fields]) => {
          const r = this.rows.find(x => String(x._rid) === rid) || {}
          return { ...this.fullRow(r), ...fields, _rid: Number(rid) }
        })
        const inserts = this.inserts.map(r => { const o = { ...r }; delete o._new; return o })
        await adminApi.rowsBatch(this.dataset.id, { inserts, updates, deletes: [...this.deletes] })
        toast('已保存', 'ok')
        this.resetState()
        this.$emit('saved')
        this.load()
      } catch (e) { toastError(e) }
      this.saving = false
    },
    discard() { this.resetState(); this.load() },
    isNum: isNumCol,
    truthy
  },
  template: `
  <div class="fb-inline-edit" :style="maxHeight ? {} : {}">
    <div class="fb-toolbar" style="margin-bottom:0" v-if="toolbar">
      <div style="position:relative;display:inline-flex;align-items:center" v-if="searchCol">
        <input class="fb-input small" style="width:200px;padding-left:28px" :placeholder="'搜索' + searchCol.title" v-model="search" @input="onSearch" />
        <Icon name="search" :size="13" style="position:absolute;left:9px;color:var(--fb-text-3);pointer-events:none" />
      </div>
      <span class="fb-muted">共 {{ total }} 行</span>
      <span class="fb-tag warn" v-if="hasChanges && !autoSave">有未保存的修改</span>
      <span class="fb-tag warn" v-if="deletes.size">待删除 {{ deletes.size }} 行</span>
      <div class="spacer" style="flex:1"></div>
      <button class="fb-btn small" @click="addRow"><Icon name="plus" :size="13" />新增行</button>
      <template v-if="!autoSave">
        <button class="fb-btn small" :disabled="!hasChanges" @click="discard">放弃修改</button>
        <button class="fb-btn small primary" :disabled="!hasChanges||saving" @click="saveAll">{{ saving ? '保存中…' : '保存修改' }}</button>
      </template>
    </div>
    <div class="fb-table-wrap" :style="maxHeight ? {maxHeight, flex:'none'} : {}">
      <table class="fb-table" :class="{compact}">
        <thead>
          <tr>
            <th class="act"></th>
            <th v-for="c in cols" :key="c.key" class="sortable" :class="{num: isNum(c)}" @click="sort(c)">
              {{ c.title }}<span class="sort" v-if="sortBy===c.key"><Icon :name="sortDir==='asc'?'arrow-up':'arrow-down'" :size="12" /></span>
              <span class="th-filter" v-if="columnFilters" @click.stop>
                <input class="fb-input small" placeholder="筛选" :value="colFilters[c.key]||''" @input="colFilters={...colFilters,[c.key]:$event.target.value};onSearch()" />
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r,ri) in inserts" :key="'n'+ri" class="new">
            <td class="act">
              <button v-if="autoSave" class="fb-iconbtn small" v-tip="'保存此行'" :disabled="saving" @click="saveNew(r)"><Icon name="check" :size="14" /></button>
              <button class="fb-iconbtn small danger" v-tip="'放弃此行'" @click="discardNew(r)"><Icon name="close" :size="14" /></button>
            </td>
            <td v-for="c in cols" :key="c.key" class="cell-edit" :class="{num:isNum(c), invalid:cellErr(r,c)}" v-tip="cellErr(r,c)">
              <Select v-if="c.type==='enum'" bare empty-label="—" :options="(c.rules&&c.rules.enum)||[]" :modelValue="r[c.key]??''" @update:modelValue="v=>setCell(r,c,v)" />
              <DatePicker v-else-if="c.type==='date'" bare :modelValue="r[c.key]||''" @update:modelValue="v=>setCell(r,c,v)" />
              <div v-else-if="c.type==='bool'" style="padding:0 12px;height:38px;display:flex;align-items:center"><Switch :modelValue="truthy(r[c.key])" @update:modelValue="v=>setCell(r,c,v)" /></div>
              <input v-else class="fb-cell-input" :value="r[c.key]" :inputmode="isNum(c)?'decimal':'text'" :placeholder="c.type==='datetime'?'YYYY-MM-DD HH:MM':''" @change="setCell(r,c,$event.target.value)" />
            </td>
          </tr>
          <tr v-for="r in rows" :key="r._rid" :class="rowClass(r)">
            <td class="act">
              <button class="fb-iconbtn small danger" v-tip="deletes.has(r._rid)?'撤销删除':'删除此行'" @click="askDelete(r)"><Icon :name="deletes.has(r._rid)?'undo':'trash'" :size="14" /></button>
            </td>
            <td v-for="c in cols" :key="c.key" class="cell-edit" :class="{num:isNum(c), invalid:cellErr(r,c)}" v-tip="cellErr(r,c)">
              <Select v-if="c.type==='enum'" bare empty-label="—" :options="(c.rules&&c.rules.enum)||[]" :modelValue="cellVal(r,c)??''" @update:modelValue="v=>setCell(r,c,v)" />
              <DatePicker v-else-if="c.type==='date'" bare :modelValue="cellVal(r,c)||''" @update:modelValue="v=>setCell(r,c,v)" />
              <div v-else-if="c.type==='bool'" style="padding:0 12px;height:38px;display:flex;align-items:center"><Switch :modelValue="truthy(cellVal(r,c))" @update:modelValue="v=>setCell(r,c,v)" /></div>
              <input v-else class="fb-cell-input" :value="cellVal(r,c)" :inputmode="isNum(c)?'decimal':'text'" @change="setCell(r,c,$event.target.value)" />
            </td>
          </tr>
          <tr v-if="loadErr"><td :colspan="cols.length+1"><ErrorState compact :message="loadErr.message" retry @retry="load" /></td></tr>
          <tr v-else-if="loading && !rows.length"><td :colspan="cols.length+1"><Skeleton :lines="4" /></td></tr>
          <tr v-else-if="!rows.length && !inserts.length"><td :colspan="cols.length+1" class="empty">暂无数据，点击「新增行」添加</td></tr>
        </tbody>
      </table>
    </div>
    <div class="fb-row" style="justify-content:flex-end"><Pager :page="page" :pages="pages" @go="p=>{page=p;load()}" /></div>
    <Confirm v-if="delRow" title="删除这一行？" message="删除后无法撤销（系统会在批量变更时自动创建快照）。" confirm-text="删除" danger @close="delRow=null" @confirm="confirmDelete" />
  </div>`
}

// ---------- 数据来源抽屉：聚合控件“查看/编辑数据来源”----------
export const RowsDrawer = {
  name: 'RowsDrawer',
  components: { Drawer, RowGrid, EmptyState },
  props: { widget: Object },
  emits: ['close', 'saved'],
  data: () => ({ dataset: null, err: null, loading: true }),
  computed: {
    q() { return (this.widget && (this.widget.query || (this.widget.queries && Object.values(this.widget.queries)[0]))) || {} },
    baseFilters() { return (this.q.filters || []).filter(f => !(typeof f.value === 'string' && f.value.startsWith('$filter.'))) }
  },
  async mounted() {
    try {
      const list = await adminApi.datasets()
      this.dataset = (list || []).find(d => d.id === this.q.dataset) || null
      if (!this.dataset) this.err = new Error('找不到数据来源数据集：' + (this.q.dataset || '（未绑定）'))
    } catch (e) { this.err = e }
    this.loading = false
  },
  template: `
  <Drawer :title="'数据来源：' + (dataset ? dataset.title : (q.dataset||'—'))" width="min(1080px, 94vw)" @close="$emit('close')">
    <div class="fb-banner" style="margin-bottom:12px">
      <span>此处显示控件所用数据集的明细行（已套用控件自身的固定筛选条件）。修改会即时保存，并刷新看板上的汇总结果。</span>
    </div>
    <RowGrid v-if="dataset" :dataset="dataset" :baseFilters="baseFilters" auto-save column-filters @saved="$emit('saved')" />
    <EmptyState v-else-if="err" icon="alert" title="无法载入数据来源" :desc="err.message" />
  </Drawer>`
}
