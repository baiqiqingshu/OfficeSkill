// 入口：注册路由、全局 FB 对象、Toast
import { createApp } from 'vue'
import { router } from './router.js'
import { ToastHost } from './ui.js'
import { state } from './store.js'
import { echarts } from './echarts.js'
import { fmtNumber, fmtPercent, fmtDate, fmtDateTime, statusOf, STATUS_COLORS, PALETTE } from './util.js'
import './theme.css'

// 自定义控件注入的全局对象
window.FB = {
  format: {
    number: fmtNumber,
    percent: fmtPercent,
    date: v => fmtDateTime(v) || fmtDate(v)
  },
  echarts,
  status: statusOf,
  theme: {
    get name() { return state.theme },
    status: STATUS_COLORS,
    palette: PALETTE
  }
}

const App = {
  components: { ToastHost },
  template: '<router-view /><ToastHost />'
}

const app = createApp(App)
// 控件组件供面板等动态引用
app.config.errorHandler = (err) => { console.error('[fb]', err) }
app.use(router)
app.mount('#app')
