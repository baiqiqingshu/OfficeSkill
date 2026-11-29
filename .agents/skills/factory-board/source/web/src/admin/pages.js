// 管理端 - 页面与控件：页面 CRUD、画布拖拽、属性面板（Schema 表单 + JSON 高级）+ 预览
import { adminApi, api } from '../api.js'
import { state, toast, toastError, applyTheme } from '../store.js'
import { Modal, ConfirmName, SchemaForm, JsonField, Drawer } from '../ui.js'
import { BoardGrid, WidgetCard, GAP, ROW_H, COLS } from '../components.js'
import { listWidgetTypes, widgetTitle } from '../widgets.js'
import { uid, deepClone } from '../util.js'

// 简化查询编辑器：数据集 → 维度 → 度量 → 筛选
const QueryEditor = {
  props: { modelValue: Object, datasets: Array },
  emits: ['update:modelValue'],
  data: () => ({ json: '' }),
  computed: {
    q() { return this.modelValue || {} },
    dsCols() {
      const d = (this.datasets || []).find(x => x.id === this.q.dataset)
      return d ? (d.columns || []) : []
    }
  },
  methods: {
    set(k, v) { const q = { ...this.q }; if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete q[k]; else q[k] = v; this.$emit('update:modelValue', q) },
    dims() { return this.q.dimensions || [] },
    addDim() { this.set('dimensions', [...this.dims(), { field: '', bucket: '' }]) },
    setDim(i, k, v) { const a = [...this.dims()]; a[i] = { ...a[i], [k]: v || undefined }; this.set('dimensions', a.filter(x => x.field)) },
    delDim(i) { const a = [...this.dims()]; a.splice(i, 1); this.set('dimensions', a) },
    meas() { return this.q.measures || [] },
    addMeas() { this.set('measures', [...this.meas(), { field: '', agg: 'sum', as: '' }]) },
    setMeas(i, k, v) { const a = [...this.meas()]; a[i] = { ...a[i], [k]: v || undefined }; this.set('measures', a) },
    delMeas(i) { const a = [...this.meas()]; a.splice(i, 1); this.set('measures', a) },
    filts() { return this.q.filters || [] },
    addFilt() { this.set('filters', [...this.filts(), { field: '', op: 'eq', value: '' }]) },
    setFilt(i, k, v) {
      const a = [...this.filts()]; a[i] = { ...a[i], [k]: v }
      if (k === 'value' && typeof v === 'string' && (v.startsWith('[') || v.includes(','))) {
        try { a[i].value = JSON.parse(v) } catch (e) { a[i].value = v.split(',').map(s => s.trim()) }
      }
      this.set('filters', a)
    },
    delFilt(i) { const a = [...this.filts()]; a.splice(i, 1); this.set('filters', a) }
  },
  template: `
  <div>
    <div class="fb-form-row"><label>数据集</label><div class="ctl">
      <select class="fb-select" style="width:100%" :value="q.dataset" @change="set('dataset',$event.target.value)">
        <option value="">（未绑定）</option>
        <option v-for="d in datasets" :key="d.id" :value="d.id">{{ d.title }}（{{d.id}}）</option>
      </select></div></div>
    <div class="fb-form-row"><label>维度</label><div class="ctl">
      <div v-for="(d,i) in dims()" :key="i" style="display:flex;gap:6px;margin-bottom:4px">
        <select class="fb-select" :value="d.field" @change="setDim(i,'field',$event.target.value)">
          <option value="">选列</option><option v-for="c in dsCols" :key="c.key" :value="c.key">{{ c.title }}</option>
        </select>
        <select class="fb-select" :value="d.bucket||''" @change="setDim(i,'bucket',$event.target.value)">
          <option value="">不分桶</option>
          <option v-for="b in ['hour','shift','day','week','month','quarter','year']" :key="b" :value="b">{{b}}</option>
        </select>
        <button class="fb-btn small" @click="delDim(i)">删</button>
      </div>
      <button class="fb-btn small" @click="addDim">+ 维度</button></div></div>
    <div class="fb-form-row"><label>度量</label><div class="ctl">
      <div v-for="(m,i) in meas()" :key="i" style="display:flex;gap:4px;margin-bottom:4px;flex-wrap:wrap">
        <select class="fb-select" :value="m.field" @change="setMeas(i,'field',$event.target.value)">
          <option value="">选列/表达式</option><option v-for="c in dsCols" :key="c.key" :value="c.key">{{ c.title }}</option>
        </select>
        <select class="fb-select" :value="m.agg||'sum'" @change="setMeas(i,'agg',$event.target.value)">
          <option v-for="a in ['sum','avg','count','count_distinct','min','max']" :key="a" :value="a">{{a}}</option>
        </select>
        <input class="fb-input" style="width:80px" placeholder="别名 as" :value="m.as" @change="setMeas(i,'as',$event.target.value)" />
        <input class="fb-input" style="width:80px" placeholder="标题" :value="m.title" @change="setMeas(i,'title',$event.target.value)" />
        <input class="fb-input" style="flex:1;min-width:120px" placeholder="或表达式 expr（如 sum(a)/sum(b)）" :value="m.expr" @change="setMeas(i,'expr',$event.target.value)" />
        <button class="fb-btn small" @click="delMeas(i)">删</button>
      </div>
      <button class="fb-btn small" @click="addMeas">+ 度量</button></div></div>
    <div class="fb-form-row"><label>筛选</label><div class="ctl">
      <div v-for="(f,i) in filts()" :key="i" style="display:flex;gap:4px;margin-bottom:4px">
        <select class="fb-select" :value="f.field" @change="setFilt(i,'field',$event.target.value)">
          <option value="">选列</option><option v-for="c in dsCols" :key="c.key" :value="c.key">{{ c.title }}</option>
        </select>
        <select class="fb-select" :value="f.op" @change="setFilt(i,'op',$event.target.value)">
          <option v-for="o in ['eq','ne','gt','gte','lt','lte','in','nin','between','like','isnull','notnull']" :key="o" :value="o">{{o}}</option>
        </select>
        <input class="fb-input" style="flex:1" placeholder="值，支持 $today / $filter.xxx / [a,b]" :value="Array.isArray(f.value)?JSON.stringify(f.value):f.value" @change="setFilt(i,'value',$event.target.value)" />
        <button class="fb-btn small" @click="delFilt(i)">删</button>
      </div>
      <button class="fb-btn small" @click="addFilt">+ 筛选</button></div></div>
    <div class="fb-form-row"><label>排序</label><div class="ctl">
      <input class="fb-input" style="width:100%" placeholder='如 [{"by":"date","dir":"desc"}]'
             :value="JSON.stringify(q.sort||[])" @change="set('sort',(()=>{try{return JSON.parse($event.target.value)}catch(e){return undefined}})())" /></div></div>
    <div class="fb-form-row"><label>行数上限</label><div class="ctl">
      <input type="number" class="fb-input" style="width:100%" :value="q.limit" @change="set('limit',$event.target.value?Number($event.target.value):undefined)" /></div></div>
  </div>`
}

