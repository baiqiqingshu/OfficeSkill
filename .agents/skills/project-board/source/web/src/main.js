// 入口：注册路由、全局 FB 对象、Toast、Excel 快速编辑遮罩
import { createApp } from 'vue'
import { router } from './router.js'
import { ToastHost, vTip } from './ui.js'
import { QuickEditGate, refreshQuickEdit, startPolling } from './quickedit.js'
import { state, toast } from './store.js'
import { echarts } from './echarts.js'
import { fmtNumber, fmtPercent, fmtDate, fmtDateTime, statusOf, statusHex, paletteOf, isDarkTheme } from './util.js'
import './theme.css'

// 自定义控件注入的全局对象（只读）：FB.format / FB.echarts / FB.status / FB.theme
window.FB = Object.freeze({
  format: Object.freeze({
    number: fmtNumber,
    percent: fmtPercent,
    date: v => fmtDateTime(v) || fmtDate(v)
  }),
  echarts,
  status: statusOf,
  theme: Object.freeze({
    get name() { return state.theme },
    get dark() { return isDarkTheme(state.theme) },
    get status() { return statusHex(isDarkTheme(state.theme)) },
    get palette() { return paletteOf(isDarkTheme(state.theme)) }
  })
})

const App = {
  components: { ToastHost, QuickEditGate },
  template: '<router-view /><ToastHost /><QuickEditGate />'
}

const app = createApp(App)
app.directive('tip', vTip)

// 全局错误兜底：记录到控制台，并对用户给出一次性提示（同一错误 10 秒内只提示一次）
let lastErr = '', lastErrAt = 0
function report(msg, err) {
  console.error('[fb]', err || msg)
  const now = Date.now()
  if (msg === lastErr && now - lastErrAt < 10000) return
  lastErr = msg; lastErrAt = now
  toast('界面出现异常：' + msg, 'error', 6000)
}
app.config.errorHandler = (err) => report(err && err.message ? err.message : String(err), err)
window.addEventListener('unhandledrejection', e => {
  const r = e.reason
  if (r && r.name === 'AbortError') return
  report(r && r.message ? r.message : String(r), r)
})

app.use(router)
app.mount('#app')

// 页面刷新后若 Excel 快速编辑会话仍存在，自动恢复遮罩
refreshQuickEdit()
startPolling()
