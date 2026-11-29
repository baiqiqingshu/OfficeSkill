// 管理端外壳：左侧导航（带图标）+ 内容区
import { state, loadBoard, toastError, toggleTheme } from '../store.js'
import { Icon } from '../icons.js'
import { ErrorState } from '../ui.js'
import { DataSection } from './data.js'
import { PagesSection } from './pages.js'
import { EditorSection } from './editor.js'
import { ExcelSection } from './excel.js'
import { AgentSection } from './agent.js'
import { AuditSection } from './audit.js'
import { SettingsSection } from './settings.js'

const NAV = [
  { key: 'editor', title: '界面编辑', icon: 'edit', group: '看板' },
  { key: 'pages', title: '页面与控件', icon: 'layers', group: '看板' },
  { key: 'data', title: '数据', icon: 'database', group: '数据' },
  { key: 'excel', title: 'Excel', icon: 'excel', group: '数据' },
  { key: 'agent', title: 'Agent 协作', icon: 'bot', group: '系统' },
  { key: 'audit', title: '审计与快照', icon: 'history', group: '系统' },
  { key: 'settings', title: '设置', icon: 'settings', group: '系统' }
]

export const AdminView = {
  components: { Icon, ErrorState, DataSection, PagesSection, EditorSection, ExcelSection, AgentSection, AuditSection, SettingsSection },
  data: () => ({ board: null, err: null }),
  computed: {
    section() {
      const s = this.$route.params.section
      return NAV.some(n => n.key === s) ? s : 'data'
    },
    dark() { return state.theme === 'graphite' },
    groups() {
      const out = []
      for (const n of NAV) {
        let g = out.find(x => x.name === n.group)
        if (!g) { g = { name: n.group, items: [] }; out.push(g) }
        g.items.push(n)
      }
      return out
    }
  },
  async mounted() { await this.load() },
  methods: {
    async load() {
      this.err = null
      try {
        this.board = await loadBoard()
        document.title = (this.board.title || '工业看板') + ' · 管理'
        if (this.board.pendingUpgrade || (this.board.settings && this.board.settings.pendingUpgrade)) {
          toastError({ message: '检测到新版看板定义，请到「设置」应用升级' })
        }
      } catch (e) { this.err = e }
    },
    go(k) { this.$router.push('/admin/' + k) },
    toggleTheme
  },
  template: `
  <div class="fb-admin">
    <nav class="fb-admin-nav" aria-label="管理端导航">
      <div class="brand"><span class="logo"><Icon name="dashboard" :size="18" /></span><span class="nm" :title="board&&board.title">{{ (board&&board.title)||'看板管理' }}</span></div>
      <template v-for="g in groups" :key="g.name">
        <div class="grp">{{ g.name }}</div>
        <a v-for="n in g.items" :key="n.key" class="item" :class="{active: section===n.key}" :href="'/admin/'+n.key" :aria-current="section===n.key ? 'page' : undefined"
           @click.prevent="go(n.key)"><Icon :name="n.icon" :size="17" />{{ n.title }}</a>
      </template>
      <div class="grow"></div>
      <a class="item" href="/" @click.prevent="toggleTheme"><Icon :name="dark ? 'sun' : 'moon'" :size="17" />{{ dark ? '浅色主题' : '深色主题' }}</a>
      <a class="item" href="/" @click.prevent="$router.push('/')"><Icon name="home" :size="17" />返回看板</a>
    </nav>
    <main class="fb-admin-main" :class="{wide: section==='editor'}">
      <ErrorState v-if="err" style="min-height:60vh" title="无法打开管理端" :message="err.message + '（远程访问请使用 /admin?token=你的令牌）'" retry @retry="load" />
      <template v-else-if="board">
        <EditorSection v-if="section==='editor'" />
        <DataSection v-else-if="section==='data'" />
        <PagesSection v-else-if="section==='pages'" />
        <ExcelSection v-else-if="section==='excel'" />
        <AgentSection v-else-if="section==='agent'" />
        <AuditSection v-else-if="section==='audit'" />
        <SettingsSection v-else-if="section==='settings'" />
      </template>
    </main>
  </div>`,
  setup() { return { state } }
}
