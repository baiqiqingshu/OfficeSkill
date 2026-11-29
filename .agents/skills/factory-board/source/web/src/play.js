// 演示模式 /play：1920×1080 设计稿缩放、键盘、进度条、Wake Lock
import { state, loadBoard, loadWidgetData, refreshPageWidgets, stopAutoRefresh, applyTheme } from './store.js'
import { api } from './api.js'
import { BoardGrid } from './components.js'

export const PlayView = {
  components: { BoardGrid },
  data: () => ({
    pages: [], idx: 0, pageDef: null, paused: false, fading: false,
    scale: 1, offX: 0, offY: 0, progress: 0, controlsVisible: true,
    wakeWarn: false, err: null, ready: false
  }),
  provide() { return { fbFilters: () => state.filters } },
  async mounted() {
    const q = this.$route.query
    try {
      if (!state.board) await loadBoard()
      if (q.theme) applyTheme(q.theme, state.board.tokens)
      const all = (state.board.pages || [])
      const want = q.pages ? String(q.pages).split(',') : null
      // 需要 play.include 信息：逐页拉取
      this.pages = []
      for (const p of all) {
        if (want && !want.includes(p.id)) continue
        const def = await api(`/api/board/pages/${p.id}`)
        if (want || !def.play || def.play.include !== false) this.pages.push(def)
      }
      this.interval = q.interval ? Number(q.interval) : 0 // 0 = 用各页 play.duration
      this.loop = q.loop !== '0'
      this.refreshSec = q.refresh ? Number(q.refresh) : 60
      if (!this.pages.length) { this.err = '没有可演示的页面'; return }
      this.fit()
      window.addEventListener('resize', this.fit)
      window.addEventListener('keydown', this.onKey)
      window.addEventListener('pointermove', this.onMove)
      this.showPage(0)
      this.requestWakeLock()
      this.ready = true
    } catch (e) { this.err = e.message }
  },
  beforeUnmount() {
    window.removeEventListener('resize', this.fit)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('pointermove', this.onMove)
    clearInterval(this._tick); clearInterval(this._refr); clearTimeout(this._hideT)
    if (this._wl) this._wl.release().catch(() => {})
    stopAutoRefresh()
  },
  methods: {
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
    async showPage(i) {
      if (i >= this.pages.length) {
        if (this.loop) i = 0
        else { this.exit(); return }
      }
      this.idx = i
      const def = this.pages[i]
      this.fading = true
      this.pageDef = def
      state.page = def
      state.filters = {}
      // 进入页面刷新数据
      for (const w of def.widgets || []) loadWidgetData(w, {})
      setTimeout(() => { this.fading = false }, 300)
      // 进度条
      clearInterval(this._tick)
      const dur = this.pageDuration(def) * 1000
      const t0 = Date.now()
      this.progress = 0
      this._tick = setInterval(() => {
        if (this.paused) return
        const el = Date.now() - t0
        this.progress = Math.min(1, el / dur)
        if (el >= dur) this.next()
      }, 200)
      // 页面级自动刷新
      clearInterval(this._refr)
      if (this.refreshSec > 0) this._refr = setInterval(() => refreshPageWidgets(), this.refreshSec * 1000)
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
      this._hideT && clearTimeout(this._hideT)
      this._hideT = setTimeout(() => { this.controlsVisible = false }, 3000)
    },
    async requestWakeLock() {
      try {
        if ('wakeLock' in navigator && window.isSecureContext) {
          this._wl = await navigator.wakeLock.request('screen')
          document.addEventListener('visibilitychange', async () => {
            if (document.visibilityState === 'visible') this._wl = await navigator.wakeLock.request('screen').catch(() => null)
          })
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
    <div v-if="err" style="color:#eee;padding:60px;font-size:18px">{{ err }}<br/><br/>
      <button class="fb-btn" @click="exit">返回看板</button></div>
    <div v-else class="fb-play-stage" :style="stageStyle">
      <transition name="fb-fade">
        <div class="page-wrap" :key="idx" :style="{opacity:fading?0.3:1}">
          <BoardGrid v-if="pageDef" :widgets="pageDef.widgets||[]" />
        </div>
      </transition>
    </div>
    <div class="fb-play-controls" :class="{hidden:!controlsVisible}">
      <button @click="prev">‹ 上一页</button>
      <button @click="togglePause">{{ paused ? '继续' : '暂停' }}</button>
      <button @click="next">下一页 ›</button>
      <button @click="fullscreen">全屏</button>
      <button @click="exit">退出</button>
      <span class="fb-play-progress"><i :style="{width:(progress*100)+'%'}"></i></span>
      <span>{{ idx+1 }} / {{ pages.length }}<template v-if="pageDef">　{{ pageDef.title }}</template></span>
      <span v-if="wakeWarn" style="color:#D9A21B">请关闭电脑自动睡眠</span>
    </div>
  </div>`,
  setup() { return { state } }
}
