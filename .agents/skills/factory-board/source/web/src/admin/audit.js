// 管理端 - 审计与快照
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { ConfirmName, Pager } from '../ui.js'
import { fmtDateTime } from '../util.js'

export const AuditSection = {
  components: { ConfirmName, Pager },
  data: () => ({
    logs: [], total: 0, page: 1, pageSize: 50, pages: 1,
    channel: '', action: '', snapshots: [], restoreTarget: null, tab: 'audit'
  }),
  async mounted() { this.load(); this.loadSnaps() },
  methods: {
    async load() {
      try {
        const params = { page: this.page, pageSize: this.pageSize }
        if (this.channel) params.channel = this.channel
        if (this.action) params.action = this.action
        const res = await adminApi.audit(params)
        this.logs = (res && res.rows) || res || []
        this.total = (res && res.total) || this.logs.length
        this.pages = Math.max(1, Math.ceil(this.total / this.pageSize))
      } catch (e) { toastError(e) }
    },
    async loadSnaps() {
      try { this.snapshots = await adminApi.snapshots() || [] } catch (e) { toastError(e) }
    },
    async doRestore() {
      try {
        await adminApi.restoreSnapshot(this.restoreTarget.id)
        toast('快照已恢复', 'ok'); this.restoreTarget = null; this.loadSnaps()
      } catch (e) { toastError(e) }
    },
    fmtSize(n) { return n ? (n / 1024 / 1024).toFixed(1) + ' MB' : '—' }
  },
  template: `
  <div>
    <div class="fb-section-title">审计与快照</div>
    <div class="fb-toolbar" style="border-bottom:1px solid var(--fb-border);padding-bottom:8px">
      <button class="fb-btn small" :class="{primary:tab==='audit'}" @click="tab='audit'">审计日志</button>
      <button class="fb-btn small" :class="{primary:tab==='snap'}" @click="tab='snap'">快照</button>
    </div>

    <template v-if="tab==='audit'">
      <div class="fb-toolbar">
        <select class="fb-select" v-model="channel" @change="page=1;load()">
          <option value="">全部渠道</option>
          <option v-for="c in ['admin','excel','agent','system']" :key="c" :value="c">{{ c }}</option>
        </select>
        <input class="fb-input" placeholder="操作类型筛选" v-model="action" @change="page=1;load()" />
        <div class="spacer"></div>
        <span class="fb-muted">共 {{ total }} 条</span>
      </div>
      <table class="fb-table">
        <thead><tr><th>时间</th><th>操作者</th><th>渠道</th><th>操作</th><th>对象</th><th>摘要</th></tr></thead>
        <tbody>
          <tr v-for="l in logs" :key="l.id">
            <td class="num">{{ fmtDateTime(l.ts) }}</td><td>{{ l.actor }}</td><td>{{ l.channel }}</td>
            <td>{{ l.action }}</td><td>{{ l.target }}</td><td>{{ l.summary }}</td>
          </tr>
          <tr v-if="!logs.length"><td colspan="6" class="fb-muted" style="text-align:center;padding:24px">暂无审计记录</td></tr>
        </tbody>
      </table>
      <div style="display:flex;justify-content:flex-end;margin-top:8px"><Pager :page="page" :pages="pages" @go="p=>{page=p;load()}" /></div>
    </template>

    <template v-else>
      <table class="fb-table">
        <thead><tr><th>时间</th><th>原因</th><th>大小</th><th>文件</th><th style="width:120px">操作</th></tr></thead>
        <tbody>
          <tr v-for="s in snapshots" :key="s.id">
            <td class="num">{{ fmtDateTime(s.ts) }}</td><td>{{ s.reason }}</td>
            <td class="num">{{ fmtSize(s.size) }}</td><td class="fb-muted">{{ s.file }}</td>
            <td><button class="fb-btn small danger" @click="restoreTarget=s">恢复</button></td>
          </tr>
          <tr v-if="!snapshots.length"><td colspan="5" class="fb-muted" style="text-align:center;padding:24px">暂无快照</td></tr>
        </tbody>
      </table>
    </template>

    <ConfirmName v-if="restoreTarget" :title="'恢复快照 #'+restoreTarget.id"
      :message="'将回滚到 '+fmtDateTime(restoreTarget.ts)+' 的状态。恢复前系统会自动为当前状态创建新快照。请输入快照 ID 确认。'"
      :name="String(restoreTarget.id)" label="恢复" @close="restoreTarget=null" @confirm="doRestore" />
  </div>`,
  setup() { return { fmtDateTime } }
}
