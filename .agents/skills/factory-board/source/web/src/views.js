// 看板浏览页 / /p/:pageId
import { state, loadBoard, loadPage, refreshPageWidgets, startAutoRefresh, stopAutoRefresh, toastError } from './store.js'
import { PageHeader, PageFilters, BoardGrid } from './components.js'

export const BoardView = {
  components: { PageHeader, PageFilters, BoardGrid },
  data: () => ({ ready: false, fatal: null }),
  async mounted() {
    await this.init()
  },
  beforeUnmount() { stopAutoRefresh() },
  watch: {
    '$route.params.pageId'() { this.init() }
  },
  provide() { return { fbFilters: () => state.filters } },
  methods: {
    async init() {
      try {
        if (!state.board) await loadBoard()
        let pid = this.$route.params.pageId
        const pages = (state.board.pages || [])
        if (!pid) pid = pages.length ? pages[0].id : null
        if (!pid) { this.ready = true; return }
        await loadPage(pid)
        // 从 URL 恢复筛选：?f_line=L1&f_date=2026-01-01,2026-01-31
        const f = {}
        for (const [k, v] of Object.entries(this.$route.query)) {
          if (k.startsWith('f_')) f[k.slice(2)] = v.includes(',') ? v.split(',') : v
        }
        state.filters = f
        refreshPageWidgets()
        startAutoRefresh()
        this.ready = true
      } catch (e) {
        this.fatal = e
        toastError(e)
      }
    },
    onFilterChange(f) {
      state.filters = f
      // 写回 URL
      const q = {}
      for (const [k, v] of Object.entries(f)) q['f_' + k] = Array.isArray(v) ? v.join(',') : v
      this.$router.replace({ query: q })
      refreshPageWidgets()
    },
    onWidgetFilter(k, v) {
      const f = { ...state.filters }
      if (v === undefined) delete f[k]; else f[k] = v
      this.onFilterChange(f)
    }
  },
  template: `
  <div>
    <div v-if="fatal && !ready" class="fb-widget-state error" style="height:70vh">
      看板加载失败：{{ fatal.message }}<br/>请确认看板程序正在运行。
    </div>
    <template v-else>
      <PageHeader />
      <div class="fb-board">
        <PageFilters :defs="state.page && state.page.filters" @change="onFilterChange" />
        <BoardGrid v-if="state.page" :widgets="state.page.widgets||[]" @filter="onWidgetFilter" />
        <div v-else-if="ready" class="fb-widget-state" style="height:60vh">本看板还没有页面，请到管理端添加。</div>
      </div>
    </template>
  </div>`,
  setup() { return { state } }
}
