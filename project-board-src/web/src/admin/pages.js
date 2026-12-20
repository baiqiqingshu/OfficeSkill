// 管理端 - 页面与控件：查询编辑器、控件属性抽屉、新增控件向导、页面设置、页面/控件管理列表
// 其中 QueryEditor / WidgetDrawer / WidgetWizard / PageDrawer 同时被「界面编辑」复用
import { adminApi } from '../api.js'
import { state, toast, toastError, orderPages } from '../store.js'
import { Modal, Drawer, ConfirmName, Confirm, SchemaForm, JsonField, Select, MultiSelect, Switch, Tabs, EmptyState, Skeleton, MoreMenu } from '../ui.js'
import { Icon } from '../icons.js'
import { WidgetCard } from '../components.js'
import { listWidgetTypes, widgetTitle, widgetDesc, widgetIcon, builtinTypes } from '../widgets.js'
import { uid, deepClone } from '../util.js'

// ============ 公共工具 ============
export function newWidgetId(existing) {
  const ids = new Set(existing || [])
  for (let i = 0; i < 50; i++) { const id = uid('w'); if (!ids.has(id) && /^[a-z][a-z0-9_]{0,39}$/.test(id)) return id }
  return 'w_' + Date.now().toString(36)
}
export function nextGridY(widgets) {
  let y = 0
  for (const w of widgets || []) { const g = w.grid || {}; y = Math.max(y, (g.y || 0) + (g.h || 0)) }
  return y
}