// 控件属性面板
const WidgetProps = {
  props: { widget: Object, datasets: Array, types: Array },
  emits: ['save', 'delete', 'close'],
  components: { SchemaForm, JsonField, QueryEditor, WidgetCard },
  data: () => ({ form: null, tab: 'basic', valid: true, preview: null, saving: false }),
  mounted() { this.form = deepClone(this.widget) },
  watch: { widget() { this.form = deepClone(this.widget); this.preview = null; this.tab = 'basic' } },
  computed: {
    typeSchema() {
      const t = (this.types || []).find(x => x.type === this.form.type)
      return t && t.propsSchema ? t.propsSchema : { type: 'object', properties: {} }
    },
    ctx() { return { datasets: (this.datasets || []).map(d => d.id) } }
  },
  methods: {
    async runPreview() {
      try {
        this.preview = await adminApi.previewQuery(this.form.query || this.form.queries || {})
        toast('预览成功', 'ok')
      } catch (e) { this.preview = null; toastError(e) }
    },
    async save() {
      if (!this.valid) { toast('JSON 存在语法错误', 'error'); return }
      this.saving = true
      this.$emit('save', this.form)
      this.saving = false
    }
  },
  template: `
  <div v-if="form">
    <div class="fb-toolbar" style="border-bottom:1px solid var(--fb-border);padding-bottom:8px">
      <button class="fb-btn small" :class="{primary:tab==='basic'}" @click="tab='basic'">基本</button>
      <button class="fb-btn small" :class="{primary:tab==='query'}" @click="tab='query'">查询</button>
      <button class="fb-btn small" :class="{primary:tab==='json'}" @click="tab='json'">高级 JSON</button>
      <div class="spacer"></div>
      <button class="fb-btn small" @click="runPreview">预览数据</button>
    </div>

    <template v-if="tab==='basic'">
      <div class="fb-form-row"><label>类型</label><div class="ctl">{{ widgetTitle(form.type) }}（{{ form.type }}）</div></div>
      <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" /></div></div>
      <div class="fb-form-row"><label>栅格</label><div class="ctl" style="display:flex;gap:6px">
        <input type="number" class="fb-input" style="width:56px" v-model.number="form.grid.x" title="x" />
        <input type="number" class="fb-input" style="width:56px" v-model.number="form.grid.y" title="y" />
        <input type="number" class="fb-input" style="width:56px" v-model.number="form.grid.w" title="w" min="1" max="12" />
        <input type="number" class="fb-input" style="width:56px" v-model.number="form.grid.h" title="h" min="1" /></div></div>
      <div class="fb-form-row"><label>样式覆盖</label><div class="ctl">
        <textarea class="fb-textarea" style="width:100%" rows="2" placeholder='{"accent":"#..","fontScale":1.2}'
          :value="JSON.stringify(form.style||null)" @change="(()=>{try{form.style=JSON.parse($event.target.value||'null')}catch(e){}})()"></textarea></div></div>
      <SchemaForm :schema="typeSchema" v-model="form.props" :context="ctx" />
    </template>

    <template v-else-if="tab==='query'">
      <QueryEditor v-model="form.query" :datasets="datasets" />
      <div class="fb-muted">多查询可在「高级 JSON」中编辑 queries 字段。</div>
    </template>

    <template v-else>
      <JsonField v-model="form" @valid="v=>valid=v" />
    </template>

    <div v-if="preview" style="margin:10px 0;border:1px solid var(--fb-border);border-radius:2px;max-height:200px;overflow:auto">
      <table class="fb-table">
        <thead><tr><th v-for="c in (preview.columns||preview.main&&preview.main.columns||[])" :key="c.key||c">{{ c.title||c.key||c }}</th></tr></thead>
        <tbody><tr v-for="(r,i) in (preview.rows||preview.main&&preview.main.rows||[]).slice(0,50)" :key="i">
          <td v-for="c in (preview.columns||preview.main&&preview.main.columns||[])" :key="c.key||c">{{ Array.isArray(r)?r[(preview.columns||preview.main.columns).indexOf(c)]:r[c.key||c] }}</td>
        </tr></tbody>
      </table>
    </div>
    <div v-if="preview" style="height:220px;border:1px solid var(--fb-border);border-radius:2px;margin-bottom:10px">
      <WidgetCard :widget="form" :previewData="preview" :theme="state.theme" :edit="true" />
    </div>

    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
      <button class="fb-btn danger" @click="$emit('delete')">删除控件</button>
      <button class="fb-btn" @click="$emit('close')">关闭</button>
      <button class="fb-btn primary" :disabled="saving||!valid" @click="save">保存控件</button>
    </div>
  </div>`,
  setup() { return { widgetTitle, state } }
}

