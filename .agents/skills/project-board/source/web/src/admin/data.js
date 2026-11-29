// 管理端 - 数据：数据集列表 / 表格编辑器 / 列管理 / 新增数据集向导 / Excel 快速编辑入口
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { Modal, Drawer, ConfirmName, Select, Switch, Checkbox, Tabs, EmptyState } from '../ui.js'
import { Icon } from '../icons.js'
import { RowGrid, validateCell } from '../rowedit.js'
import { QuickEditDialog, qe } from '../quickedit.js'
import { fmtDateTime } from '../util.js'

export { validateCell }

const COL_TYPES = [
  { value: 'string', label: '文本（string）' }, { value: 'int', label: '整数（int）' }, { value: 'number', label: '小数（number）' },
  { value: 'date', label: '日期（date）' }, { value: 'datetime', label: '日期时间（datetime）' }, { value: 'bool', label: '是/否（bool）' }, { value: 'enum', label: '枚举（enum）' }
]
const TYPE_LABEL = Object.fromEntries(COL_TYPES.map(t => [t.value, t.label.replace(/（.*/, '')]))

// ---------- 表格编辑器（批量保存模式）----------
export const RowEditor = {
  props: { dataset: Object },
  components: { RowGrid },
  emits: ['saved'],
  template: `<RowGrid :dataset="dataset" column-filters @saved="$emit('saved')" />`
}

