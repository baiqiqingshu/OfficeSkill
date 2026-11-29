// 管理端 - 审计与快照
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { ConfirmName, Pager, Select, Tabs } from '../ui.js'
import { debounce, fmtDateTime } from '../util.js'

const CHANNELS = ['admin', 'excel', 'agent', 'system']

export const AuditSection = {
  components: { ConfirmName, Pager, Select, Tabs },
  data: () => ({
    logs: [], total: 0, page: 1, pageSize: 50, pages: 1, loading: false,
    channel: '', action: '', snapshots: [], restoreTarget: null, tab: 'audit'
  }),
  setup() {
    return {
      fmtDateTime, CHANNELS,
      tabs: [{ key: 'audit', label: '审计日志', icon: 'history' }, { key: 'snap', label: '快照', icon: 'save' }]
    }
  },
  created() { this.reload = debounce(() => { this.page = 1; this.load() }, 300) },
  async mounted() { this.load(); this.loadSnaps() },
  methods: {
    async load() {
      this.loading = true
      try {
        const params = { page: this.page, pageSize: this.pageSize }
        if (this.channel) params.channel = this.channel
        if (this.action) params.action = this.action
        const res = await adminApi.audit(params)
        this.logs = (res && res.rows) || res || []
        this.total = (res && res.total) || this.logs.length
        this.pages = Math.max(1, Math.ceil(this.total / this.pageSize))
      } catch (e) { toastError(e) }
      this.loading = false
    },
    async loadSnaps() {
      try { this.snapshots = await adminApi.snapshots() || [] } catch (e) { toastError(e) }
    },
    async doRestore() {
      try {
        await adminApi.restoreSnapshot(this.restoreTarget.id)
        toast('快照已恢复', 'ok'); this.restoreTarget = null; this.loadSnaps(); this.load()
      } catch (e) { toastError(e) }
    },
    fmtSize(n) { return n ? (n / 1024 / 1024).toFixed(1) + ' MB' : '—' }
  },
  template: `
  <div>
    <div class="fb-section-head"><div><div class="fb-section-title">审计与快照</div><div class="fb-section-desc">所有修改都有记录；重要变更前系统会自动创建快照，可一键恢复</div></div></div>
    <div class="fb-toolbar"><Tabs v-model="tab" :items="tabs" /></div>

    <template v-if="tab==='audit'">
      <div class="fb-toolbar">
        <Select style="width:150px" :options="CHANNELS" empty-label="全部渠道" v-model="channel" @change="page=1;load()" />
        <input class="fb-input" style="width:200px" placeholder="按操作类型筛选" v-model="action" @input="reload" />
        <div style="flex:1"></div>
        <span class="fb-muted">共 {{ total }} 条</span>
      </div>
      <div class="fb-table-wrap" style="max-height:calc(100vh - 290px)">
        <table class="fb-table">
          <thead><tr><th>时间</th><th>操作者</th><th>渠道</th><th>操作</th><th>对象</th><th>摘要</th></tr></thead>
          <tbody>
            <tr v-for="l in logs" :key="l.id">
              <td class="num">{{ fmtDateTime(l.ts) }}</td><td>{{ l.actor }}</td><td><span class="fb-tag">{{ l.channel }}</span></td>
              <td>{{ l.action }}</td><td>{{ l.target }}</td><td style="white-space:normal;min-width:200px">{{ l.summary }}</td>
            </tr>
            <tr v-if="!logs.length"><td colspan="6" class="empty">{{ loading ? '加载中…' : '暂无审计记录' }}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="fb-row" style="justify-content:flex-end;margin-top:10px"><Pager :page="page" :pages="pages" @go="p=>{page=p;load()}" /></div>
    </template>

    <template v-else>
      <div class="fb-table-wrap">
        <table class="fb-table">
          <thead><tr><th>时间</th><th>原因</th><th class="num">大小</th><th>文件</th><th style="width:100px">操作</th></tr></thead>
          <tbody>
            <tr v-for="s in snapshots" :key="s.id">
              <td class="num">{{ fmtDateTime(s.ts) }}</td><td>{{ s.reason }}</td>
              <td class="num">{{ fmtSize(s.size) }}</td><td class="fb-muted">{{ s.file }}</td>
              <td><button class="fb-btn small danger" @click="restoreTarget=s">恢复</button></td>
            </tr>
            <tr v-if="!snapshots.length"><td colspan="5" class="empty">暂无快照</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <ConfirmName v-if="restoreTarget" :title="'恢复快照 #'+restoreTarget.id"
      :message="'将回滚到 '+fmtDateTime(restoreTarget.ts)+' 的状态。恢复前系统会自动为当前状态创建新快照。'"
      :name="String(restoreTarget.id)" label="恢复" @close="restoreTarget=null" @confirm="doRestore" />
  </div>`
}
