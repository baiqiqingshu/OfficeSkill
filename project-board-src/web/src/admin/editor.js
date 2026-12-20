// 管理端 - 界面编辑：直接在看板页面上增删控件、移动/缩放、改标题、增删页面；
// 原始数据（明细表）单元格可就地修改，聚合控件可“查看/编辑数据来源”。所有修改即时持久化并给出 Toast。
import { adminApi } from '../api.js'
import { state, toast, toastError, loadBoard, loadWidgetData, orderPages, hasQuery } from '../store.js'
import { BoardGrid, PageFilters } from '../components.js'
import { Modal, Confirm, ConfirmName, Skeleton, EmptyState, MoreMenu } from '../ui.js'
import { Icon } from '../icons.js'
import { RowsDrawer } from '../rowedit.js'
import { isRawRowsWidget, widgetTitle } from '../widgets.js'
import { deepClone } from '../util.js'
import { WidgetDrawer, WidgetWizard, PageDrawer, newWidgetId, nextGridY } from './pages.js'

export const EditorSection = {
  components: { BoardGrid, PageFilters, WidgetDrawer, WidgetWizard, PageDrawer, RowsDrawer, Modal, Confirm, ConfirmName, Skeleton, EmptyState, MoreMenu, Icon },
  data: () => ({
    loading: true, pages: [], types: [], datasets: [], curId: '', widgets: [], selectedId: null,
    drawerWidget: null, sourceWidget: null, wizard: false, pageDrawer: false,
    delWidget: null, delPage: null, newPage: false, newPageForm: { id: '', title: '' }, busy: false
  }),
  provide() {
    return { fbFilters: () => state.filters, fbDatasets: () => this.datasets }
  },
  computed: {
    cur() { return this.pages.find(p => p.id === this.curId) || null },
    tabMenu() { return [{ key: 'settings', label: '页面设置', icon: 'settings' }, { divider: true }, { key: 'del', label: '删除页面', icon: 'trash', danger: true }] }
  },
  async mounted() {
    state.filters = {}
    this._onKey = e => { if (e.key === 'Escape' && !document.querySelector('.fb-mask, .fb-pop, .fb-drawer')) this.selectedId = null }
    window.addEventListener('keydown', this._onKey)
    await this.reload(this.$route.query.page)
    this.loading = false
  },
  beforeUnmount() { window.removeEventListener('keydown', this._onKey) },
  watch: {
    '$route.query.page'(v) { if (v && v !== this.curId && this.pages.some(p => p.id === v)) this.switchTo(v) }
  },
  methods: {
    // 重新读取页面定义（含控件）与数据集
    async reload(wantId) {
      try {
        const [pages, types, datasets] = await Promise.all([
          adminApi.pages(), adminApi.widgetTypes().catch(() => []), adminApi.datasets().catch(() => [])
        ])
        this.pages = orderPages(pages || []); this.types = types || []; this.datasets = datasets || []
        const id = [wantId, this.curId].find(x => x && this.pages.some(p => p.id === x)) || (this.pages[0] && this.pages[0].id) || ''
        this.applyPage(id)
      } catch (e) { toastError(e) }
    },
    applyPage(id) {
      this.curId = id
      this.widgets = this.cur ? (this.cur.widgets || []).map(w => ({ ...w, grid: { x: 0, y: 0, w: 4, h: 4, ...(w.grid || {}) } })) : []
      state.page = this.cur ? { ...this.cur, widgets: this.widgets } : null
      if (!this.widgets.some(w => w.id === this.selectedId)) this.selectedId = null
      this.refreshData()
    },
    refreshData(skipRaw) {
      for (const w of this.widgets) {
        if (w.type === 'panel') {
          for (const c of w.props?.widgets || []) if (c.id && hasQuery(c)) loadWidgetData(c, state.filters)
        }
        if (!hasQuery(w) || (skipRaw && isRawRowsWidget(w))) continue
        loadWidgetData(w, state.filters)
      }
    },
    switchTo(id) {
      if (id === this.curId) return
      state.filters = {}
      this.applyPage(id)
      this.$router.replace({ path: '/admin/editor', query: { page: id } })
    },
    onFilter(f) { state.filters = f; this.refreshData() },
    async syncBoard() { try { await loadBoard() } catch (e) { /* 页头会在下次进入时再取 */ } },
    // ---- 控件：布局 / 增删改 ----
    async onLayout(changes) {
      if (!changes.length) return
      for (const c of changes) { const w = this.widgets.find(x => x.id === c.id); if (w) w.grid = c.grid }
      try {
        for (const c of changes) await adminApi.updateWidget(c.id, { grid: c.grid })
        toast('布局已保存', 'ok', 1600)
      } catch (e) { toastError(e); await this.reload() }
    },
    async saveWidget(form) {
      try {
        await adminApi.updateWidget(form.id, form)
        toast('控件已保存', 'ok'); this.drawerWidget = null
        await this.reload()
      } catch (e) { toastError(e) }
    },
    async duplicate(w) {
      try {
        const copy = deepClone(w)
        copy.id = newWidgetId(this.widgets.map(x => x.id))
        copy.title = (w.title || widgetTitle(w.type)) + '（副本）'
        copy.grid = { ...copy.grid, y: nextGridY(this.widgets) }
        await adminApi.createWidget({ ...copy, pageId: this.curId })
        toast('已复制控件', 'ok'); await this.reload(); this.selectedId = copy.id
      } catch (e) { toastError(e) }
    },
    async confirmDelWidget() {
      const w = this.delWidget; this.delWidget = null
      try {
        await adminApi.deleteWidget(w.id)
        toast('控件已删除', 'ok'); this.drawerWidget = null; await this.reload()
      } catch (e) { toastError(e) }
    },
    async onCreated(w, openEdit) {
      await this.reload()
      this.selectedId = w.id
      if (openEdit) this.drawerWidget = this.widgets.find(x => x.id === w.id) || null
      this.$nextTick(() => {
        const el = document.querySelector('.cell.selected')
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    },
    onDataChanged() { this.refreshData(true) },
    onSourceSaved() { this.refreshData() },
    // ---- 页面 ----
    async createPage() {
      const f = this.newPageForm
      if (!/^[a-z][a-z0-9_]{0,39}$/.test(f.id) || !f.title.trim()) { toast('页面 ID 须为小写字母开头（可含数字、下划线），标题必填', 'error'); return }
      this.busy = true
      try {
        await adminApi.createPage({ id: f.id, title: f.title.trim(), play: { include: true }, filters: [], widgets: [] })
        toast('页面已创建', 'ok'); this.newPage = false; const id = f.id; this.newPageForm = { id: '', title: '' }
        await this.reload(id); this.switchTo(id); this.syncBoard()
      } catch (e) { toastError(e) }
      this.busy = false
    },
    async confirmDelPage() {
      const p = this.delPage; this.delPage = null
      try {
        await adminApi.deletePage(p.id)
        toast('页面已删除', 'ok'); this.curId = ''; await this.reload(); this.syncBoard()
      } catch (e) { toastError(e) }
    },
    onTabMenu(p, it) {
      if (p.id !== this.curId) this.switchTo(p.id)
      if (it.key === 'settings') this.pageDrawer = true
      else if (it.key === 'del') this.delPage = p
    },
    async pageSaved() { await this.reload(); this.syncBoard() },
    done() { this.$router.push(this.curId ? '/p/' + this.curId : '/') },
    nextY() { return nextGridY(this.widgets) },
    ids() { return this.widgets.map(w => w.id) }
  },
  template: `
  <div>
    <div class="fb-editor-bar">
      <span class="badge"><Icon name="edit" :size="14" />编辑模式</span>
      <div class="fb-editor-tabs" role="tablist" aria-label="页面">
        <div v-for="p in pages" :key="p.id" class="fb-editor-tab" role="tab" :aria-selected="p.id===curId" :class="{active: p.id===curId}" @click="switchTo(p.id)">
          {{ p.title }}
          <MoreMenu small :items="tabMenu" label="页面操作" @select="it=>onTabMenu(p,it)" />
        </div>
        <button class="fb-btn small text" @click="newPage=true"><Icon name="plus" :size="13" />新增页面</button>
      </div>
      <button class="fb-btn" :disabled="!cur" @click="wizard=true"><Icon name="plus" :size="14" />添加控件</button>
      <button class="fb-btn primary" @click="done"><Icon name="check" :size="14" />完成</button>
    </div>

    <div class="fb-board">
      <Skeleton v-if="loading" :lines="8" style="margin-top:24px" />
      <template v-else-if="cur">
        <div class="fb-banner" style="margin-bottom:12px"><Icon class="ico" name="info" :size="16" />
          <span>鼠标移到控件上会出现工具条：拖动手柄移动、右下角或按钮调整大小、铅笔修改标题与查询。所有修改会立即保存。明细表的单元格可直接修改。</span></div>
        <PageFilters :defs="cur.filters" @change="onFilter" />
        <BoardGrid :widgets="widgets" edit :selectedId="selectedId"
                   @select="id=>selectedId=id" @layout="onLayout" @filter="(k,v)=>{ const f={...state.filters}; if(v===undefined) delete f[k]; else f[k]=v; onFilter(f) }"
                   @edit-widget="w=>drawerWidget=w" @edit-source="w=>sourceWidget=w" @duplicate="duplicate" @delete="w=>delWidget=w"
                   @data-changed="onDataChanged" @add="wizard=true" />
      </template>
      <EmptyState v-else style="min-height:60vh" icon="layers" title="还没有页面" desc="先新建一个页面，再往里添加控件。">
        <button class="fb-btn primary" @click="newPage=true"><Icon name="plus" :size="14" />新增页面</button>
      </EmptyState>
    </div>

    <WidgetDrawer v-if="drawerWidget" :widget="drawerWidget" :datasets="datasets" :types="types" @save="saveWidget" @delete="delWidget=drawerWidget" @close="drawerWidget=null" />
    <RowsDrawer v-if="sourceWidget" :widget="sourceWidget" @close="sourceWidget=null" @saved="onSourceSaved" />
    <WidgetWizard v-if="wizard" :datasets="datasets" :types="types" :existingIds="ids()" :pageId="curId" :y="nextY()" @close="wizard=false" @created="onCreated" />
    <PageDrawer v-if="pageDrawer&&cur" :page="cur" :datasets="datasets" @close="pageDrawer=false" @saved="pageSaved" />

    <Modal v-if="newPage" title="新增页面" width="460px" @close="newPage=false">
      <div class="fb-form-row"><label>页面 ID</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.id" placeholder="如 quality（小写字母开头，可含数字、下划线）" /></div></div>
      <div class="fb-form-row"><label>页面标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="newPageForm.title" placeholder="如 质量看板" @keydown.enter="createPage" /></div></div>
      <template #foot>
        <button class="fb-btn" @click="newPage=false">取消</button>
        <button class="fb-btn primary" :disabled="busy" @click="createPage">创建</button>
      </template>
    </Modal>
    <Confirm v-if="delWidget" title="删除控件" :message="'确定删除控件「'+(delWidget.title||delWidget.id)+'」吗？删除后无法撤销。'" confirm-text="删除" danger @close="delWidget=null" @confirm="confirmDelWidget" />
    <ConfirmName v-if="delPage" :title="'删除页面 '+delPage.id" :message="'将删除页面「'+delPage.title+'」及其中全部控件。'" :name="delPage.id" label="删除" @close="delPage=null" @confirm="confirmDelPage" />
  </div>`,
  setup() { return { state } }
}
