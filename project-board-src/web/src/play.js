// 演示模式 /play：1920×1080 设计稿缩放、键盘、进度条、Wake Lock、按需自动轮播、超高页分段
import { state, loadBoard, readRevision, refreshPageWidgets, startAutoRefresh, stopAutoRefresh, applyTheme } from './store.js'
import { api } from './api.js'
import { BoardGrid, GAP, ROW_H } from './components.js'
import { Icon } from './icons.js'
import { ErrorState } from './ui.js'

export const PLAY_ROWS = 20
const ROW_STEP = ROW_H + GAP
const MIN_GRID_ROWS = 3

function spanOf(w) {
  const src = (w && w.grid) || {}
  let y = Number(src.y)
  let h = Number(src.h)
  if (!Number.isFinite(y)) y = 0
  if (!Number.isFinite(h) || h <= 0) h = 4
  return { y, end: y + h }
}

// 将超高页面切成若干“虚拟演示屏”。每一屏最多 capacity 个栅格行；
// 切点优先取不超过理想位置、且不穿过任何控件的最后一处栅格边界。
// 切片只记录行偏移，绝不复制或改写原控件 id。
export function splitPlaySlices(def, capacity = PLAY_ROWS) {
  const cap = Math.max(1, Math.floor(Number(capacity) || PLAY_ROWS))
  const widgets = (def && Array.isArray(def.widgets)) ? def.widgets : []
  const spans = []
  let maxEnd = 0
  for (const w of widgets) {
    const s = spanOf(w)
    spans.push(s)
    if (s.end > maxEnd) maxEnd = s.end
  }

  const starts = [0]
  if (maxEnd > cap) {
    let start = 0
    while (start + cap < maxEnd) {
      const ideal = start + cap
      let cut = 0
      // 从理想切点向前找；y < r < y+h 时才说明边界 r 穿过了该控件
      for (let r = ideal; r > start; r--) {
        if (!spans.some(s => s.y < r && r < s.end)) { cut = r; break }
      }
      if (cut <= start) cut = ideal // 没有安全边界时才按理想行硬切
      starts.push(cut)
      start = cut
    }
  }

  const count = starts.length
  return starts.map((start, i) => {
    const end = i + 1 < count ? starts[i + 1] : maxEnd
    const rows = Math.max(0, end - start)
    return {
      def, start, end, rows,
      viewRows: i === count - 1 ? Math.max(MIN_GRID_ROWS, rows) : rows,
      offsetPx: start * ROW_STEP,
      index: i, count,
      key: ((def && def.id) || 'page') + '@' + start
    }
  })
}

