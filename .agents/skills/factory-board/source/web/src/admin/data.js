// 管理端 - 数据：数据集列表 / 表格编辑器 / 列管理 / 新增数据集向导
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { Modal, Drawer, ConfirmName, Pager } from '../ui.js'
import { fmtDateTime } from '../util.js'

const COL_TYPES = ['string', 'int', 'number', 'date', 'datetime', 'bool', 'enum']

// ---------- 行内校验 ----------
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
    case 'bool': if (![true, false, 0, 1, '0', '1', 'true', 'false', '是', '否'].includes(v)) return '是/否'; break
    case 'enum': if (r.enum && !r.enum.includes(String(v))) return '须为：' + r.enum.join('/'); break
  }
  if (r.min !== undefined && Number(v) < r.min) return `不能小于 ${r.min}`
  if (r.max !== undefined && Number(v) > r.max) return `不能大于 ${r.max}`
  if (r.maxLength !== undefined && String(v).length > r.maxLength) return `长度≤${r.maxLength}`
  if (r.pattern && !(new RegExp(r.pattern).test(String(v)))) return '格式不符'
  return null
}

// ---------- 表格编辑器 ----------
export const RowEditor = {
  props: { dataset: Object },
  components: { Pager },
  data: () => ({
    rows: [], total: 0, page: 1, pageSize: 50, pages: 1,
    search: '', sortBy: '', sortDir: 'asc', colFilters: {},
    edits: {},        // rid -> {field:value}
    inserts: [],      // 新行
    deletes: new Set(),
    saving: false, loading: false, searchTimer: null
  }),
  computed: {
    cols() { return (this.dataset.columns || []).filter(c => !(c.display && c.display.hidden)) },
    hasChanges() { return Object.keys(this.edits).length || this.inserts.length || this.deletes.size }
  },
  mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try {
        const params = { page: this.page, pageSize: this.pageSize, sort: this.sortBy, dir: this.sortDir }
        if (this.search) params.search = this.search
        for (const [k, v] of Object.entries(this.colFilters)) if (v) params['f_' + k] = v
        const res = await adminApi.rows(this.dataset.id, params)
        this.rows = res.rows || []
        this.total = res.total || this.rows.length
        this.pages = Math.max(1, Math.ceil(this.total / this.pageSize))
      } catch (e) { toastError(e) }
      this.loading = false
    },
    onSearch() { clearTimeout(this.searchTimer); this.searchTimer = setTimeout(() => { this.page = 1; this.load() }, 300) },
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
    setCell(r, c, v) {
      if (c.type === 'int' || c.type === 'number') v = v === '' ? null : Number(v)
      if (r._new) { r[c.key] = v; return }
      const e = this.edits[r._rid] || (this.edits[r._rid] = {})
      e[c.key] = v
    },
    cellErr(r, c) {
      return validateCell(c, this.cellVal(r, c))
    },
    addRow() {
      const r = { _new: true }
      for (const c of this.dataset.columns || []) r[c.key] = (c.rules && c.rules.default) ?? null
      this.inserts.unshift(r)
    },
    delRow(r) {
      if (r._new) { this.inserts.splice(this.inserts.indexOf(r), 1); return }
      this.deletes.has(r._rid) ? this.deletes.delete(r._rid) : this.deletes.add(r._rid)
    },
    rowClass(r) { return r._new ? 'new' : (this.deletes.has(r._rid) ? 'dirty' : (this.edits[r._rid] ? 'dirty' : '')) },
    async save() {
      // 前端即时校验
      for (const r of this.inserts) {
        for (const c of this.dataset.columns || []) {
          const err = validateCell(c, r[c.key])
          if (err) { toast(`新增行「${c.title}」：${err}`, 'error'); return }
        }
      }
      for (const [rid, e] of Object.entries(this.edits)) {
        for (const c of this.dataset.columns || []) {
          if (c.key in e) {
            const err = validateCell(c, e[c.key])
            if (err) { toast(`行 ${rid}「${c.title}」：${err}`, 'error'); return }
          }
        }
      }
      this.saving = true
      try {
        const updates = Object.entries(this.edits).map(([rid, fields]) => ({ _rid: Number(rid), ...fields }))
        const inserts = this.inserts.map(r => { const o = { ...r }; delete o._new; return o })
        await adminApi.rowsBatch(this.dataset.id, { inserts, updates, deletes: [...this.deletes] })
        toast('已保存', 'ok')
        this.edits = {}; this.inserts = []; this.deletes = new Set()
        this.$emit('saved')
        this.load()
      } catch (e) { toastError(e) }
      this.saving = false
    },
    discard() { this.edits = {}; this.inserts = []; this.deletes = new Set(); this.load() }
  },
  emits: ['saved'],
  template: `
  <div>
    <div class="fb-toolbar">
      <input class="fb-input" style="width:220px" placeholder="搜索…" v-model="search" @input="onSearch" />
      <span class="fb-muted">共 {{ total }} 行</span>
      <span class="fb-muted" v-if="hasChanges" style="color:var(--fb-status-warn)">有未保存修改</span>
      <div class="spacer"></div>
      <button class="fb-btn small" @click="addRow">+ 新增行</button>
      <span class="fb-tag warn" v-if="deletes.size">已标记删除 {{ deletes.size }} 行</span>
      <button class="fb-btn small" :disabled="!hasChanges" @click="discard">放弃修改</button>
      <button class="fb-btn small primary" :disabled="!hasChanges||saving" @click="save">{{ saving?'保存中…':'保存修改' }}</button>
    </div>
    <div style="overflow:auto;max-height:calc(100vh - 320px);border:1px solid var(--fb-border);border-radius:2px">
      <table class="fb-table">
        <thead>
          <tr>
            <th style="width:40px"></th>
            <th v-for="c in cols" :key="c.key" class="sortable" @click="sort(c)">
              {{ c.title }}<span v-if="sortBy===c.key">{{ sortDir==='asc'?' ▲':' ▼' }}</span>
              <div @click.stop><input class="fb-input" style="width:90%;margin-top:2px;font-size:11px" placeholder="筛选"
                     :value="colFilters[c.key]||''" @input="colFilters[c.key]=$event.target.value;onSearch()" /></div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in inserts" :key="'n'+inserts.indexOf(r)" class="new">
            <td><button class="fb-btn text" title="删除" @click="delRow(r)">✕</button></td>
            <td v-for="c in cols" :key="c.key">
              <input class="fb-input" style="width:100%;border-color:transparent;background:transparent"
                     :value="cellVal(r,c)" @change="setCell(r,c,$event.target.value)" :title="cellErr(r,c)||''" />
              <div v-if="cellErr(r,c)" class="fb-danger-text" style="font-size:10px">{{ cellErr(r,c) }}</div>
            </td>
          </tr>
          <tr v-for="r in rows" :key="r._rid" :class="rowClass(r)">
            <td><button class="fb-btn text" :title="deletes.has(r._rid)?'恢复':'删除'" @click="delRow(r)">{{ deletes.has(r._rid)?'↩':'✕' }}</button></td>
            <td v-for="c in cols" :key="c.key">
              <input class="fb-input" style="width:100%;border-color:transparent;background:transparent"
                     :value="cellVal(r,c)" @change="setCell(r,c,$event.target.value)" :title="cellErr(r,c)||''" />
              <div v-if="cellErr(r,c)" class="fb-danger-text" style="font-size:10px">{{ cellErr(r,c) }}</div>
            </td>
          </tr>
          <tr v-if="!rows.length && !inserts.length"><td :colspan="cols.length+1" class="fb-muted" style="text-align:center;padding:30px">
            {{ loading?'加载中…':'暂无数据，点击「新增行」添加' }}</td></tr>
        </tbody>
      </table>
    </div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px">
      <Pager :page="page" :pages="pages" @go="p=>{page=p;load()}" />
    </div>
  </div>`
}

