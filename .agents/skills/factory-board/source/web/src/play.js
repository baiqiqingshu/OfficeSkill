// 演示模式 /play：1920×1080 设计稿缩放、键盘、进度条、Wake Lock、自动轮播
import { state, loadBoard, loadWidgetData, refreshPageWidgets, stopAutoRefresh, applyTheme, hasQuery } from './store.js'
import { api } from './api.js'
import { BoardGrid } from './components.js'
import { Icon } from './icons.js'
import { ErrorState } from './ui.js'

export const PlayView = {
  components: { BoardGrid, Icon, ErrorState },
  data: () => ({
    pages: [], idx: 0, pageDef: null, paused: false,
    scale: 1, offX: 0, offY: 0, progress: 0, controlsVisible: true,
    wakeWarn: false, err: null, ready: false
  }),
  provide() { return { fbFilters: () => state.filters } },
  async mounted() {
    const q = this.$route.query
    try {
      if (!state.board) await loadBoard()
      if (q.theme) applyTheme(q.theme, state.board.tokens)
      this.interval = q.interval ? Number(q.interval) : 0 // 0 = 用各页 play.duration
      this.loop = q.loop !== '0'
      this.refreshSec = q.refresh ? Number(q.refresh) : 60
      this.want = q.pages ? String(q.pages).split(',') : null
      this.pages = await this.fetchPages()
      if (!this.pages.length) { this.err = '没有可演示的页面'; return }
      this.fit()
      window.addEventListener('resize', this.fit)
      window.addEventListener('keydown', this.onKey)
      window.addEventListener('pointermove', this.onMove)
      this.onMove()
      this.showPage(0)
      this.requestWakeLock()
      this.ready = true
    } catch (e) { this.err = e.message }
  },
  beforeUnmount() {
    this._gone = true
    window.removeEventListener('resize', this.fit)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('pointermove', this.onMove)
    document.removeEventListener('visibilitychange', this._onVis)
    clearInterval(this._tick); clearInterval(this._refr); clearTimeout(this._hideT)
    if (this._wl) this._wl.release().catch(() => {})
    stopAutoRefresh()
  },
  methods: {
    // 并行拉取各页定义；按 play.include 过滤
    async fetchPages() {
      const all = (state.board.pages || [])
      const list = all.filter(p => !this.want || this.want.includes(p.id))
      const defs = await Promise.all(list.map(p => api(`/api/board/pages/${encodeURIComponent(p.id)}`).catch(() => null)))
      return defs.filter(d => d && (this.want || !d.play || d.play.include !== false))
    },
    fit() {
      const w = window.innerWidth, h = window.innerHeight
      this.scale = Math.min(w / 1920, h / 1080)
      this.offX = (w - 1920 * this.scale) / 2
      this.offY = (h - 1080 * this.scale) / 2
    },
    pageDuration(def) {
      if (this.interval) return this.interval
      return (def && def.play && def.play.duration) || 30
    },
    showPage(i) {
      if (this._gone) return
      if (i >= this.pages.length) {
        if (!this.loop) { this.exit(); return }
        i = 0
        // 每轮结束后在后台重新读取页面定义，让管理端的修改在大屏上生效
        this.fetchPages().then(p => { if (!this._gone && p.length) this.pages = p }).catch(() => {})
      }
      this.idx = i
      const def = this.pages[i]
      this.pageDef = def
      state.page = def
      state.filters = {}
      for (const w of def.widgets || []) if (hasQuery(w)) loadWidgetData(w, {})
      // 进度条：累计“未暂停”的时间，暂停后继续不会立即跳页
      clearInterval(this._tick)
      const dur = this.pageDuration(def) * 1000
      let elapsed = 0
      this.progress = 0
      this._tick = setInterval(() => {
        if (this.paused || document.hidden) return
        elapsed += 200
        this.progress = Math.min(1, elapsed / dur)
        if (elapsed >= dur) this.next()
      }, 200)
      clearInterval(this._refr)
      if (this.refreshSec > 0) this._refr = setInterval(() => { if (!document.hidden) refreshPageWidgets() }, this.refreshSec * 1000)
    },
    next() { this.showPage(this.idx + 1) },
    prev() { this.showPage(Math.max(0, this.idx - 1)) },
    togglePause() { this.paused = !this.paused },
    fullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
      else document.documentElement.requestFullscreen().catch(() => {})
    },
    exit() { this.$router.push('/') },
    onKey(e) {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); this.next() }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); this.prev() }
      else if (e.key === 'p' || e.key === 'P') this.togglePause()
      else if (e.key === 'f' || e.key === 'F') this.fullscreen()
      else if (e.key === 'Escape') this.exit()
    },
    onMove() {
      this.controlsVisible = true
      clearTimeout(this._hideT)
      this._hideT = setTimeout(() => { this.controlsVisible = false }, 3000)
    },
    async requestWakeLock() {
      try {
        if ('wakeLock' in navigator && window.isSecureContext) {
          this._wl = await navigator.wakeLock.request('screen')
          this._onVis = async () => {
            if (document.visibilityState === 'visible' && !this._gone) this._wl = await navigator.wakeLock.request('screen').catch(() => null)
          }
          document.addEventListener('visibilitychange', this._onVis)
        } else this.wakeWarn = true
      } catch (e) { this.wakeWarn = true }
    }
  },
  computed: {
    stageStyle() {
      return { transform: `translate(${this.offX}px,${this.offY}px) scale(${this.scale})`, transformOrigin: 'top left' }
    },
    hideCursor() { return !this.controlsVisible }
  },
  template: `
  <div class="fb-play" :class="{hidecursor:hideCursor}">
    <ErrorState v-if="err" style="height:100%" title="无法开始演示" :message="err">
      <button class="fb-btn" @click="exit">返回看板</button>
    </ErrorState>
    <div v-else class="fb-play-stage" :style="stageStyle">
      <transition name="fb-fade">
        <div class="page-wrap" :key="idx">
          <BoardGrid v-if="pageDef" :widgets="pageDef.widgets||[]" layout="free" />
        </div>
      </transition>
    </div>
    <div class="fb-play-controls" :class="{hidden:!controlsVisible}" role="toolbar" aria-label="演示控制">
      <button class="fb-iconbtn" v-tip="'上一页（←）'" @click="prev"><Icon name="chevron-left" :size="18" /></button>
      <button class="fb-iconbtn" v-tip="paused ? '继续（P）' : '暂停（P）'" @click="togglePause"><Icon :name="paused ? 'play' : 'pause'" :size="16" /></button>
      <button class="fb-iconbtn" v-tip="'下一页（→）'" @click="next"><Icon name="chevron-right" :size="18" /></button>
      <span class="fb-play-progress"><i :style="{width:(progress*100)+'%'}"></i></span>
      <span class="fb-play-info">{{ idx+1 }} / {{ pages.length }}<template v-if="pageDef">　{{ pageDef.title }}</template></span>
      <span v-if="wakeWarn" class="fb-tag warn">请关闭电脑自动睡眠</span>
      <button class="fb-iconbtn" v-tip="'全屏（F）'" @click="fullscreen"><Icon name="maximize" :size="16" /></button>
      <button class="fb-btn small" @click="exit">退出（Esc）</button>
    </div>
  </div>`,
  setup() { return { state } }
}