// ---------- 列编辑抽屉 ----------
const ColumnDrawer = {
  props: { dataset: Object, column: Object },  // column null = 新增
  emits: ['close', 'saved'],
  components: { Drawer, Select, Switch },
  data() {
    const c = this.column
    return {
      form: c ? JSON.parse(JSON.stringify(c)) : { key: '', title: '', type: 'string', rules: {}, display: {} },
      refInfo: null, saving: false
    }
  },
  computed: { isNew() { return !this.column } },
  mounted() { if (!this.isNew) this.checkRefs() },
  methods: {
    async checkRefs() {
      try { this.refInfo = await adminApi.updateColumn(this.dataset.id, this.column.key, {}, true) } catch (e) { /* 预览可选 */ }
    },
    async save() {
      if (!this.form.key || !/^[a-z][a-z0-9_]{0,39}$/.test(this.form.key)) { toast('列 key 须为小写字母开头，仅含小写字母、数字、下划线', 'error'); return }
      if (!this.form.title) { toast('请填写列标题', 'error'); return }
      this.saving = true
      try {
        if (this.isNew) await adminApi.addColumn(this.dataset.id, this.form)
        else await adminApi.updateColumn(this.dataset.id, this.column.key, this.form)
        toast('已保存', 'ok'); this.$emit('saved'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.saving = false
    },
    setRule(k, v) { const r = { ...(this.form.rules || {}) }; if (v === '' || v === undefined || v === null || v === false) delete r[k]; else r[k] = v; this.form.rules = r },
    setDisp(k, v) { const d = { ...(this.form.display || {}) }; if (v === '' || v === undefined) delete d[k]; else d[k] = v; this.form.display = d },
    num(e) { return e.target.value === '' ? undefined : Number(e.target.value) }
  },
  setup() { return { COL_TYPES } },
  template: `
  <Drawer :title="isNew?'新增列':'编辑列：'+column.key" width="480px" @close="$emit('close')">
    <div class="fb-form-row"><label>列 key</label><div class="ctl">
      <input class="fb-input" style="width:100%" v-model="form.key" :disabled="!isNew" placeholder="小写字母/数字/下划线，如 qty" />
      <div class="hint" v-if="!isNew">修改 key 会同步重写所有控件查询里的引用</div></div></div>
    <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" /></div></div>
    <div class="fb-form-row"><label>类型</label><div class="ctl">
      <Select block :options="COL_TYPES" v-model="form.type" :disabled="!isNew" />
      <div class="hint" v-if="!isNew">已有列改类型请使用列列表里的「改类型」（含转换预览）</div></div></div>
    <div class="fb-form-row"><label>必填</label><div class="ctl"><Switch :modelValue="!!(form.rules&&form.rules.required)" @update:modelValue="v=>setRule('required',v)" /></div></div>
    <div class="fb-form-row" v-if="form.type==='enum'"><label>枚举值</label><div class="ctl">
      <input class="fb-input" style="width:100%" :value="((form.rules&&form.rules.enum)||[]).join(',')" @change="setRule('enum',$event.target.value.split(',').map(s=>s.trim()).filter(Boolean))" placeholder="用英文逗号分隔，如 白班,夜班" /></div></div>
    <div class="fb-form-row"><label>最小 / 最大</label><div class="ctl fb-row">
      <input type="number" class="fb-input" style="flex:1" placeholder="最小值" :value="form.rules&&form.rules.min" @change="setRule('min',num($event))" />
      <input type="number" class="fb-input" style="flex:1" placeholder="最大值" :value="form.rules&&form.rules.max" @change="setRule('max',num($event))" /></div></div>
    <div class="fb-form-row"><label>最大长度</label><div class="ctl"><input type="number" class="fb-input" style="width:100%" :value="form.rules&&form.rules.maxLength" @change="setRule('maxLength',num($event))" /></div></div>
    <div class="fb-form-row"><label>默认值</label><div class="ctl"><input class="fb-input" style="width:100%" :value="form.rules&&form.rules.default" @change="setRule('default',$event.target.value)" /></div></div>
    <div class="fb-form-row"><label>单位</label><div class="ctl"><input class="fb-input" style="width:100%" :value="form.display&&form.display.unit" @change="setDisp('unit',$event.target.value)" /></div></div>
    <div class="fb-form-row"><label>小数位</label><div class="ctl"><input type="number" class="fb-input" style="width:100%" :value="form.display&&form.display.decimals" @change="setDisp('decimals',num($event))" /></div></div>
    <div class="fb-form-row"><label>建立索引</label><div class="ctl"><Switch v-model="form.indexed" /></div></div>
    <div v-if="refInfo" class="fb-banner" style="margin:8px 0"><Icon class="ico" name="info" :size="16" /><span>影响预览：<code>{{ JSON.stringify(refInfo) }}</code></span></div>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="saving" @click="save">保存</button>
    </template>
  </Drawer>`
}

// ---------- 列管理 ----------
export const ColumnManager = {
  props: { dataset: Object },
  components: { ColumnDrawer, ConfirmName, Modal, Select, Icon },
  emits: ['changed'],
  data: () => ({ cols: [], drawer: null, delTarget: null, typeChange: null, typeTarget: '', typePreview: null, deleting: false }),
  mounted() { this.cols = (this.dataset.columns || []).map(c => ({ ...c })) },
  watch: { dataset() { this.cols = (this.dataset.columns || []).map(c => ({ ...c })) } },
  setup() { return { COL_TYPES, TYPE_LABEL } },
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
    async previewType() {
      if (!this.typeTarget) return
      try { this.typePreview = await adminApi.updateColumn(this.dataset.id, this.typeChange.key, { type: this.typeTarget }, true) }
      catch (e) { toastError(e); this.typePreview = null }
    },
    async applyType() {
      try {
        await adminApi.updateColumn(this.dataset.id, this.typeChange.key, { type: this.typeTarget })
        toast('类型已修改', 'ok'); this.typeChange = null; this.typePreview = null; this.$emit('changed')
      } catch (e) { toastError(e) }
    },
    async delCol(c) {
      this.deleting = true
      try {
        await adminApi.deleteColumn(this.dataset.id, c.key)
        toast('已删除列 ' + c.key, 'ok'); this.delTarget = null; this.$emit('changed')
      } catch (e) { toastError(e) }
      this.deleting = false
    },
    typeOptions(cur) { return COL_TYPES.map(t => ({ ...t, disabled: t.value === cur })) }
  },
  template: `
  <div>
    <div class="fb-toolbar"><span class="fb-muted">用上下箭头调整列顺序；被控件引用的列不能删除</span>
      <div style="flex:1"></div><button class="fb-btn small" @click="drawer={}"><Icon name="plus" :size="13" />新增列</button></div>
    <div class="fb-table-wrap">
      <table class="fb-table">
        <thead><tr><th style="width:84px">顺序</th><th>key</th><th>标题</th><th>类型</th><th>必填</th><th>被引用</th><th style="width:230px">操作</th></tr></thead>
        <tbody>
          <tr v-for="(c,i) in cols" :key="c.key">
            <td>
              <button class="fb-iconbtn small" aria-label="上移" :disabled="i===0" @click="move(i,-1)"><Icon name="arrow-up" :size="14" /></button>
              <button class="fb-iconbtn small" aria-label="下移" :disabled="i===cols.length-1" @click="move(i,1)"><Icon name="arrow-down" :size="14" /></button>
            </td>
            <td><code>{{ c.key }}</code></td><td>{{ c.title }}</td><td>{{ TYPE_LABEL[c.type] || c.type }}</td>
            <td><span v-if="c.rules&&c.rules.required" class="fb-tag info">必填</span></td>
            <td><span class="fb-tag" :class="{warn:(c.refCount||0)>0}">{{ c.refCount||0 }} 个控件</span></td>
            <td>
              <button class="fb-btn small" @click="drawer=c">编辑</button>
              <button class="fb-btn small" @click="typeChange=c;typeTarget='';typePreview=null">改类型</button>
              <button class="fb-btn small danger" @click="delTarget=c">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ColumnDrawer v-if="drawer" :dataset="dataset" :column="drawer.key?drawer:null" @close="drawer=null" @saved="$emit('changed')" />

    <Modal v-if="typeChange" :title="'修改列类型：'+typeChange.key" width="520px" @close="typeChange=null">
      <div class="fb-form-row"><label>当前类型</label><div class="ctl" style="padding-top:7px">{{ TYPE_LABEL[typeChange.type] || typeChange.type }}</div></div>
      <div class="fb-form-row"><label>新类型</label><div class="ctl"><Select block :options="typeOptions(typeChange.type)" v-model="typeTarget" placeholder="请选择新类型" @change="typePreview=null" /></div></div>
      <button class="fb-btn small" :disabled="!typeTarget" @click="previewType">预览转换影响</button>
      <pre v-if="typePreview" class="fb-url" style="margin-top:10px;white-space:pre-wrap">{{ JSON.stringify(typePreview,null,2) }}</pre>
      <template #foot>
        <button class="fb-btn" @click="typeChange=null">取消</button>
        <button class="fb-btn primary" :disabled="!typeTarget" @click="applyType">确认修改</button>
      </template>
    </Modal>

    <ConfirmName v-if="delTarget" :title="'删除列 '+delTarget.key"
      :message="'将删除列 ' + delTarget.key + ' 及其全部数据。' + ((delTarget.refCount||0)>0 ? '该列被 '+delTarget.refCount+' 个控件引用，删除后引用将失效。' : '')"
      :name="delTarget.key" label="删除" @close="delTarget=null" @confirm="delCol(delTarget)" />
  </div>`
}

// ---------- 新增数据集向导 ----------
const DatasetWizard = {
  components: { Modal, Select, Checkbox },
  emits: ['close', 'created'],
  data: () => ({
    step: 0, id: '', title: '', primaryKey: [],
    cols: [{ key: 'date', title: '日期', type: 'date', rules: { required: true } }],
    creating: false
  }),
  setup() { return { COL_TYPES } },
  computed: {
    ok0() { return /^[a-z][a-z0-9_]{0,39}$/.test(this.id) && this.title },
    ok1() {
      const keys = this.cols.map(c => c.key)
      return this.cols.length && this.cols.every(c => /^[a-z][a-z0-9_]{0,39}$/.test(c.key) && c.title) && new Set(keys).size === keys.length
    }
  },
  methods: {
    addCol() { this.cols.push({ key: '', title: '', type: 'string', rules: {} }) },
    delCol(i) { this.cols.splice(i, 1) },
    togglePk(k) { const i = this.primaryKey.indexOf(k); i >= 0 ? this.primaryKey.splice(i, 1) : this.primaryKey.push(k) },
    async create() {
      this.creating = true
      try {
        await adminApi.createDataset({ id: this.id, title: this.title, primaryKey: this.primaryKey, columns: this.cols })
        toast('数据集已创建', 'ok'); this.$emit('created', this.id); this.$emit('close')
      } catch (e) { toastError(e) }
      this.creating = false
    }
  },
  template: `
  <Modal title="新增数据集" width="720px" @close="$emit('close')">
    <div class="fb-steps"><span class="st" :class="{on: step>=0}"></span><span class="st" :class="{on: step>=1}"></span><span class="st" :class="{on: step>=2}"></span></div>
    <div class="fb-muted" style="margin-bottom:14px">第 {{ step+1 }} / 3 步：{{ ['基本信息','列定义','主键与完成'][step] }}</div>
    <template v-if="step===0">
      <div class="fb-form-row"><label>数据集 ID</label><div class="ctl">
        <input class="fb-input" style="width:100%" v-model="id" placeholder="如 daily_output（小写字母开头，可含数字和下划线）" /></div></div>
      <div class="fb-form-row"><label>标题</label><div class="ctl">
        <input class="fb-input" style="width:100%" v-model="title" placeholder="如 产线日产量" /></div></div>
    </template>
    <template v-else-if="step===1">
      <div class="fb-table-wrap" style="overflow:visible">
        <table class="fb-table">
          <thead><tr><th>列 key</th><th>标题</th><th style="width:190px">类型</th><th>必填</th><th></th></tr></thead>
          <tbody><tr v-for="(c,i) in cols" :key="i">
            <td><input class="fb-input small" style="width:130px" v-model="c.key" placeholder="如 qty" /></td>
            <td><input class="fb-input small" style="width:130px" v-model="c.title" placeholder="如 产量" /></td>
            <td><Select size="sm" block :options="COL_TYPES" v-model="c.type" /></td>
            <td><Checkbox :modelValue="!!(c.rules&&c.rules.required)" @update:modelValue="v=>c.rules={...(c.rules||{}),required:v||undefined}" /></td>
            <td><button class="fb-iconbtn small danger" aria-label="删除列" @click="delCol(i)"><Icon name="trash" :size="14" /></button></td>
          </tr></tbody>
        </table>
      </div>
      <button class="fb-btn small" style="margin-top:10px" @click="addCol"><Icon name="plus" :size="13" />添加列</button>
      <div class="fb-danger-text fb-muted" v-if="!ok1" style="margin-top:8px">列 key 须为小写字母开头且不重复，标题必填。</div>
    </template>
    <template v-else>
      <p class="fb-muted" style="margin-top:0">选择业务主键列（用于更新/删除时匹配行，可不选）：</p>
      <div class="fb-row wrap" style="gap:8px 18px"><Checkbox v-for="c in cols" :key="c.key" :modelValue="primaryKey.includes(c.key)" @update:modelValue="togglePk(c.key)">{{ c.title }}（{{ c.key }}）</Checkbox></div>
    </template>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" v-if="step>0" @click="step--">上一步</button>
      <button class="fb-btn primary" v-if="step<2" :disabled="step===0?!ok0:!ok1" @click="step++">下一步</button>
      <button class="fb-btn primary" v-else :disabled="creating" @click="create">创建数据集</button>
    </template>
  </Modal>`
}

// ---------- 数据板块主组件 ----------
export const DataSection = {
  components: { RowEditor, ColumnManager, DatasetWizard, ConfirmName, Select, Tabs, QuickEditDialog, EmptyState, Icon },
  data: () => ({ datasets: [], cur: null, tab: 'rows', wizard: false, delTarget: null, qeOpen: false, rowsKey: 0 }),
  async mounted() { await this.reload() },
  watch: { 'qe.rev'() { this.reload(); this.rowsKey++ } },
  computed: {
    options() { return this.datasets.map(d => ({ value: d.id, label: d.title, hint: d.id })) },
    tabs() { return [{ key: 'rows', label: '数据编辑', icon: 'list' }, { key: 'cols', label: '列管理', icon: 'columns' }] }
  },
  methods: {
    async reload(selectId) {
      try {
        this.datasets = await adminApi.datasets() || []
        const want = selectId || (this.cur && this.cur.id)
        this.cur = this.datasets.find(d => d.id === want) || this.datasets[0] || null
      } catch (e) { toastError(e) }
    },
    pick(id) { this.cur = this.datasets.find(d => d.id === id) || null; this.rowsKey++ },
    async delDataset() {
      try {
        await adminApi.deleteDataset(this.delTarget.id)
        toast('已删除数据集', 'ok'); this.delTarget = null; this.cur = null; this.reload()
      } catch (e) { toastError(e) }
    }
  },
  template: `
  <div>
    <div class="fb-section-head">
      <div><div class="fb-section-title">数据</div><div class="fb-section-desc">直接编辑数据集明细，或用 Excel 批量修改</div></div>
      <div class="fb-row">
        <button class="fb-btn" :disabled="!datasets.length" @click="qeOpen=true"><Icon name="excel" :size="15" />Excel 快速编辑</button>
        <button class="fb-btn primary" @click="wizard=true"><Icon name="plus" :size="15" />新增数据集</button>
      </div>
    </div>
    <div class="fb-toolbar" v-if="datasets.length">
      <Select style="min-width:260px" :options="options" :modelValue="cur&&cur.id" @update:modelValue="pick" />
      <Tabs v-model="tab" :items="tabs" />
      <div style="flex:1"></div>
      <template v-if="cur">
        <span class="fb-muted" v-if="cur.rowCount !== undefined">{{ cur.rowCount }} 行<template v-if="cur.updatedAt"> · 更新于 {{ fmtDateTime(cur.updatedAt) }}</template></span>
        <button class="fb-btn small danger" @click="delTarget=cur"><Icon name="trash" :size="13" />删除数据集</button>
      </template>
    </div>
    <RowEditor v-if="cur&&tab==='rows'" :key="cur.id+rowsKey" :dataset="cur" @saved="reload()" />
    <ColumnManager v-if="cur&&tab==='cols'" :dataset="cur" @changed="reload()" />
    <EmptyState v-if="!datasets.length" icon="database" title="还没有数据集" desc="数据集是看板的数据来源。点击右上角「新增数据集」创建，或让 agent 帮你导入。" />
    <DatasetWizard v-if="wizard" @close="wizard=false" @created="reload" />
    <QuickEditDialog v-if="qeOpen" :current="cur" :datasets="datasets" @close="qeOpen=false" />
    <ConfirmName v-if="delTarget" :title="'删除数据集 '+delTarget.id"
      :message="'将删除数据集「'+delTarget.title+'」及其全部数据与列定义，不可恢复。'"
      :name="delTarget.id" label="删除" @close="delTarget=null" @confirm="delDataset" />
  </div>`,
  setup() { return { fmtDateTime, qe } }
}
