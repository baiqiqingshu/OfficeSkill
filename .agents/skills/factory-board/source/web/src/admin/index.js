// 管理端外壳：左侧导航 + 六个板块
import { state, loadBoard, toastError } from '../store.js'
import { DataSection } from './data.js'
import { PagesSection } from './pages.js'
import { ExcelSection } from './excel.js'
import { AgentSection } from './agent.js'
import { AuditSection } from './audit.js'
import { SettingsSection } from './settings.js'

const NAV = [
  { key: 'data', title: '数据' },
  { key: 'pages', title: '页面与控件' },
  { key: 'excel', title: 'Excel' },
  { key: 'agent', title: 'Agent 协作' },
  { key: 'audit', title: '审计与快照' },
  { key: 'settings', title: '设置' }
]

export const AdminView = {
  components: { DataSection, PagesSection, ExcelSection, AgentSection, AuditSection, SettingsSection },
  data: () => ({ section: 'data', board: null, err: null }),
  async mounted() {
    const m = this.$route.path.match(/\/admin\/?(\w+)?/)
    if (m && m[1] && NAV.some(n => n.key === m[1])) this.section = m[1]
    try {
      this.board = state.board || await loadBoard()
      if (this.board.pendingUpgrade || (this.board.settings && this.board.settings.pendingUpgrade)) {
        toastError({ message: '检测到新版看板定义，请到「设置」应用升级' })
      }
    } catch (e) { this.err = e }
  },
  watch: {
    section(v) { this.$router.replace('/admin/' + v) },
    '$route.params.section'(v) { if (v && NAV.some(n => n.key === v)) this.section = v }
  },
  methods: {
    navClass(k) { return { active: this.section === k } }
  },
  template: `
  <div class="fb-admin">
    <nav class="fb-admin-nav">
      <div class="brand">{{ (board&&board.title)||'看板管理' }}</div>
      <a v-for="n in navItems" :key="n.key" :class="{active:section===n.key}" @click="section=n.key">{{ n.title }}</a>
      <a style="margin-top:16px;color:var(--fb-text-2)" @click="$router.push('/')">← 返回看板</a>
    </nav>
    <main class="fb-admin-main">
      <div v-if="err" class="fb-widget-state error" style="height:60vh">
        {{ err.message }}<br/><br/>
        <span class="fb-muted">远程访问请使用 /admin?token=你的令牌</span>
      </div>
      <DataSection v-else-if="section==='data'" />
      <PagesSection v-else-if="section==='pages'" />
      <ExcelSection v-else-if="section==='excel'" />
      <AgentSection v-else-if="section==='agent'" />
      <AuditSection v-else-if="section==='audit'" />
      <SettingsSection v-else-if="section==='settings'" />
    </main>
  </div>`,
  setup() { return { navItems: NAV, state } }
}