const BUCKETS = [
  { value: '', label: '不分桶' }, { value: 'hour', label: '按小时' }, { value: 'shift', label: '按班次' }, { value: 'day', label: '按天' },
  { value: 'week', label: '按周' }, { value: 'month', label: '按月' }, { value: 'quarter', label: '按季度' }, { value: 'year', label: '按年' }
]
const AGGS = [
  { value: 'sum', label: '求和' }, { value: 'avg', label: '平均值' }, { value: 'count', label: '计数' },
  { value: 'count_distinct', label: '去重计数' }, { value: 'min', label: '最小值' }, { value: 'max', label: '最大值' }
]
const OPS = [
  { value: 'eq', label: '等于' }, { value: 'ne', label: '不等于' }, { value: 'gt', label: '大于' }, { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' }, { value: 'lte', label: '小于等于' }, { value: 'in', label: '属于' }, { value: 'nin', label: '不属于' },
  { value: 'between', label: '介于' }, { value: 'like', label: '包含（模糊）' }, { value: 'isnull', label: '为空' }, { value: 'notnull', label: '不为空' }
]
const colOptions = cols => (cols || []).map(c => ({ value: c.key, label: c.title, hint: c.key }))

// ============ 查询编辑器：数据集 → 维度 → 度量 → 筛选 ============
export const QueryEditor = {
  props: { modelValue: Object, datasets: Array, fullDetail: Boolean },
  emits: ['update:modelValue'],
  components: { Select, MultiSelect, Switch, Icon },
  setup() { return { BUCKETS, AGGS, OPS } },
  computed: {
    q() { return this.modelValue || {} },
    dsCols() {
      const d = (this.datasets || []).find(x => x.id === this.q.dataset)
      return d ? (d.columns || []) : []
    },
    colOpts() { return colOptions(this.dsCols) },
    dsOpts() { return (this.datasets || []).map(d => ({ value: d.id, label: d.title, hint: d.id })) },
    rowsMode() { return !!this.q.rows },
    dateCols() { return new Set(this.dsCols.filter(c => c.type === 'date' || c.type === 'datetime').map(c => c.key)) }
  },
  methods: {
    set(k, v) {
      const q = { ...this.q }
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete q[k]; else q[k] = v
      this.$emit('update:modelValue', q)
    },
    setMode(rows) {
      const q = { ...this.q }
      if (rows) { delete q.dimensions; delete q.measures; q.rows = this.fullDetail ? {} : { fields: [], page: 1, pageSize: 50 } }
      else { delete q.rows; q.measures = [{ field: '', agg: 'sum', as: 'v1' }] }
      this.$emit('update:modelValue', q)
    },
    setRows(k, v) { this.set('rows', { ...(this.q.rows || {}), [k]: v }) },
    dims() { return this.q.dimensions || [] },
    addDim() { this.set('dimensions', [...this.dims(), { field: '' }]) },
    setDim(i, k, v) { const a = [...this.dims()]; a[i] = { ...a[i], [k]: v || undefined }; this.set('dimensions', a) },
    delDim(i) { const a = [...this.dims()]; a.splice(i, 1); this.set('dimensions', a) },
    meas() { return this.q.measures || [] },
    nextAlias() { const used = new Set(this.meas().map(m => m.as)); let i = 1; while (used.has('v' + i)) i++; return 'v' + i },
    addMeas() { this.set('measures', [...this.meas(), { field: '', agg: 'sum', as: this.nextAlias() }]) },
    setMeas(i, k, v) { const a = [...this.meas()]; a[i] = { ...a[i], [k]: v === '' ? undefined : v }; this.set('measures', a) },
    delMeas(i) { const a = [...this.meas()]; a.splice(i, 1); this.set('measures', a) },
    filts() { return this.q.filters || [] },
    addFilt() { this.set('filters', [...this.filts(), { field: '', op: 'eq', value: '' }]) },
    setFilt(i, k, v) {
      const a = [...this.filts()]; a[i] = { ...a[i], [k]: v }
      if (k === 'value' && typeof v === 'string' && (v.startsWith('[') || (v.includes(',') && !v.startsWith('$')))) {
        try { a[i].value = JSON.parse(v) } catch (e) { a[i].value = v.split(',').map(s => s.trim()) }
      }
      this.set('filters', a)
    },
    delFilt(i) { const a = [...this.filts()]; a.splice(i, 1); this.set('filters', a) },
    onSort(text) {
      try { this.set('sort', text ? JSON.parse(text) : undefined) } catch (e) { toast('排序必须是合法的 JSON，例如 [{"by":"date","dir":"desc"}]', 'error') }
    },
    isNoValue(op) { return op === 'isnull' || op === 'notnull' }
  },
  template: `
  <div>
    <div class="fb-form-row"><label>数据集</label><div class="ctl">
      <Select block :options="dsOpts" :modelValue="q.dataset||''" empty-label="（未绑定）" @update:modelValue="v=>set('dataset', v)" /></div></div>
    <div v-if="!fullDetail || !rowsMode" class="fb-form-row"><label>查询方式</label><div class="ctl">
      <Switch :modelValue="rowsMode" @update:modelValue="setMode">明细行模式（不汇总，逐行展示）</Switch></div></div>

    <template v-if="rowsMode">
      <div class="fb-form-row"><label>显示的列</label><div class="ctl">
        <MultiSelect block :options="colOpts" :modelValue="(q.rows.fields||[]).filter(k=>!fullDetail || k!=='_rid')" placeholder="全部列" @update:modelValue="v=>setRows('fields', v)" /></div></div>
      <div v-if="!fullDetail" class="fb-form-row"><label>每次读取行数</label><div class="ctl">
        <input type="number" class="fb-input" style="width:140px" min="1" max="500" :value="q.rows.pageSize||50" @change="setRows('pageSize', Math.min(500, Math.max(1, Number($event.target.value)||50)))" />
        <div class="hint">明细行模式单次最多 500 行</div></div></div>
    </template>
    <template v-else>
      <div class="fb-form-row"><label>维度（分组）</label><div class="ctl">
        <div v-for="(d,i) in dims()" :key="i" class="fb-row" style="margin-bottom:6px">
          <Select style="flex:1" :options="colOpts" :modelValue="d.field" placeholder="选择列" @update:modelValue="v=>setDim(i,'field',v)" />
          <Select style="width:120px" :options="BUCKETS" :modelValue="d.bucket||''" :disabled="!dateCols.has(d.field)" @update:modelValue="v=>setDim(i,'bucket',v)" />
          <button class="fb-iconbtn small danger" aria-label="删除维度" @click="delDim(i)"><Icon name="trash" :size="14" /></button>
        </div>
        <button class="fb-btn small" @click="addDim"><Icon name="plus" :size="13" />添加维度</button></div></div>
      <div class="fb-form-row"><label>度量（统计）</label><div class="ctl">
        <div v-for="(m,i) in meas()" :key="i" class="fb-card" style="padding:8px;margin-bottom:8px;background:var(--fb-surface-2)">
          <div class="fb-row" style="margin-bottom:6px">
            <Select style="flex:1" :options="colOpts" :modelValue="m.field||''" empty-label="（不指定列）" @update:modelValue="v=>setMeas(i,'field',v)" />
            <Select style="width:116px" :options="AGGS" :modelValue="m.agg||'sum'" @update:modelValue="v=>setMeas(i,'agg',v)" />
            <button class="fb-iconbtn small danger" aria-label="删除度量" @click="delMeas(i)"><Icon name="trash" :size="14" /></button>
          </div>
          <div class="fb-row">
            <input class="fb-input small" style="width:92px" placeholder="别名" :value="m.as" @change="setMeas(i,'as',$event.target.value)" />
            <input class="fb-input small" style="width:110px" placeholder="显示标题" :value="m.title" @change="setMeas(i,'title',$event.target.value)" />
            <input class="fb-input small" style="flex:1;min-width:120px" placeholder="或表达式，如 sum(a)/sum(b)" :value="m.expr" @change="setMeas(i,'expr',$event.target.value)" />
          </div>
        </div>
        <button class="fb-btn small" @click="addMeas"><Icon name="plus" :size="13" />添加度量</button>
        <div class="hint">别名用于控件属性引用，须以字母开头，仅含字母、数字、下划线。</div></div></div>
    </template>

    <div class="fb-form-row"><label>筛选条件</label><div class="ctl">
      <div v-for="(f,i) in filts()" :key="i" class="fb-row" style="margin-bottom:6px">
        <Select style="width:150px" :options="colOpts" :modelValue="f.field" placeholder="选择列" @update:modelValue="v=>setFilt(i,'field',v)" />
        <Select style="width:116px" :options="OPS" :modelValue="f.op" @update:modelValue="v=>setFilt(i,'op',v)" />
        <input v-if="!isNoValue(f.op)" class="fb-input" style="flex:1;min-width:100px" placeholder="值，可用 $today / $filter.xxx / a,b" :value="Array.isArray(f.value)?JSON.stringify(f.value):f.value" @change="setFilt(i,'value',$event.target.value)" />
        <button class="fb-iconbtn small danger" aria-label="删除筛选" @click="delFilt(i)"><Icon name="trash" :size="14" /></button>
      </div>
      <button class="fb-btn small" @click="addFilt"><Icon name="plus" :size="13" />添加筛选</button></div></div>
    <div class="fb-form-row"><label>排序</label><div class="ctl">
      <input class="fb-input" style="width:100%" placeholder='如 [{"by":"date","dir":"desc"}]' :value="q.sort ? JSON.stringify(q.sort) : ''" @change="onSort($event.target.value)" /></div></div>
    <div class="fb-form-row" v-if="!rowsMode"><label>行数上限</label><div class="ctl">
      <input type="number" class="fb-input" style="width:140px" :value="q.limit" @change="set('limit',$event.target.value?Number($event.target.value):undefined)" /></div></div>
  </div>`
}

// ============ 控件属性抽屉 ============
export const WidgetDrawer = {
  props: { widget: Object, datasets: Array, types: Array },
  emits: ['save', 'delete', 'close'],
  components: { Drawer, SchemaForm, JsonField, QueryEditor, WidgetCard, Tabs, Icon },
  data() { return { form: deepClone(this.widget), tab: 'basic', valid: true, preview: null, previewing: false } },
  setup() { return { state, widgetTitle, tabs: [{ key: 'basic', label: '基本', icon: 'settings' }, { key: 'query', label: '数据查询', icon: 'database' }, { key: 'json', label: '高级 JSON', icon: 'columns' }] } },
  computed: {
    typeSchema() {
      const t = (this.types || []).find(x => x.type === this.form.type)
      return t && t.propsSchema ? t.propsSchema : { type: 'object', properties: {} }
    },
    ctx() { return { datasets: (this.datasets || []).map(d => d.id) } },
    hasQueries() { return !!(this.form.queries && Object.keys(this.form.queries).length) },
    styleText() { return this.form.style ? JSON.stringify(this.form.style) : '' }
  },
  methods: {
    async runPreview() {
      this.previewing = true
      const preview = q => adminApi.previewQuery(this.form.type === 'multi-table' && q.rows
        ? { ...q, rows: { ...q.rows, page: 1, pageSize: 500 } } : q)
      try {
        if (this.hasQueries) {
          const out = {}
          for (const [k, q] of Object.entries(this.form.queries)) out[k] = await preview(q)
          this.preview = out
        } else this.preview = await preview(this.form.query || {})
        toast('预览已更新', 'ok', 1800)
      } catch (e) { this.preview = null; toastError(e) }
      this.previewing = false
    },
    setQuery(q) { this.form.query = q },
    onStyle(e) {
      const t = e.target.value.trim()
      if (!t) { delete this.form.style; return }
      try { this.form.style = JSON.parse(t) } catch (err) { toast('样式覆盖必须是合法的 JSON', 'error') }
    },
    ensureProps() { if (!this.form.props) this.form.props = {} },
    save() {
      if (!this.valid) { toast('「高级 JSON」存在语法错误', 'error'); return }
      this.$emit('save', this.form)
    }
  },
  template: `
  <Drawer :title="'编辑控件：' + (form.title || widgetTitle(form.type))" width="min(640px,96vw)" @close="$emit('close')">
    <div class="fb-toolbar">
      <Tabs v-model="tab" :items="tabs" />
      <div style="flex:1"></div>
      <button class="fb-btn small" :disabled="previewing" @click="runPreview"><Icon name="eye" :size="13" />{{ previewing ? '查询中…' : '预览数据' }}</button>
    </div>

    <template v-if="tab==='basic'">
      <div class="fb-form-row"><label>类型</label><div class="ctl" style="padding-top:6px">{{ widgetTitle(form.type) }}　<code>{{ form.type }}</code></div></div>
      <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" placeholder="显示在卡片左上角" /></div></div>
      <div class="fb-form-row"><label>位置与大小</label><div class="ctl fb-row" v-if="form.grid">
        <span class="fb-muted">列</span><input type="number" class="fb-input" style="width:64px" v-model.number="form.grid.x" min="0" max="11" />
        <span class="fb-muted">行</span><input type="number" class="fb-input" style="width:64px" v-model.number="form.grid.y" min="0" />
        <span class="fb-muted">宽</span><input type="number" class="fb-input" style="width:64px" v-model.number="form.grid.w" min="1" max="12" />
        <span class="fb-muted">高</span><input type="number" class="fb-input" style="width:64px" v-model.number="form.grid.h" min="1" /></div></div>
      <div class="fb-form-row"><label>样式覆盖</label><div class="ctl">
        <textarea class="fb-textarea" style="width:100%" rows="2" placeholder='{"background":"#fff","fontScale":1.2}' :value="styleText" @change="onStyle"></textarea></div></div>
      <div class="fb-sub-title">控件属性</div>
      <SchemaForm :schema="typeSchema" :modelValue="form.props||{}" :context="ctx" @update:modelValue="v=>form.props=v" />
      <div class="fb-muted" v-if="!Object.keys(typeSchema.properties||{}).length">此类型没有可视化属性，可在「高级 JSON」中编辑 props。</div>
    </template>

    <template v-else-if="tab==='query'">
      <div class="fb-banner warn" v-if="hasQueries" style="margin-bottom:12px"><Icon class="ico" name="alert" :size="16" /><span>该控件使用多查询（queries），请在「高级 JSON」中编辑。</span></div>
      <QueryEditor v-else :modelValue="form.query" :datasets="datasets" :full-detail="form.type==='multi-table'" @update:modelValue="setQuery" />
      <div v-if="form.type==='multi-table'" class="hint">展示页读取符合查询条件的全部明细，忽略 page 和 pageSize。编辑器每张表仅预览前 500 行。</div>
    </template>

    <JsonField v-else v-model="form" @valid="v=>valid=v" />

    <template v-if="preview">
      <div class="fb-sub-title">预览</div>
      <div style="height:240px"><WidgetCard :widget="form" :previewData="preview" :theme="state.theme" edit /></div>
    </template>

    <template #foot>
      <button class="fb-btn danger" style="margin-right:auto" @click="$emit('delete')"><Icon name="trash" :size="14" />删除控件</button>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="!valid" @click="save">保存控件</button>
    </template>
  </Drawer>`
}

// ============ 页面设置抽屉（改名 / 轮播 / 筛选器） ============
export const PageDrawer = {
  props: { page: Object, datasets: Array },
  emits: ['close', 'saved'],
  components: { Drawer, Select, Switch, Icon },
  data() { return { form: deepClone(this.page), saving: false } },
  setup() { return { FTYPES: [{ value: 'enum', label: '枚举（下拉/多选）' }, { value: 'date', label: '日期' }, { value: 'dateRange', label: '日期区间' }, { value: 'text', label: '文本' }] } },
  computed: {
    dsOpts() { return (this.datasets || []).map(d => ({ value: d.id, label: d.title, hint: d.id })) }
  },
  methods: {
    colOpts(f) { const d = (this.datasets || []).find(x => x.id === f.dataset); return d ? colOptions(d.columns) : [] },
    async save() {
      if ((this.form.filters || []).some(f => !/^[a-z][a-z0-9_]*$/.test(f.key || ''))) { toast('筛选器 key 须为小写字母开头，仅含小写字母、数字、下划线', 'error'); return }
      this.saving = true
      try {
        await adminApi.updatePage(this.page.id, { title: this.form.title, play: this.form.play, filters: this.form.filters })
        toast('页面已保存', 'ok'); this.$emit('saved'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.saving = false
    },
    addFilter() { this.form.filters = [...(this.form.filters || []), { key: '', type: 'enum', title: '', options: [] }] },
    setPlay(k, v) { this.form.play = { ...(this.form.play || {}), [k]: v } }
  },
  template: `
  <Drawer :title="'页面设置：'+page.id" width="min(560px,96vw)" @close="$emit('close')">
    <div class="fb-form-row"><label>页面标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" /></div></div>
    <div class="fb-form-row"><label>参与大屏轮播</label><div class="ctl"><Switch :modelValue="!form.play||form.play.include!==false" @update:modelValue="v=>setPlay('include', v)" /></div></div>
    <div class="fb-form-row"><label>轮播时长（秒）</label><div class="ctl">
      <input type="number" class="fb-input" style="width:140px" min="3" :value="form.play&&form.play.duration" @change="setPlay('duration', Number($event.target.value)||undefined)" /></div></div>
    <div class="fb-sub-title">页面筛选器</div>
    <div v-for="(f,i) in form.filters||[]" :key="i" class="fb-card" style="padding:10px;margin-bottom:10px;background:var(--fb-surface-2)">
      <div class="fb-row" style="margin-bottom:6px">
        <input class="fb-input small" style="width:96px" v-model="f.key" placeholder="key（英文）" />
        <input class="fb-input small" style="width:110px" v-model="f.title" placeholder="显示名称" />
        <Select size="sm" style="width:150px" :options="FTYPES" v-model="f.type" />
        <span style="flex:1"></span>
        <button class="fb-iconbtn small danger" aria-label="删除筛选器" @click="form.filters.splice(i,1)"><Icon name="trash" :size="14" /></button>
      </div>
      <div class="fb-row" v-if="f.type==='enum'" style="margin-bottom:6px">
        <Select size="sm" style="flex:1" :options="dsOpts" :modelValue="f.dataset||''" empty-label="手动输入选项" @update:modelValue="v=>{f.dataset=v||undefined; if(!v) f.field=undefined}" />
        <Select size="sm" style="flex:1" v-if="f.dataset" :options="colOpts(f)" :modelValue="f.field||''" placeholder="取值的列" @update:modelValue="v=>f.field=v" />
        <input v-else class="fb-input small" style="flex:1" :value="(f.options||[]).join(',')" placeholder="选项，用逗号分隔" @change="f.options=$event.target.value.split(',').map(s=>s.trim()).filter(Boolean)" />
        <Switch :modelValue="!!f.multiple" @update:modelValue="v=>f.multiple=v">多选</Switch>
      </div>
    </div>
    <button class="fb-btn small" @click="addFilter"><Icon name="plus" :size="13" />添加筛选器</button>
    <div class="hint fb-muted" style="margin-top:8px">控件查询里用 <code>$filter.key</code> 引用筛选值。</div>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="saving" @click="save">保存</button>
    </template>
  </Drawer>`
}

// ============ 新增控件向导：选类型 → 选数据 → 创建 ============
// 类型规格：dims/measures 的数量范围与角色名称
const SPECS = {
  'kpi': { measures: [1, 1], mLabel: ['指标'], size: [3, 3] },
  'kpi-group': { measures: [2, 6], mLabel: ['指标'], size: [6, 3] },
  'gauge': { measures: [1, 1], mLabel: ['指标'], size: [3, 5], gauge: true },
  'progress': { dims: [1, 1], dLabel: ['项目 / 名称'], measures: [1, 1], mLabel: ['进度值'], size: [4, 5] },
  'line': { dims: [1, 1], dLabel: ['横轴（如日期）'], measures: [1, 4], mLabel: ['系列'], size: [6, 6], sortX: true },
  'bar': { dims: [1, 1], dLabel: ['分类'], measures: [1, 4], mLabel: ['系列'], size: [6, 6] },
  'combo': { dims: [1, 1], dLabel: ['横轴'], measures: [2, 4], mLabel: ['柱（第 1 个）', '线', '线', '线'], size: [6, 6], sortX: true },
  'pie': { dims: [1, 1], dLabel: ['分类'], measures: [1, 1], mLabel: ['数值'], size: [4, 6] },
  'pareto': { dims: [1, 1], dLabel: ['原因 / 类别'], measures: [1, 1], mLabel: ['数量'], size: [6, 6] },
  'radar': { dims: [2, 2], dLabel: ['系列（如团队）', '维度（雷达轴）'], measures: [1, 1], mLabel: ['数值'], size: [4, 6] },
  'heatmap': { dims: [2, 2], dLabel: ['横轴', '纵轴'], measures: [1, 1], mLabel: ['数值'], size: [6, 6] },
  'rank-list': { dims: [1, 1], dLabel: ['名称'], measures: [1, 1], mLabel: ['数值'], size: [4, 6] },
  'table': { table: true, size: [12, 8] },
  'multi-table': { multi: true, size: [12, 9] },
  'gantt': { gantt: true, size: [12, 9] }
}
const NO_DATA_TYPES = ['text', 'panel', 'header-info', 'filter-bar']
const GROUPS = [
  { name: '指标', types: ['kpi', 'kpi-group', 'gauge', 'progress'] },
  { name: '图表', types: ['line', 'bar', 'combo', 'pie', 'pareto', 'radar', 'heatmap', 'spc'] },
  { name: '表格与排期', types: ['table', 'multi-table', 'gantt', 'rank-list'] },
  { name: '其他', types: ['text', 'panel', 'header-info', 'filter-bar'] }
]
const GANTT_FIELDS = [
  { key: 'name', label: '任务名称', required: true }, { key: 'start', label: '计划开始', required: true }, { key: 'end', label: '计划结束', required: true },
  { key: 'group', label: '分组' }, { key: 'progress', label: '进度' }, { key: 'status', label: '状态' },
  { key: 'actualStart', label: '实际开始' }, { key: 'actualEnd', label: '实际结束' }
]

export const WidgetWizard = {
  props: { datasets: Array, types: Array, existingIds: Array, pageId: String, y: Number },
  emits: ['close', 'created'],
  components: { Modal, Select, MultiSelect, Switch, Icon, EmptyState },
  data() {
    return {
      step: 0, type: '', dataset: '', dims: [], measures: [], title: '', text: '',
      tableMode: 'rows', fields: [], extraTables: [], tree: {}, gantt: {}, gauge: { min: 0, max: 100 }, w: 4, h: 4, creating: false
    }
  },
  setup() { return { SPECS, GROUPS, GANTT_FIELDS, BUCKETS, AGGS, widgetTitle, widgetDesc, widgetIcon } },
  computed: {
    all() { return listWidgetTypes(this.types) },
    custom() { return this.all.filter(t => t.custom) },
    spec() { return SPECS[this.type] },
    needData() { return !NO_DATA_TYPES.includes(this.type) },
    advanced() { return this.needData && !this.spec },        // spc / 自定义控件：创建后在属性中细化
    ds() { return (this.datasets || []).find(d => d.id === this.dataset) },
    cols() { return this.ds ? this.ds.columns || [] : [] },
    colOpts() { return colOptions(this.cols) },
    dsOpts() { return (this.datasets || []).map(d => ({ value: d.id, label: d.title, hint: d.id })) },
    dateCols() { return new Set(this.cols.filter(c => c.type === 'date' || c.type === 'datetime').map(c => c.key)) },
    numCols() { return this.cols.filter(c => c.type === 'int' || c.type === 'number') },
    dimRange() { return (this.spec && this.spec.dims) || [0, 0] },
    meaRange() { return (this.spec && this.spec.measures) || [0, 0] },
    nextDisabled() {
      if (this.step === 0) return !this.type
      return false
    },
    ready() {
      if (!this.needData) return this.type !== 'text' || this.text.trim().length > 0
      if (!this.dataset) return false
      const s = this.spec
      if (!s) return true
      if (s.multi) return !this.tree.parentField || !!this.tree.idField && this.tree.idField !== this.tree.parentField
      if (s.table) return this.tableMode === 'rows' ? true : (this.dims.every(d => d.field) && this.measures.every(m => m.field || m.agg === 'count') && (this.dims.length + this.measures.length) > 0)
      if (s.gantt) return !!(this.gantt.name && this.gantt.start && this.gantt.end)
      return this.dims.length >= this.dimRange[0] && this.dims.every(d => d.field) &&
        this.measures.length >= this.meaRange[0] && this.measures.every(m => m.field || m.agg === 'count')
    }
  },
  watch: {
    type(t) {
      const s = SPECS[t]
      this.title = widgetTitle(t)
      if (s) { this.w = s.size[0]; this.h = s.size[1] } else { this.w = 4; this.h = 4 }
      if (t === 'filter-bar' || t === 'header-info') { this.w = 12; this.h = t === 'header-info' ? 2 : 2 }
      this.resetData()
    },
    dataset() { this.resetData(true) }
  },
  methods: {
    resetData(keepType) {
      const s = this.spec
      this.dims = []; this.measures = []; this.fields = []; this.extraTables = []; this.gantt = {}; this.tree = {}
      if (s && !s.table && !s.gantt) {
        for (let i = 0; i < this.dimRange[0]; i++) this.dims.push({ field: '', bucket: '' })
        for (let i = 0; i < this.meaRange[0]; i++) this.measures.push({ field: '', agg: 'sum', title: '' })
      }
      if (s && s.table) { this.dims = []; this.measures = [] }
    },
    addDim() { this.dims.push({ field: '', bucket: '' }) },
    addMeasure() { this.measures.push({ field: '', agg: 'sum', title: '' }) },
    canAddDim() { return this.spec && (this.spec.table || this.dims.length < this.dimRange[1]) },
    canAddMeasure() { return this.spec && (this.spec.table || this.measures.length < this.meaRange[1]) },
    mLabel(i) { const l = this.spec && this.spec.mLabel; return l ? (l[i] || l[l.length - 1]) : '度量' },
    dLabel(i) { const l = this.spec && this.spec.dLabel; return l ? (l[i] || l[l.length - 1]) : '维度' },
    colTitle(k) { const c = this.cols.find(x => x.key === k); return c ? c.title : k },
    // 根据所选数据拼出查询与属性
    build() {
      const t = this.type, s = this.spec
      const out = { query: undefined, props: {} }
      if (!this.needData) {
        if (t === 'text') out.props = { markdown: this.text }
        return out
      }
      const query = { dataset: this.dataset }
      if (!s) return { query, props: {} }
      if (s.multi) {
        query.rows = {}
        if (this.fields.length) out.props.columns = this.fields
        if (this.tree.parentField) out.props.tree = { ...this.tree }
        if (this.extraTables.length) {
          const queries = { main: query }
          out.props.tableNames = { main: this.ds.title || this.dataset }
          this.extraTables.forEach((dataset, i) => {
            const name = `table${i + 2}`
            queries[name] = { dataset, rows: {} }
            out.props.tableNames[name] = this.datasets.find(d => d.id === dataset)?.title || dataset
          })
          return { queries, props: out.props }
        }
        return { query, props: out.props }
      }
      if (s.gantt) {
        const g = this.gantt
        const keys = GANTT_FIELDS.map(f => g[f.key]).filter(Boolean)
        query.rows = { fields: [...new Set(keys)], page: 1, pageSize: 500 }
        for (const f of GANTT_FIELDS) if (g[f.key]) out.props[f.key] = g[f.key]
        return { query, props: out.props }
      }
      if (s.table && this.tableMode === 'rows') {
        query.rows = { fields: this.fields.length ? this.fields : this.cols.map(c => c.key), page: 1, pageSize: 100 }
        return { query, props: { pageSize: 20 } }
      }
      query.dimensions = this.dims.map(d => d.bucket ? { field: d.field, bucket: d.bucket } : { field: d.field })
      const used = new Set(query.dimensions.map(d => d.field))
      query.measures = this.measures.map((m, i) => {
        let as = 'v' + (i + 1)
        while (used.has(as)) as += '_'
        used.add(as)
        const title = m.title || this.defaultMeasureTitle(m)
        const o = { agg: m.agg || 'sum', as, title }
        if (m.field) o.field = m.field
        return o
      })
      const A = query.measures.map(m => m.as)
      const D = query.dimensions.map(d => d.field)
      switch (t) {
        case 'kpi': out.props = { value: A[0] }; break
        case 'kpi-group': out.props = { items: A.map((a, i) => ({ value: a, label: query.measures[i].title })) }; break
        case 'gauge': out.props = { value: A[0], min: Number(this.gauge.min) || 0, max: Number(this.gauge.max) || 100 }; break
        case 'progress': out.props = { label: D[0], value: A[0] }; break
        case 'line': out.props = { x: D[0], series: A, smooth: true }; break
        case 'bar': out.props = { x: D[0], series: A }; break
        case 'combo': out.props = { x: D[0], bars: [A[0]], lines: A.slice(1) }; break
        case 'pie': out.props = { name: D[0], value: A[0] }; break
        case 'pareto': out.props = { name: D[0], value: A[0] }; break
        case 'radar': out.props = { series: D[0], indicator: D[1], value: A[0] }; break
        case 'heatmap': out.props = { x: D[0], y: D[1], value: A[0] }; break
        case 'rank-list': out.props = { name: D[0], value: A[0], topN: 10 }; break
        case 'table': out.props = {}; break
      }
      // 排序：趋势类按横轴升序；分类类按第一个度量降序
      if (query.dimensions.length) {
        if (s.sortX || (this.dateCols.has(D[0]) && ['line', 'bar', 'combo', 'table'].includes(t))) query.sort = [{ by: D[0], dir: 'asc' }]
        else if (['bar', 'pie', 'pareto', 'rank-list', 'progress'].includes(t) && A.length) query.sort = [{ by: A[0], dir: 'desc' }]
      }
      if (['pie', 'pareto', 'rank-list'].includes(t)) query.limit = 50
      return { query, props: out.props }
    },
    defaultMeasureTitle(m) {
      const c = this.colTitle(m.field)
      const a = AGGS.find(x => x.value === (m.agg || 'sum'))
      return m.field ? (m.agg === 'sum' ? c : c + (a ? '·' + a.label : '')) : (a ? a.label : '数量')
    },
    async create() {
      this.creating = true
      try {
        const { query, queries, props } = this.build()
        const id = newWidgetId(this.existingIds)
        const w = { id, pageId: this.pageId, type: this.type, title: this.title || widgetTitle(this.type), grid: { x: 0, y: this.y || 0, w: this.w, h: this.h }, props }
        if (query) w.query = query
        if (queries) w.queries = queries
        await adminApi.createWidget(w)
        const { pageId, ...widget } = w
        toast('控件已添加', 'ok')
        this.$emit('created', widget, this.advanced)
        this.$emit('close')
      } catch (e) { toastError(e) }
      this.creating = false
    }
  },
  template: `
  <Modal title="添加控件" width="min(760px,94vw)" @close="$emit('close')">
    <div class="fb-steps"><span class="st on"></span><span class="st" :class="{on: step>=1}"></span></div>

    <template v-if="step===0">
      <div class="fb-muted" style="margin-bottom:12px">第 1 步：选择控件类型</div>
      <div v-for="g in GROUPS" :key="g.name" style="margin-bottom:14px">
        <div class="fb-sub-title" style="margin-top:0">{{ g.name }}</div>
        <div class="fb-widget-picker">
          <button v-for="t in g.types" :key="t" class="fb-picker-item" :class="{on: type===t}" @click="type=t" @dblclick="type=t;step=1">
            <span class="ic"><Icon :name="widgetIcon(t)" :size="17" /></span>
            <span><span class="t">{{ widgetTitle(t) }}</span><span class="s">{{ widgetDesc(t) }}</span></span>
          </button>
        </div>
      </div>
      <div v-if="custom.length"><div class="fb-sub-title" style="margin-top:0">自定义控件</div>
        <div class="fb-widget-picker"><button v-for="t in custom" :key="t.type" class="fb-picker-item" :class="{on: type===t.type}" @click="type=t.type">
          <span class="ic"><Icon name="w-custom" :size="17" /></span><span><span class="t">{{ t.title }}</span><span class="s">{{ t.type }}</span></span></button></div></div>
    </template>

    <template v-else>
      <div class="fb-row" style="margin-bottom:14px">
        <span class="fb-tag info"><Icon :name="widgetIcon(type)" :size="13" />{{ widgetTitle(type) }}</span>
        <span class="fb-muted">第 2 步：选择数据{{ needData ? '' : '（此类型无需数据）' }}</span></div>

      <template v-if="type==='text'">
        <div class="fb-form-row"><label>文本内容</label><div class="ctl"><textarea class="fb-textarea" style="width:100%" rows="6" v-model="text" placeholder="支持 Markdown：# 标题、**加粗**、- 列表"></textarea></div></div>
      </template>

      <template v-if="needData">
        <div class="fb-form-row"><label>数据集</label><div class="ctl">
          <Select block :options="dsOpts" v-model="dataset" placeholder="选择数据来源" /></div></div>
        <EmptyState v-if="!dataset" compact icon="database" title="先选择数据集" desc="控件的数据来自数据集中的列。" />

        <template v-else-if="spec && spec.multi">
          <div class="fb-form-row" v-if="dsOpts.length>1"><label>其他数据表</label><div class="ctl">
            <MultiSelect block :options="dsOpts.filter(d=>d.value!==dataset)" v-model="extraTables" placeholder="可选，添加后可切换表" />
            <div class="hint">下方配置只用于主表。其他表默认平铺，可在「高级 JSON」中用 props.trees 按查询名设置父子关系。</div></div></div>
          <div class="hint">展示页读取全部匹配明细，可拖排行列、设置个人视图。有管理权限时可直接双击单元格编辑源数据。</div>
          <div class="fb-form-row"><label>初始显示列</label><div class="ctl">
            <MultiSelect block :options="colOpts" v-model="fields" placeholder="全部列" /></div></div>
          <div class="fb-form-row"><label>父级编号列</label><div class="ctl">
            <Select block :options="colOpts" v-model="tree.parentField" empty-label="平铺显示" placeholder="平铺显示" /></div></div>
          <template v-if="tree.parentField">
            <div class="fb-form-row"><label>唯一编号列 *</label><div class="ctl">
              <Select block :options="colOpts.filter(c=>c.value!==tree.parentField)" v-model="tree.idField" placeholder="选择唯一编号" /></div></div>
            <div class="fb-form-row"><label>树形显示列</label><div class="ctl">
              <Select block :options="colOpts" v-model="tree.labelField" empty-label="首个可见列" placeholder="首个可见列" /></div></div>
          </template>
        </template>

        <template v-else-if="spec && spec.gantt">
          <div class="fb-form-row" v-for="f in GANTT_FIELDS" :key="f.key"><label>{{ f.label }}<span v-if="f.required" class="fb-danger-text"> *</span></label><div class="ctl">
            <Select block :options="colOpts" :modelValue="gantt[f.key]||''" :empty-label="f.required ? undefined : '（不使用）'" :placeholder="'选择列'" @update:modelValue="v=>gantt={...gantt,[f.key]:v||undefined}" /></div></div>
          <div class="fb-banner"><Icon class="ico" name="info" :size="16" /><span>日期列请使用「日期」类型；进度可为 0~1 或 0~100；状态含「延期」「完成」等词时自动着色。</span></div>
        </template>

        <template v-else-if="spec && spec.table">
          <div class="fb-form-row"><label>数据形态</label><div class="ctl">
            <Switch :modelValue="tableMode==='rows'" @update:modelValue="v=>{tableMode=v?'rows':'agg'; dims=[]; measures=[]}">明细行（原始数据，可在界面编辑里直接改）</Switch></div></div>
          <div class="fb-form-row" v-if="tableMode==='rows'"><label>显示的列</label><div class="ctl">
            <MultiSelect block :options="colOpts" v-model="fields" placeholder="全部列" /></div></div>
        </template>

        <template v-if="spec && !spec.multi && !spec.gantt && (!spec.table || tableMode==='agg')">
          <div class="fb-form-row" v-if="dimRange[1]>0 || spec.table"><label>维度（分组）</label><div class="ctl">
            <div v-for="(d,i) in dims" :key="'d'+i" class="fb-row" style="margin-bottom:6px">
              <span class="fb-muted" style="width:96px;flex-shrink:0">{{ dLabel(i) }}</span>
              <Select style="flex:1" :options="colOpts" v-model="d.field" placeholder="选择列" />
              <Select style="width:116px" :options="BUCKETS" v-model="d.bucket" :disabled="!dateCols.has(d.field)" />
              <button v-if="spec.table || dims.length>dimRange[0]" class="fb-iconbtn small danger" aria-label="删除" @click="dims.splice(i,1)"><Icon name="close" :size="14" /></button>
            </div>
            <button v-if="canAddDim()" class="fb-btn small" @click="addDim"><Icon name="plus" :size="13" />添加维度</button></div></div>
          <div class="fb-form-row"><label>度量（统计）</label><div class="ctl">
            <div v-for="(m,i) in measures" :key="'m'+i" class="fb-row" style="margin-bottom:6px">
              <span class="fb-muted" style="width:96px;flex-shrink:0">{{ mLabel(i) }}</span>
              <Select style="flex:1" :options="colOpts" v-model="m.field" :empty-label="m.agg==='count' ? '（全部行）' : undefined" placeholder="选择列" />
              <Select style="width:110px" :options="AGGS" v-model="m.agg" />
              <input class="fb-input" style="width:104px" v-model="m.title" placeholder="显示名称" />
              <button v-if="spec.table || measures.length>meaRange[0]" class="fb-iconbtn small danger" aria-label="删除" @click="measures.splice(i,1)"><Icon name="close" :size="14" /></button>
            </div>
            <button v-if="canAddMeasure()" class="fb-btn small" @click="addMeasure"><Icon name="plus" :size="13" />添加度量</button></div></div>
          <div class="fb-form-row" v-if="spec.gauge"><label>量程</label><div class="ctl fb-row">
            <input type="number" class="fb-input" style="width:100px" v-model.number="gauge.min" /> 至 <input type="number" class="fb-input" style="width:100px" v-model.number="gauge.max" />
            <span class="hint">比率类数据（0~1）请设为 0 至 1。</span></div></div>
        </template>

        <div v-if="advanced" class="fb-banner"><Icon class="ico" name="info" :size="16" /><span>此类型的数据与属性较复杂，创建后会自动打开属性面板供你细化。</span></div>
      </template>

      <div class="fb-form-row" style="margin-top:6px"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="title" /></div></div>
      <div class="fb-form-row"><label>大小</label><div class="ctl fb-row">
        <span class="fb-muted">宽（共 12 列）</span><input type="number" class="fb-input" style="width:70px" min="1" max="12" v-model.number="w" />
        <span class="fb-muted">高（行）</span><input type="number" class="fb-input" style="width:70px" min="1" v-model.number="h" /></div></div>
    </template>

    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" v-if="step>0" @click="step=0">上一步</button>
      <button class="fb-btn primary" v-if="step===0" :disabled="nextDisabled" @click="step=1">下一步</button>
      <button class="fb-btn primary" v-else :disabled="!ready || creating" @click="create">{{ creating ? '创建中…' : '添加到页面' }}</button>
    </template>
  </Modal>`
}

// ============ 页面与控件（列表式管理） ============
export const PagesSection = {
  components: { WidgetDrawer, PageDrawer, WidgetWizard, ConfirmName, Confirm, Modal, Select, Icon, EmptyState, MoreMenu, Skeleton },
  data: () => ({
    pages: [], curId: '', types: [], datasets: [], loading: true,
    drawerWidget: null, pageDrawer: false, delPage: null, delWidget: null, wizard: false,
    newPage: false, newPageForm: { id: '', title: '' }
  }),
  setup() { return { widgetTitle, widgetIcon } },
  async mounted() { await this.reload() },
  computed: {
    cur() { return this.pages.find(p => p.id === this.curId) || null },
    widgets() { return (this.cur && this.cur.widgets) || [] },
    pageOpts() { return this.pages.map(p => ({ value: p.id, label: p.title, hint: p.id })) },
    rowMenu() { return [{ key: 'dup', label: '复制控件', icon: 'copy' }, { key: 'del', label: '删除控件', icon: 'trash', danger: true }] }
  },
  methods: {
    async reload(keepId) {
      try {
        const [pages, types, datasets] = await Promise.all([
          adminApi.pages(), adminApi.widgetTypes().catch(() => []), adminApi.datasets().catch(() => [])
        ])
        this.pages = orderPages(pages || [])
        this.types = types || []
        this.datasets = datasets || []
        const want = keepId || this.curId
        this.curId = this.pages.some(p => p.id === want) ? want : (this.pages[0] ? this.pages[0].id : '')
      } catch (e) { toastError(e) }
      this.loading = false
    },
    dsTitle(w) {
      const ids = Object.values(w.queries || {}).map(q => q.dataset)
      if (!ids.length && w.query) ids.push(w.query.dataset)
      return [...new Set(ids)].map(id => this.datasets.find(d => d.id === id)?.title || id).join('、') || '—'
    },
    async createPage() {
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(this.newPageForm.id) || !this.newPageForm.title) { toast('页面 ID 须为小写字母开头（可含数字、下划线），标题必填', 'error'); return }
      try {
        await adminApi.createPage({ id: this.newPageForm.id, title: this.newPageForm.title, play: { include: true }, filters: [], widgets: [] })
        toast('页面已创建', 'ok'); const id = this.newPageForm.id
        this.newPage = false; this.newPageForm = { id: '', title: '' }; await this.reload(id)
      } catch (e) { toastError(e) }
    },
    async confirmDelPage() {
      try {
        await adminApi.deletePage(this.delPage.id)
        toast('页面已删除', 'ok'); this.delPage = null; this.curId = ''; await this.reload()
      } catch (e) { toastError(e) }
    },
    async saveWidget(form) {
      try {
        await adminApi.updateWidget(form.id, form)
        toast('控件已保存', 'ok'); this.drawerWidget = null; await this.reload()
      } catch (e) { toastError(e) }
    },
    async confirmDelWidget() {
      try {
        await adminApi.deleteWidget(this.delWidget.id)
        toast('控件已删除', 'ok'); this.delWidget = null; this.drawerWidget = null; await this.reload()
      } catch (e) { toastError(e) }
    },
    async duplicate(w) {
      try {
        const copy = deepClone(w)
        copy.id = newWidgetId(this.widgets.map(x => x.id))
        copy.title = (w.title || widgetTitle(w.type)) + '（副本）'
        copy.grid = { ...copy.grid, y: nextGridY(this.widgets) }
        await adminApi.createWidget({ ...copy, pageId: this.curId })
        toast('已复制控件', 'ok'); await this.reload()
      } catch (e) { toastError(e) }
    },
    onMenu(w, it) { if (it.key === 'dup') this.duplicate(w); else if (it.key === 'del') this.delWidget = w },
    onCreated(w, openEdit) { this.reload().then(() => { if (openEdit) this.drawerWidget = this.widgets.find(x => x.id === w.id) || null }) },
    toEditor() { this.$router.push({ path: '/admin/editor', query: { page: this.curId } }) },
    nextY() { return nextGridY(this.widgets) }
  },
  template: `
  <div>
    <div class="fb-section-head">
      <div><div class="fb-section-title">页面与控件</div><div class="fb-section-desc">以列表方式管理页面和控件；想所见即所得地调整，请使用「界面编辑」</div></div>
      <div class="fb-row">
        <button class="fb-btn" :disabled="!cur" @click="toEditor"><Icon name="edit" :size="15" />到界面编辑</button>
        <button class="fb-btn primary" @click="newPage=true"><Icon name="plus" :size="15" />新增页面</button>
      </div>
    </div>
    <Skeleton v-if="loading" :lines="5" />
    <template v-else>
      <div class="fb-toolbar" v-if="pages.length">
        <Select style="min-width:240px" :options="pageOpts" v-model="curId" />
        <template v-if="cur">
          <button class="fb-btn small" @click="pageDrawer=true"><Icon name="settings" :size="13" />页面设置</button>
          <button class="fb-btn small danger" @click="delPage=cur"><Icon name="trash" :size="13" />删除页面</button>
          <div style="flex:1"></div>
          <button class="fb-btn small primary" @click="wizard=true"><Icon name="plus" :size="13" />添加控件</button>
        </template>
      </div>
      <div class="fb-table-wrap" v-if="cur && widgets.length">
        <table class="fb-table">
          <thead><tr><th>控件</th><th>类型</th><th>数据集</th><th class="num">位置</th><th class="num">大小</th><th style="width:150px">操作</th></tr></thead>
          <tbody>
            <tr v-for="w in widgets" :key="w.id">
              <td><b>{{ w.title || widgetTitle(w.type) }}</b><div class="fb-muted"><code>{{ w.id }}</code></div></td>
              <td><span class="fb-row" style="gap:6px"><Icon :name="widgetIcon(w.type)" :size="15" />{{ widgetTitle(w.type) }}</span></td>
              <td>{{ dsTitle(w) }}</td>
              <td class="num">{{ w.grid.x }}, {{ w.grid.y }}</td><td class="num">{{ w.grid.w }} × {{ w.grid.h }}</td>
              <td><button class="fb-btn small" @click="drawerWidget=w"><Icon name="edit" :size="13" />编辑</button>
                <MoreMenu small :items="rowMenu" @select="it=>onMenu(w,it)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState v-else-if="cur" icon="layers" title="这一页还没有控件" desc="点击「添加控件」，按向导选择数据即可生成图表。">
        <button class="fb-btn primary" @click="wizard=true"><Icon name="plus" :size="14" />添加控件</button></EmptyState>
      <EmptyState v-else icon="layers" title="还没有页面" desc="点击右上角「新增页面」开始搭建看板。" />
    </template>

    <WidgetDrawer v-if="drawerWidget" :widget="drawerWidget" :datasets="datasets" :types="types" @save="saveWidget" @delete="delWidget=drawerWidget" @close="drawerWidget=null" />
    <WidgetWizard v-if="wizard" :datasets="datasets" :types="types" :existingIds="widgets.map(w=>w.id)" :pageId="curId" :y="nextY()" @close="wizard=false" @created="onCreated" />
    <PageDrawer v-if="pageDrawer&&cur" :page="cur" :datasets="datasets" @close="pageDrawer=false" @saved="reload()" />

    <Modal v-if="newPage" title="新增页面" width="460px" @close="newPage=false">
      <div class="fb-form-row"><label>页面 ID</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.id" placeholder="如 quality（小写字母开头，可含数字、下划线）" /></div></div>
      <div class="fb-form-row"><label>页面标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.title" placeholder="如 质量看板" @keydown.enter="createPage" /></div></div>
      <template #foot>
        <button class="fb-btn" @click="newPage=false">取消</button>
        <button class="fb-btn primary" @click="createPage">创建</button>
      </template>
    </Modal>
    <ConfirmName v-if="delPage" :title="'删除页面 '+delPage.id" :message="'将删除页面「'+delPage.title+'」及其中全部控件。'"
                 :name="delPage.id" label="删除" @close="delPage=null" @confirm="confirmDelPage" />
    <Confirm v-if="delWidget" title="删除控件" :message="'确定删除控件「'+(delWidget.title||delWidget.id)+'」吗？'" confirm-text="删除" danger @close="delWidget=null" @confirm="confirmDelWidget" />
  </div>`
}