// 页面编辑抽屉（改名/演示设置/筛选器）
const PageDrawer = {
  props: { page: Object, datasets: Array },
  emits: ['close', 'saved'],
  components: { Drawer },
  data() { return { form: JSON.parse(JSON.stringify(this.page)), saving: false } },
  methods: {
    async save() {
      this.saving = true
      try {
        await adminApi.updatePage(this.page.id, { title: this.form.title, play: this.form.play, filters: this.form.filters })
        toast('页面已保存', 'ok'); this.$emit('saved'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.saving = false
    },
    addFilter() { this.form.filters = [...(this.form.filters || []), { key: '', type: 'enum', title: '', options: [] }] }
  },
  template: `
  <Drawer :title="'页面设置：'+page.id" @close="$emit('close')">
    <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="form.title" /></div></div>
    <div class="fb-form-row"><label>参与轮播</label><div class="ctl">
      <input type="checkbox" class="fb-checkbox" :checked="!form.play||form.play.include!==false" @change="form.play={...(form.play||{}),include:$event.target.checked}" /></div></div>
    <div class="fb-form-row"><label>轮播时长(秒)</label><div class="ctl">
      <input type="number" class="fb-input" style="width:100%" :value="form.play&&form.play.duration" @change="form.play={...(form.play||{}),duration:Number($event.target.value)||undefined}" /></div></div>
    <div class="fb-form-row"><label>筛选器</label><div class="ctl">
      <div v-for="(f,i) in form.filters||[]" :key="i" style="display:flex;gap:4px;margin-bottom:4px;flex-wrap:wrap">
        <input class="fb-input" style="width:80px" v-model="f.key" placeholder="key" />
        <input class="fb-input" style="width:90px" v-model="f.title" placeholder="标题" />
        <select class="fb-select" v-model="f.type"><option value="enum">枚举</option><option value="date">日期</option><option value="dateRange">日期区间</option></select>
        <input class="fb-input" style="flex:1;min-width:100px" :value="(f.options||[]).join(',')" @change="f.options=$event.target.value.split(',').map(s=>s.trim()).filter(Boolean)" placeholder="选项,逗号分隔" />
        <label style="display:flex;align-items:center;gap:2px"><input type="checkbox" class="fb-checkbox" v-model="f.multiple" />多选</label>
        <button class="fb-btn small" @click="form.filters.splice(i,1)">删</button>
      </div>
      <button class="fb-btn small" @click="addFilter">+ 筛选器</button></div></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="saving" @click="save">保存</button>
    </div>
  </Drawer>`
}

export const PagesSection = {
  components: { BoardGrid, WidgetProps, ConfirmName, Modal, PageDrawer },
  data: () => ({
    pages: [], cur: null, widgets: [], types: [], datasets: [],
    selected: null, pageDrawer: false, delPage: null, delWidget: null,
    newPage: false, newPageForm: { id: '', title: '' }
  }),
  async mounted() { await this.reload() },
  provide() { return { fbFilters: () => ({}) } },
  methods: {
    async reload() {
      try {
        const [pages, types, datasets] = await Promise.all([
          adminApi.pages(), adminApi.widgetTypes().catch(() => []), adminApi.datasets().catch(() => [])
        ])
        this.pages = pages || []
        this.types = types || []
        this.datasets = datasets || []
        if (this.cur) this.cur = this.pages.find(p => p.id === this.cur.id) || null
        if (!this.cur && this.pages.length) await this.selectPage(this.pages[0])
      } catch (e) { toastError(e) }
    },
    async selectPage(p) {
      this.cur = p
      this.selected = null
      try {
        // 页面完整定义含 widgets
        const def = await api(`/api/board/pages/${p.id}`).catch(() => null)
        this.widgets = def && def.widgets ? def.widgets.map(w => ({ ...w, grid: { x: 0, y: 0, w: 4, h: 4, ...w.grid } })) : (await adminApi.widgets(p.id) || [])
      } catch (e) { toastError(e) }
    },
    typeList() { return listWidgetTypes(this.types) },
    async createPage() {
      if (!/^[a-z][a-z0-9_-]{0,39}$/.test(this.newPageForm.id) || !this.newPageForm.title) { toast('页面 id 与标题必填', 'error'); return }
      try {
        await adminApi.createPage({ id: this.newPageForm.id, title: this.newPageForm.title, play: { include: true, duration: 30 }, filters: [] })
        toast('页面已创建', 'ok'); this.newPage = false; this.newPageForm = { id: '', title: '' }; await this.reload()
      } catch (e) { toastError(e) }
    },
    async movePage(i, dir) {
      const j = i + dir
      if (j < 0 || j >= this.pages.length) return
      try {
        await adminApi.updatePage(this.pages[i].id, { sort: j })
        await adminApi.updatePage(this.pages[j].id, { sort: i })
        await this.reload()
      } catch (e) { toastError(e) }
    },
    async confirmDelPage() {
      try {
        await adminApi.deletePage(this.delPage.id)
        toast('页面已删除', 'ok'); this.delPage = null; this.cur = null; await this.reload()
      } catch (e) { toastError(e) }
    },
    async onDropNew({ type, x, y }) {
      if (!this.cur) return
      try {
        const w = { id: uid('w'), pageId: this.cur.id, type, title: widgetTitle(type), grid: { x, y, w: 4, h: 4 }, query: {}, props: {} }
        await adminApi.createWidget(w)
        this.widgets.push(w)
        this.selected = w.id
      } catch (e) { toastError(e) }
    },
    async onGridChange({ id, grid }) {
      const w = this.widgets.find(x => x.id === id)
      if (!w) return
      try { await adminApi.updateWidget(id, { grid }) } catch (e) { toastError(e) }
    },
    async saveWidget(form) {
      try {
        await adminApi.updateWidget(form.id, form)
        const i = this.widgets.findIndex(x => x.id === form.id)
        if (i >= 0) this.widgets[i] = deepClone(form)
        toast('控件已保存', 'ok')
      } catch (e) { toastError(e) }
    },
    async confirmDelWidget() {
      try {
        await adminApi.deleteWidget(this.delWidget.id)
        this.widgets = this.widgets.filter(w => w.id !== this.delWidget.id)
        this.selected = null; this.delWidget = null
        toast('控件已删除', 'ok')
      } catch (e) { toastError(e) }
    }
  },
  computed: {
    selectedWidget() { return this.widgets.find(w => w.id === this.selected) }
  },
  template: `
  <div>
    <div class="fb-section-title">页面与控件</div>
    <div class="fb-toolbar">
      <select class="fb-select" style="min-width:200px" :value="cur&&cur.id" @change="selectPage(pages.find(p=>p.id===$event.target.value))">
        <option v-for="p in pages" :key="p.id" :value="p.id">{{ p.title }}（{{ p.id }}）</option>
      </select>
      <button class="fb-btn small" @click="newPage=true">+ 新增页面</button>
      <template v-if="cur">
        <button class="fb-btn small" @click="pageDrawer=true">页面设置</button>
        <button class="fb-btn small" :disabled="curIdx<=0" @click="movePage(curIdx,-1)">上移</button>
        <button class="fb-btn small" :disabled="curIdx>=pages.length-1" @click="movePage(curIdx,1)">下移</button>
        <button class="fb-btn small danger" @click="delPage=cur">删除页面</button>
      </template>
    </div>
    <div v-if="cur" style="display:flex;gap:14px">
      <div style="flex:1;min-width:0">
        <BoardGrid :widgets="widgets" :edit="true" :selectedId="selected"
                   @select="id=>selected=id" @move="onGridChange" @resize="onGridChange" @drop-new="onDropNew" />
      </div>
      <div style="width:320px;flex-shrink:0">
        <div class="fb-card" style="padding:12px;margin-bottom:12px">
          <div class="fb-muted" style="margin-bottom:8px">控件面板（拖入画布）</div>
          <div v-for="t in typeList()" :key="t.type" class="fb-palette-item" draggable="true"
               @dragstart="e=>e.dataTransfer.setData('fb-widget-type',t.type)">
            {{ t.title }}<div class="t">{{ t.type }}</div>
          </div>
        </div>
        <div class="fb-card" style="padding:12px" v-if="selectedWidget">
          <div class="fb-muted" style="margin-bottom:8px">控件属性：{{ selectedWidget.id }}</div>
          <WidgetProps :widget="selectedWidget" :datasets="datasets" :types="types"
                       @save="saveWidget" @delete="delWidget=selectedWidget" @close="selected=null" />
        </div>
        <div v-else class="fb-card fb-muted" style="padding:12px">点击画布中的控件编辑属性；拖拽控件标题区域移动，右下角手柄缩放。</div>
      </div>
    </div>
    <div v-if="!pages.length" class="fb-widget-state" style="height:300px">还没有页面，点击「新增页面」。</div>

    <Modal v-if="newPage" title="新增页面" @close="newPage=false">
      <div class="fb-form-row"><label>页面 ID</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.id" placeholder="如 quality" /></div></div>
      <div class="fb-form-row"><label>标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.title" placeholder="如 质量看板" /></div></div>
      <template #foot>
        <button class="fb-btn" @click="newPage=false">取消</button>
        <button class="fb-btn primary" @click="createPage">创建</button>
      </template>
    </Modal>
    <PageDrawer v-if="pageDrawer&&cur" :page="cur" :datasets="datasets" @close="pageDrawer=false" @saved="reload" />
    <ConfirmName v-if="delPage" :title="'删除页面 '+delPage.id" :message="'将删除页面「'+delPage.title+'」及其中全部控件。'"
                 :name="delPage.id" label="删除" @close="delPage=null" @confirm="confirmDelPage" />
    <ConfirmName v-if="delWidget" :title="'删除控件 '+delWidget.id" :message="'将删除控件「'+(delWidget.title||delWidget.id)+'」。'"
                 :name="delWidget.id" label="删除" @close="delWidget=null" @confirm="confirmDelWidget" />
  </div>`,
  computed: {
    selectedWidget() { return this.widgets.find(w => w.id === this.selected) },
    curIdx() { return this.pages.findIndex(p => this.cur && p.id === this.cur.id) }
  }
}