// ---------- 列编辑抽屉 ----------
const ColumnDrawer = {
  props: { dataset: Object, column: Object },  // column null = 新增
  emits: ['close', 'saved'],
  components: { Drawer },
  data() {
    const c = this.column
    return {
      form: c ? JSON.parse(JSON.stringify(c)) : { key: '', title: '', type: 'string', rules: {}, display: {} },
      refInfo: null, preview: null, saving: false
    }
  },
  computed: { isNew() { return !this.column } },
  mounted() {
    if (!this.isNew) this.checkRefs()
  },
  methods: {
    async checkRefs() {
      try {
        const p = await adminApi.updateColumn(this.dataset.id, this.column.key, {}, true)
        this.refInfo = p
      } catch (e) { /* 预览可选 */ }
    },
    async save() {
      if (!this.form.key || !/^[a-z][a-z0-9_]{0,39}$/.test(this.form.key)) { toast('列 key 须为小写字母开头的下划线命名', 'error'); return }
      if (!this.form.title) { toast('请填写列标题', 'error'); return }
      this.saving = true
      try {
        if (this.isNew) await adminApi.addColumn(this.dataset.id, this.form)
        else await adminApi.updateColumn(this.dataset.id, this.column.key, this.form)
        toast('已保存', 'ok'); this.$emit('saved'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.saving = false
    },
    setRule(k, v) { const r = { ...(this.form.rules || {}) }; if (v === '' || v === undefined || v === null) delete r[k]; else r[k] = v; this.form.rules = r },
    setDisp(k, v) { const d = { ...(this.form.display || {}) }; if (v === '' || v === undefined) delete d[k]; else d[k] = v; this.form.display = d },
    enumText: {
      get() { return ((this.form.rules && this.form.rules.enum) || []).join(',') },
      set(v) { this.setRule('enum', v ? v.split(',').map(s => s.trim()).filter(Boolean) : undefined) }
    }
  },
  template: `
  <Drawer :title="isNew?'新增列':'编辑列：'+column.key" @close="$emit('close')">
    <div class="fb-form-row"><label>key</label><div class="ctl">
      <input class="fb-input" style="width:100%" v-model="form.key" :disabled="!isNew" placeholder="小写字母/数字/下划线" />
      <div class="hint" v-if="!isNew">改 key 会同步重写所有控件查询引用</div></div></div>
    <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" /></div></div>
    <div class="fb-form-row"><label>类型</label><div class="ctl">
      <select class="fb-select" style="width:100%" v-model="form.type" :disabled="!isNew">
        <option v-for="t in COL_TYPES" :key="t" :value="t">{{ t }}</option>
      </select>
      <div class="hint" v-if="!isNew">改类型请在列列表使用「改类型」操作（含转换预览）</div></div></div>
    <div class="fb-form-row"><label>必填</label><div class="ctl"><input type="checkbox" class="fb-checkbox" :checked="!!(form.rules&&form.rules.required)" @change="setRule('required',$event.target.checked||undefined)" /></div></div>
    <div class="fb-form-row" v-if="form.type==='enum'"><label>枚举值</label><div class="ctl"><input class="fb-input" style="width:100%" :value="((form.rules&&form.rules.enum)||[]).join(',')" @change="setRule('enum',$event.target.value.split(',').map(s=>s.trim()).filter(Boolean))" placeholder="逗号分隔" /></div></div>
    <div class="fb-form-row"><label>最小/最大</label><div class="ctl" style="display:flex;gap:6px">
      <input type="number" class="fb-input" style="flex:1" :value="form.rules&&form.rules.min" @change="setRule('min',$event.target.value===''?undefined:Number($event.target.value))" />
      <input type="number" class="fb-input" style="flex:1" :value="form.rules&&form.rules.max" @change="setRule('max',$event.target.value===''?undefined:Number($event.target.value))" /></div></div>
    <div class="fb-form-row"><label>最大长度</label><div class="ctl"><input type="number" class="fb-input" style="width:100%" :value="form.rules&&form.rules.maxLength" @change="setRule('maxLength',$event.target.value===''?undefined:Number($event.target.value))" /></div></div>
    <div class="fb-form-row"><label>默认值</label><div class="ctl"><input class="fb-input" style="width:100%" :value="form.rules&&form.rules.default" @change="setRule('default',$event.target.value)" /></div></div>
    <div class="fb-form-row"><label>单位</label><div class="ctl"><input class="fb-input" style="width:100%" :value="form.display&&form.display.unit" @change="setDisp('unit',$event.target.value)" /></div></div>
    <div class="fb-form-row"><label>小数位</label><div class="ctl"><input type="number" class="fb-input" style="width:100%" :value="form.display&&form.display.decimals" @change="setDisp('decimals',$event.target.value===''?undefined:Number($event.target.value))" /></div></div>
    <div class="fb-form-row"><label>建索引</label><div class="ctl"><input type="checkbox" class="fb-checkbox" :checked="!!form.indexed" @change="form.indexed=$event.target.checked" /></div></div>
    <div v-if="refInfo" class="fb-muted" style="margin:8px 0">影响预览：{{ JSON.stringify(refInfo) }}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="saving" @click="save">保存</button>
    </div>
  </Drawer>`,
  setup() { return { COL_TYPES } }
}

// ---------- 列管理 ----------
export const ColumnManager = {
  props: { dataset: Object },
  components: { ColumnDrawer, ConfirmName },
  emits: ['changed'],
  data: () => ({ cols: [], drawer: null, delTarget: null, typeChange: null, typeTarget: '', typePreview: null, deleting: false }),
  mounted() { this.cols = (this.dataset.columns || []).map(c => ({ ...c })) },
  watch: { dataset() { this.cols = (this.dataset.columns || []).map(c => ({ ...c })) } },
  methods: {
    move(i, dir) {
      const j = i + dir
      if (j < 0 || j >= this.cols.length) return
      const arr = [...this.cols]; [arr[i], arr[j]] = [arr[j], arr[i]]; this.cols = arr
      this.saveOrder()
    },
    async saveOrder() {
      try {
        for (let i = 0; i < this.cols.length; i++) {
          if (this.cols[i].sort !== i) await adminApi.updateColumn(this.dataset.id, this.cols[i].key, { sort: i })
        }
        this.$emit('changed')
      } catch (e) { toastError(e) }
    },
    async previewType(c) {
      this.typeTarget = this.typeChange[c.key] || ''
      if (!this.typeTarget) return
      try {
        this.typePreview = await adminApi.updateColumn(this.dataset.id, c.key, { type: this.typeTarget }, true)
      } catch (e) { toastError(e); this.typePreview = null }
    },
    async applyType(c) {
      try {
        await adminApi.updateColumn(this.dataset.id, c.key, { type: this.typeTarget })
        toast('类型已修改', 'ok'); this.typePreview = null; this.$emit('changed')
      } catch (e) { toastError(e) }
    },
    async delCol(c) {
      this.deleting = true
      try {
        await adminApi.deleteColumn(this.dataset.id, c.key)
        toast('已删除列 ' + c.key, 'ok'); this.delTarget = null; this.$emit('changed')
      } catch (e) { toastError(e) }
      this.deleting = false
    }
  },
  template: `
  <div>
    <div class="fb-toolbar"><span class="fb-muted">拖动排序可用上下箭头；被控件引用的列不能删除</span>
      <div class="spacer"></div><button class="fb-btn small" @click="drawer={}">+ 新增列</button></div>
    <table class="fb-table">
      <thead><tr><th style="width:60px">顺序</th><th>key</th><th>标题</th><th>类型</th><th>必填</th><th>被引用</th><th style="width:220px">操作</th></tr></thead>
      <tbody>
        <tr v-for="(c,i) in cols" :key="c.key">
          <td>
            <button class="fb-btn text" :disabled="i===0" @click="move(i,-1)">↑</button>
            <button class="fb-btn text" :disabled="i===cols.length-1" @click="move(i,1)">↓</button>
          </td>
          <td class="num">{{ c.key }}</td><td>{{ c.title }}</td><td>{{ c.type }}</td>
          <td>{{ c.rules&&c.rules.required?'是':'' }}</td>
          <td><span class="fb-tag" :class="{warn:(c.refCount||0)>0}">{{ c.refCount||0 }} 个控件</span></td>
          <td>
            <button class="fb-btn small" @click="drawer=c">编辑</button>
            <button class="fb-btn small" @click="typeChange=c;typeTarget='';typePreview=null">改类型</button>
            <button class="fb-btn small danger" @click="delTarget=c">删除</button>
          </td>
        </tr>
      </tbody>
    </table>

    <ColumnDrawer v-if="drawer" :dataset="dataset" :column="drawer.key?drawer:null" @close="drawer=null" @saved="$emit('changed')" />

    <Modal v-if="typeChange" :title="'修改列类型：'+typeChange.key" @close="typeChange=null">
      <div class="fb-form-row"><label>当前类型</label><div class="ctl">{{ typeChange.type }}</div></div>
      <div class="fb-form-row"><label>新类型</label><div class="ctl">
        <select class="fb-select" style="width:100%" v-model="typeTarget">
          <option value="">请选择</option>
          <option v-for="t in COL_TYPES" :key="t" :value="t" :disabled="t===typeChange.type">{{ t }}</option>
        </select></div></div>
      <button class="fb-btn small" :disabled="!typeTarget" @click="previewType(typeChange)">预览转换影响</button>
      <div v-if="typePreview" style="margin-top:10px" class="fb-muted">
        <pre style="white-space:pre-wrap;font-size:12px">{{ JSON.stringify(typePreview,null,2) }}</pre>
      </div>
      <template #foot>
        <button class="fb-btn" @click="typeChange=null">取消</button>
        <button class="fb-btn primary" :disabled="!typeTarget" @click="applyType(typeChange)">确认修改</button>
      </template>
    </Modal>

    <ConfirmName v-if="delTarget" :title="'删除列 '+delTarget.key"
      :message="'将删除列 ' + delTarget.key + ' 及其全部数据。' + ((delTarget.refCount||0)>0 ? '该列被 '+delTarget.refCount+' 个控件引用，删除后引用将失效。' : '')"
      :name="delTarget.key" label="删除" @close="delTarget=null" @confirm="delCol(delTarget)" />
  </div>`,
  setup() { return { COL_TYPES, Modal } },
  components: { ColumnDrawer, ConfirmName, Modal }
}

// ---------- 新增数据集向导 ----------
const DatasetWizard = {
  components: { Modal },
  emits: ['close', 'created'],
  data: () => ({
    step: 0, id: '', title: '', primaryKey: [],
    cols: [{ key: 'date', title: '日期', type: 'date', rules: { required: true } }],
    creating: false
  }),
  computed: {
    ok0() { return /^[a-z][a-z0-9_]{0,39}$/.test(this.id) && this.title },
    ok1() { return this.cols.length && this.cols.every(c => /^[a-z][a-z0-9_]{0,39}$/.test(c.key) && c.title) }
  },
  methods: {
    addCol() { this.cols.push({ key: '', title: '', type: 'string', rules: {} }) },
    delCol(i) { this.cols.splice(i, 1) },
    togglePk(k) { const i = this.primaryKey.indexOf(k); i >= 0 ? this.primaryKey.splice(i, 1) : this.primaryKey.push(k) },
    async create() {
      this.creating = true
      try {
        await adminApi.createDataset({ id: this.id, title: this.title, primaryKey: this.primaryKey, columns: this.cols })
        toast('数据集已创建', 'ok'); this.$emit('created'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.creating = false
    }
  },
  template: `
  <Modal title="新增数据集" width="640px" @close="$emit('close')">
    <div class="fb-muted" style="margin-bottom:12px">第 {{ step+1 }} / 3 步：{{ ['基本信息','列定义','主键与完成'][step] }}</div>
    <template v-if="step===0">
      <div class="fb-form-row"><label>数据集 ID</label><div class="ctl">
        <input class="fb-input" style="width:100%" v-model="id" placeholder="如 daily_output（小写下划线）" /></div></div>
      <div class="fb-form-row"><label>标题</label><div class="ctl">
        <input class="fb-input" style="width:100%" v-model="title" placeholder="如 产线日产量" /></div></div>
    </template>
    <template v-else-if="step===1">
      <table class="fb-table">
        <thead><tr><th>key</th><th>标题</th><th>类型</th><th>必填</th><th></th></tr></thead>
        <tbody><tr v-for="(c,i) in cols" :key="i">
          <td><input class="fb-input" style="width:110px" v-model="c.key" /></td>
          <td><input class="fb-input" style="width:110px" v-model="c.title" /></td>
          <td><select class="fb-select" v-model="c.type"><option v-for="t in COL_TYPES" :key="t" :value="t">{{t}}</option></select></td>
          <td><input type="checkbox" class="fb-checkbox" :checked="!!(c.rules&&c.rules.required)" @change="c.rules={...(c.rules||{}),required:$event.target.checked||undefined}" /></td>
          <td><button class="fb-btn text" @click="delCol(i)">✕</button></td>
        </tr></tbody>
      </table>
      <button class="fb-btn small" style="margin-top:8px" @click="addCol">+ 添加列</button>
    </template>
    <template v-else>
      <p class="fb-muted">选择业务主键列（用于 upsert/删除匹配；可不选）：</p>
      <label v-for="c in cols" :key="c.key" style="display:inline-flex;gap:4px;align-items:center;margin-right:16px">
        <input type="checkbox" class="fb-checkbox" :checked="primaryKey.includes(c.key)" @change="togglePk(c.key)" />{{ c.title }}（{{ c.key }}）
      </label>
    </template>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" v-if="step>0" @click="step--">上一步</button>
      <button class="fb-btn primary" v-if="step<2" :disabled="step===0?!ok0:!ok1" @click="step++">下一步</button>
      <button class="fb-btn primary" v-else :disabled="creating" @click="create">创建</button>
    </template>
  </Modal>`,
  setup() { return { COL_TYPES } }
}

// ---------- 数据板块主组件 ----------
export const DataSection = {
  components: { RowEditor, ColumnManager, DatasetWizard, ConfirmName },
  data: () => ({ datasets: [], cur: null, tab: 'rows', wizard: false, delTarget: null }),
  async mounted() { await this.reload() },
  methods: {
    async reload() {
      try {
        this.datasets = await adminApi.datasets() || []
        if (this.cur) this.cur = this.datasets.find(d => d.id === this.cur.id) || null
        if (!this.cur && this.datasets.length) this.cur = this.datasets[0]
      } catch (e) { toastError(e) }
    },
    async reloadCur() {
      const id = this.cur && this.cur.id
      await this.reload()
      this.cur = this.datasets.find(d => d.id === id) || this.cur
    },
    async delDataset() {
      try {
        await adminApi.deleteDataset(this.delTarget.id)
        toast('已删除数据集', 'ok'); this.delTarget = null; this.cur = null; this.reload()
      } catch (e) { toastError(e) }
    }
  },
  template: `
  <div>
    <div class="fb-section-title">数据</div>
    <div class="fb-toolbar">
      <select class="fb-select" style="min-width:220px" :value="cur&&cur.id" @change="cur=datasets.find(d=>d.id===$event.target.value)">
        <option v-for="d in datasets" :key="d.id" :value="d.id">{{ d.title }}（{{ d.id }}）</option>
      </select>
      <button class="fb-btn small" @click="wizard=true">+ 新增数据集</button>
      <div class="spacer"></div>
      <template v-if="cur">
        <span class="fb-muted">{{ cur.rowCount ?? '—' }} 行 · 更新于 {{ fmtDateTime(cur.updatedAt) }}</span>
        <button class="fb-btn small danger" @click="delTarget=cur">删除数据集</button>
      </template>
    </div>
    <div class="fb-toolbar" v-if="cur" style="border-bottom:1px solid var(--fb-border);padding-bottom:8px">
      <button class="fb-btn small" :class="{primary:tab==='rows'}" @click="tab='rows'">数据编辑</button>
      <button class="fb-btn small" :class="{primary:tab==='cols'}" @click="tab='cols'">列管理</button>
    </div>
    <RowEditor v-if="cur&&tab==='rows'" :dataset="cur" @saved="reloadCur" />
    <ColumnManager v-if="cur&&tab==='cols'" :dataset="cur" @changed="reloadCur" />
    <div v-if="!datasets.length" class="fb-widget-state" style="height:300px">还没有数据集，点击「新增数据集」创建。</div>
    <DatasetWizard v-if="wizard" @close="wizard=false" @created="reload" />
    <ConfirmName v-if="delTarget" :title="'删除数据集 '+delTarget.id"
      :message="'将删除数据集「'+delTarget.title+'」及其全部数据与列定义，不可恢复。'"
      :name="delTarget.id" label="删除" @close="delTarget=null" @confirm="delDataset" />
  </div>`,
  setup() { return { fmtDateTime } }
}
