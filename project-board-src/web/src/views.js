// 看板浏览页 / 与 /p/:pageId
import { state, loadBoard, loadPage, refreshPageWidgets, stopAutoRefresh, toastError } from './store.js'
import { PageHeader, PageFilters, BoardGrid } from './components.js'
import { ErrorState, EmptyState, Skeleton } from './ui.js'

export const BoardView = {
  components: { PageHeader, PageFilters, BoardGrid, ErrorState, EmptyState, Skeleton },
  data: () => ({ ready: false, fatal: null }),
  async mounted() { await this.init(true) },
  beforeUnmount() { this._request = null; stopAutoRefresh() },
  watch: {
    '$route.params.pageId'() { this.init() }
  },
  provide() { return { fbFilters: () => state.filters } },
  methods: {
    async init(reloadBoard) {
      const request = this._request = Symbol()
      const isCurrent = () => this._request === request
      this.fatal = null
      try {
        if (reloadBoard || !state.board) await loadBoard() // 进入页面时重新取看板定义（管理端可能刚改过）
        if (!isCurrent()) return
        let pid = this.$route.params.pageId
        const pages = (state.board.pages || [])
        if (pid && !pages.some(p => p.id === pid)) { this.$router.replace('/'); return }
        if (!pid) pid = pages.length ? pages[0].id : null
        if (!pid) { stopAutoRefresh(); state.page = null; this.ready = true; return }
        await loadPage(pid, isCurrent)
        if (!isCurrent()) return
        document.title = [state.board.title, state.page.title].filter(Boolean).join(' · ') || '工业看板'
        // 从 URL 恢复筛选：?f_line=L1,L2&f_date=2026-01-01,2026-01-31
        const f = {}
        for (const [k, v] of Object.entries(this.$route.query)) {
          if (k.startsWith('f_') && typeof v === 'string' && v) f[k.slice(2)] = v.includes(',') ? v.split(',') : v
        }
        state.filters = f
        refreshPageWidgets()
        this.ready = true
      } catch (e) {
        if (!isCurrent()) return
        this.fatal = e
        toastError(e)
      }
    },
    onFilterChange(f) {
      state.filters = f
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
    <PageHeader />
    <div class="fb-board">
      <ErrorState v-if="fatal && !ready" style="min-height:60vh" title="看板加载失败" :message="fatal.message + '。请确认看板程序正在运行。'" retry @retry="init(true)" />
      <Skeleton v-else-if="!ready" :lines="8" style="margin-top:24px" />
      <template v-else>
        <PageFilters :defs="state.page && state.page.filters" @change="onFilterChange" />
        <BoardGrid v-if="state.page" :widgets="state.page.widgets||[]" @filter="onWidgetFilter" />
        <EmptyState v-else style="min-height:50vh" icon="layers" title="这个看板还没有页面" desc="点击右上角“编辑”可以直接添加页面与控件。">
          <button class="fb-btn primary" @click="$router.push('/admin/editor')">进入界面编辑</button>
        </EmptyState>
      </template>
    </div>
  </div>`,
  setup() { return { state } }
}