export const PlayView = {
  components: { BoardGrid, Icon, ErrorState },
  data: () => ({
    pages: [], idx: 0, paused: true,
    scale: 1, offX: 0, offY: 0, progress: 0, controlsVisible: true,
    wakeWarn: false, err: null, ready: false, isFullscreen: false, showControls: true, showProgress: true
  }),
  provide() { return { fbFilters: () => state.filters } },
  async mounted() {
    const q = this.$route.query
    try {
      if (!state.board) await loadBoard()
      if (this._gone) return
      if (q.theme) applyTheme(q.theme, state.board.tokens)
      const interval = Number(q.interval)
      this.interval = Number.isFinite(interval) ? interval : 0
      this.loop = q.loop !== '0'
      this.refreshSec = q.refresh ? Number(q.refresh) : 60
      this.want = q.pages ? String(q.pages).split(',') : null
      // 默认绝不自动切页；即使旧数据里仍有 play.duration，也要用户按 P 或显式 auto/interval 后才启用。
      this.explicitAuto = q.auto === '1' || q.autoplay === '1' || this.interval > 0
      this.paused = !this.explicitAuto
      this.showControls = q.controls !== '0'
      this.showProgress = q.progress !== '0'
      const [pages, revision] = await Promise.all([this.fetchPages(), readRevision()])
      if (this._gone) return
      this.pages = pages
      if (!this.pages.length) { this.err = '没有可演示的页面'; return }
      this.fit()
      window.addEventListener('resize', this.fit)
      window.addEventListener('keydown', this.onKey)
      window.addEventListener('pointermove', this.onMove)
      document.addEventListener('fullscreenchange', this.onFullscreenChange)
      document.addEventListener('webkitfullscreenchange', this.onFullscreenChange)
      this.onMove()
      startAutoRefresh(revision, this.refreshSec)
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
    document.removeEventListener('fullscreenchange', this.onFullscreenChange)
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenChange)
    clearInterval(this._tick); clearTimeout(this._hideT)
    if (this._wl) this._wl.release().catch(() => {})
    this.leaveFullscreen()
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
    // 0 表示手动模式；duration 只在用户开始轮播后生效，显式 auto 且未配置 duration 时使用 30 秒
    pageDuration(def) {
      if (this.interval > 0) return this.interval
      const n = Number(def && def.play && def.play.duration)
      if (Number.isFinite(n) && n > 0) return n
      return this.explicitAuto ? 30 : 0
    },
    showPage(i) {
      if (this._gone) return
      if (i >= this.slides.length) {
        if (!this.loop) { this.exit(); return }
        i = 0
        // 每轮结束后在后台重新读取页面定义，让管理端的修改在大屏上生效
        const cycle = this._cycle = Symbol()
        this.fetchPages().then(p => {
          if (this._gone || cycle !== this._cycle || !p.length) return
          this.pages = p
          if (!this.pageDef) { this.showPage(0); return }
          const changed = JSON.stringify(state.page) !== JSON.stringify(this.pageDef)
          state.page = this.pageDef
          if (changed) refreshPageWidgets()
        }).catch(() => {})
      }
      this.idx = Math.max(0, i)
      const slide = this.currentSlide
      if (!slide) { this.exit(); return }
      const def = slide.def
      state.page = def
      state.filters = {}
      refreshPageWidgets()
      // 进度条：累计“未暂停”的时间，暂停后继续不会立即跳页；无正数时长时保持手动模式
      clearInterval(this._tick)
      const dur = this.pageDuration(def)
      this.progress = 0
      if (dur > 0) {
        const ms = dur * 1000
        let elapsed = 0
        this._tick = setInterval(() => {
          if (this.paused || document.hidden) return
          elapsed += 200
          this.progress = Math.min(1, elapsed / ms)
          if (elapsed >= ms) this.next()
        }, 200)
      }
    },
    next() { this.showPage(this.idx + 1) },
    prev() { this.showPage(Math.max(0, this.idx - 1)) },
    togglePause() {
      if (!this.autoEnabled) return
      this.paused = !this.paused
    },
    fullscreenElement() {
      return document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement || null
    },
    settle(p) { if (p && typeof p.catch === 'function') p.catch(() => {}) },
    enterFullscreen() {
      const el = document.documentElement
      const req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitRequestFullScreen
      if (!req) return
      try { this.settle(req.call(el)) } catch (e) {}
    },
    leaveFullscreen() {
      if (!this.fullscreenElement()) return
      const doc = document
      const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.webkitCancelFullScreen
      if (!exit) return
      try { this.settle(exit.call(doc)) } catch (e) {}
    },
    fullscreen() {
      if (this.fullscreenElement()) this.leaveFullscreen()
      else this.enterFullscreen()
    },
    exit() {
      this.leaveFullscreen()
      this.$router.push('/')
    },
    onKey(e) {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); this.next() }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); this.prev() }
      else if (e.key === 'p' || e.key === 'P') this.togglePause()
      else if (e.key === 'f' || e.key === 'F') this.fullscreen()
      else if (e.key === 'Escape') this.exit()
    },
    onFullscreenChange() {
      this.isFullscreen = !!this.fullscreenElement()
      if (this.isFullscreen) {
        this.controlsVisible = false
        clearTimeout(this._hideT)
      } else this.onMove()
    },
    onMove() {
      if (!this.showControls || this.isFullscreen) { this.controlsVisible = false; return }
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
    slides() { return this.pages.flatMap(def => splitPlaySlices(def)) },
    currentSlide() { return this.slides[this.idx] || null },
    pageDef() { return this.currentSlide ? this.currentSlide.def : null },
    autoEnabled() { return !!(this.pageDef && this.pageDuration(this.pageDef) > 0) },
    pageLabel() {
      if (!this.pageDef) return ''
      const s = this.currentSlide
      return s && s.count > 1 ? `${this.pageDef.title} 第${s.index + 1}/${s.count}段` : this.pageDef.title
    },
    clipStyle() {
      const rows = this.currentSlide ? this.currentSlide.viewRows : PLAY_ROWS
      return { height: rows * ROW_STEP + 'px' }
    },
    sliceStyle() {
      const y = this.currentSlide ? this.currentSlide.offsetPx : 0
      return { transform: `translate3d(0,${-y}px,0)` }
    },
    stageStyle() {
      return { transform: `translate(${this.offX}px,${this.offY}px) scale(${this.scale})`, transformOrigin: 'top left' }
    },
    hideCursor() { return !this.controlsVisible || this.isFullscreen }
  },
  template: `
  <div class="fb-play" :class="{hidecursor:hideCursor}">
    <ErrorState v-if="err" style="height:100%" title="无法开始演示" :message="err">
      <button class="fb-btn" @click="exit">返回看板</button>
    </ErrorState>
    <div v-else class="fb-play-stage" :style="stageStyle">
      <transition name="fb-fade">
        <div class="page-wrap" :key="idx">
          <div class="fb-play-clip" :style="clipStyle">
            <div class="fb-play-slice" :style="sliceStyle">
              <BoardGrid v-if="pageDef" :widgets="pageDef.widgets||[]" layout="free" />
            </div>
          </div>
        </div>
      </transition>
    </div>
    <div v-if="showControls" class="fb-play-controls" :class="{hidden:!controlsVisible || isFullscreen}" role="toolbar" aria-label="演示控制">
      <button class="fb-iconbtn" v-tip="'上一页（←）'" @click="prev"><Icon name="chevron-left" :size="18" /></button>
      <button class="fb-iconbtn" :disabled="!autoEnabled" v-tip="!autoEnabled ? '手动模式：该页未设置轮播时长' : (paused ? '继续（P）' : '暂停（P）')" @click="togglePause"><Icon :name="autoEnabled && paused ? 'play' : 'pause'" :size="16" /></button>
      <button class="fb-iconbtn" v-tip="'下一页（→）'" @click="next"><Icon name="chevron-right" :size="18" /></button>
      <span v-if="autoEnabled && showProgress && !paused" class="fb-play-progress"><i :style="{width:(progress*100)+'%'}"></i></span>
      <span v-else class="fb-play-spacer" aria-hidden="true"></span>
      <span class="fb-play-info">{{ idx+1 }} / {{ slides.length }}<template v-if="pageLabel">　{{ pageLabel }}</template></span>
      <span v-if="wakeWarn" class="fb-tag warn">请关闭电脑自动睡眠</span>
      <button class="fb-iconbtn" v-tip="'全屏（F）'" @click="fullscreen"><Icon name="maximize" :size="16" /></button>
      <button class="fb-btn small" @click="exit">退出（Esc）</button>
    </div>
  </div>`,
  setup() { return { state } }
}
