// 管理端 - 设置（含“桌面与网页访问”）
import { adminApi } from '../api.js'
import { state, toast, toastError, applyTheme } from '../store.js'
import { ConfirmName, Select, Switch, Skeleton } from '../ui.js'
import { Icon } from '../icons.js'
import { copyText, download } from '../util.js'

const THEME_OPTIONS = [
  { value: 'steel', label: '浅色（办公）' },
  { value: 'graphite', label: '深色（大屏）' }
]

export const SettingsSection = {
  components: { ConfirmName, Select, Switch, Skeleton, Icon },
  data: () => ({
    s: {}, loading: true, saving: false, shiftText: '',
    tokenVisible: false, resetConfirm: false, upgradeInfo: null,
    desk: null, deskErr: null, opening: false
  }),
  setup() { return { THEME_OPTIONS } },
  computed: { tok() { return this.s.accessToken || this.s.token || '' } },
  async mounted() {
    try {
      this.s = await adminApi.settings() || {}
      const b = state.board || {}
      if (this.s.title === undefined) this.s.title = b.title
      if (this.s.theme === undefined) this.s.theme = b.theme || 'steel'
      this.shiftText = JSON.stringify(this.s.shifts || [], null, 1)
    } catch (e) { toastError(e) }
    this.loading = false
    this.loadDesk()
  },
  methods: {
    async loadDesk() {
      this.deskErr = null
      try { this.desk = await adminApi.desktop() } catch (e) { this.desk = null; this.deskErr = e }
    },
    async save(patch, quiet) {
      this.saving = true
      try {
        await adminApi.saveSettings(patch)
        Object.assign(this.s, patch)
        if (!quiet) toast('设置已保存', 'ok')
        return true
      } catch (e) { toastError(e); return false } finally { this.saving = false }
    },
    async saveAll() {
      let shifts
      try { shifts = JSON.parse(this.shiftText || '[]') } catch (e) { toast('班次定义不是合法的 JSON', 'error'); return }
      const ok = await this.save({
        title: this.s.title, theme: this.s.theme, port: this.s.port,
        lan: this.s.lan, refreshSeconds: this.s.refreshSeconds,
        snapshotKeep: this.s.snapshotKeep, snapshotMaxMB: this.s.snapshotMaxMB,
        agentReadRows: this.s.agentReadRows, shifts
      })
      if (ok && this.s.theme) applyTheme(this.s.theme, state.board && state.board.tokens)
      if (ok) this.loadDesk()
    },
    // 局域网开关：立即保存并刷新访问地址
    async toggleLan(v) {
      this.s.lan = v
      const ok = await this.save({ lan: v }, true)
      if (ok) { toast(v ? '已开启局域网访问（只读浏览）' : '已关闭局域网访问', 'ok'); this.loadDesk() }
      else this.s.lan = !v
    },
    async openBrowser() {
      this.opening = true
      try { await adminApi.openBrowser(); toast('已在系统浏览器中打开', 'ok') } catch (e) { toastError(e) }
      this.opening = false
    },
    async copy(text, label) {
      const r = await copyText(text)
      toast(r === 'ok' ? (label || '已复制') : '复制失败，请手动复制：' + text, r === 'ok' ? 'ok' : 'warn', r === 'ok' ? 2500 : 15000)
    },
    // 生成与重置是同一个动作：PATCH {resetToken:true}，服务端返回最新设置（含 accessToken）
    async newToken(msg) {
      try {
        const res = await adminApi.saveSettings({ resetToken: true })
        if (res && (res.accessToken || res.token)) this.s.accessToken = res.accessToken || res.token
        this.tokenVisible = true
        toast(msg, 'ok')
        return true
      } catch (e) { toastError(e); return false }
    },
    genToken() { return this.newToken('令牌已生成') },
    async resetToken() { if (await this.newToken('令牌已重置，旧令牌立即失效')) this.resetConfirm = false },
    copyToken() { return this.copy(this.tok, '令牌已复制') },
    exportProject() { download('/api/admin/export-project') },
    backupDb() { download('/api/admin/export-project?withData=1') },
    async applyUpgrade() {
      try {
        await adminApi.applyUpgrade()
        toast('升级包定义已应用', 'ok'); this.upgradeInfo = null
      } catch (e) { toastError(e) }
    }
  },
  template: `
  <div>
    <div class="fb-section-head"><div><div class="fb-section-title">设置</div><div class="fb-section-desc">看板标题、访问方式、刷新与快照策略</div></div>
      <button class="fb-btn primary" :disabled="saving||loading" @click="saveAll"><Icon name="save" :size="15" />保存设置</button></div>
    <Skeleton v-if="loading" :lines="6" style="max-width:720px" />
    <div v-else style="max-width:800px;display:flex;flex-direction:column;gap:16px">

      <div class="fb-card pad">
        <div class="fb-card-title"><Icon name="monitor" :size="17" />桌面与网页访问</div>
        <div v-if="deskErr" class="fb-banner warn"><Icon class="ico" name="alert" :size="16" /><span>暂时无法读取访问信息：{{ deskErr.message }}</span></div>
        <template v-else-if="desk">
          <div class="fb-form-row"><label>当前运行方式</label><div class="ctl" style="padding-top:5px">
            <span class="fb-tag dot" :class="desk.desktop ? 'run' : 'info'">{{ desk.desktop ? '桌面窗口' : '浏览器 / 无窗口服务' }}</span></div></div>
          <div class="fb-form-row"><label>本机访问地址</label><div class="ctl">
            <div class="fb-row wrap">
              <span class="fb-url" style="flex:1;min-width:200px">{{ desk.url }}</span>
              <button class="fb-btn small" @click="copy(desk.url, '链接已复制')"><Icon name="copy" :size="13" />复制链接</button>
              <button class="fb-btn small primary" :disabled="opening" @click="openBrowser"><Icon name="external" :size="13" />在浏览器中打开</button>
            </div>
            <div class="hint">桌面窗口与浏览器看到的是同一份看板，可同时打开。</div></div></div>
          <div class="fb-form-row"><label>局域网访问</label><div class="ctl">
            <Switch :modelValue="!!s.lan" :disabled="saving" @update:modelValue="toggleLan">允许同一网络的设备通过网页浏览看板（只读）</Switch>
            <div v-if="s.lan || desk.lan" class="fb-stack" style="margin-top:10px">
              <div v-for="u in (desk.lanUrls||[])" :key="u" class="fb-row"><span class="fb-url" style="flex:1">{{ u }}</span>
                <button class="fb-btn small" @click="copy(u, '链接已复制')"><Icon name="copy" :size="13" />复制</button></div>
              <div class="fb-muted" v-if="!(desk.lanUrls||[]).length">未检测到可用的局域网地址，请检查网络连接。</div>
            </div>
            <div class="hint">首次开启时 Windows 防火墙可能弹窗，请选择允许。远程访问管理端需同时设置访问令牌。</div></div></div>
        </template>
        <Skeleton v-else :lines="2" />
      </div>

      <div class="fb-card pad">
        <div class="fb-card-title"><Icon name="settings" :size="17" />基本设置</div>
        <div class="fb-form-row"><label>看板标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="s.title" /></div></div>
        <div class="fb-form-row"><label>默认主题</label><div class="ctl">
          <Select :options="THEME_OPTIONS" v-model="s.theme" style="width:200px" />
          <div class="hint">浅色适合办公室，深色适合大屏。使用者也可以在看板右上角临时切换。</div></div></div>
        <div class="fb-form-row"><label>端口</label><div class="ctl">
          <input type="number" class="fb-input" style="width:140px" v-model.number="s.port" />
          <div class="hint">修改后需重启程序生效；端口被占用时自动尝试 +1…+20</div></div></div>
        <div class="fb-form-row"><label>自动刷新（秒）</label><div class="ctl">
          <input type="number" class="fb-input" style="width:140px" v-model.number="s.refreshSeconds" min="0" />
          <div class="hint">0 表示不自动刷新</div></div></div>
        <div class="fb-form-row"><label>班次定义</label><div class="ctl">
          <textarea class="fb-textarea" style="width:100%" rows="5" v-model="shiftText"></textarea>
          <div class="hint">JSON 数组：[{"name":"白班","start":"08:00","end":"20:00"}, …]，跨零点的班次归属开始日期。</div></div></div>
        <div class="fb-form-row"><label>快照保留</label><div class="ctl fb-row">
          <input type="number" class="fb-input" style="width:90px" v-model.number="s.snapshotKeep" min="1" /> 份，总大小不超过
          <input type="number" class="fb-input" style="width:100px" v-model.number="s.snapshotMaxMB" /> MB</div></div>
        <div class="fb-form-row"><label>数据目录</label><div class="ctl" style="padding-top:5px"><code>{{ s.dataDir || '（由程序决定）' }}</code></div></div>
      </div>

      <div class="fb-card pad">
        <div class="fb-card-title"><Icon name="lock" :size="17" />访问令牌</div>
        <div class="fb-row wrap">
          <button class="fb-btn small" v-if="!tok" @click="genToken">生成令牌</button>
          <template v-if="tok">
            <code v-if="tokenVisible" class="num">{{ tok }}</code>
            <code v-else>••••••••••••</code>
            <button class="fb-btn small" @click="tokenVisible=!tokenVisible"><Icon name="eye" :size="13" />{{ tokenVisible?'隐藏':'显示' }}</button>
            <button class="fb-btn small" @click="copyToken"><Icon name="copy" :size="13" />复制</button>
          </template>
          <button class="fb-btn small danger" v-if="tok" @click="resetConfirm=true">重置令牌</button>
        </div>
        <div class="fb-muted" style="margin-top:8px">远程访问管理端或 agent 接口需携带 X-FB-Token 请求头，或用 /admin?token=… 首次登录。</div>
      </div>

      <div class="fb-card pad">
        <div class="fb-card-title"><Icon name="database" :size="17" />维护</div>
        <div class="fb-row wrap">
          <button class="fb-btn" @click="exportProject"><Icon name="download" :size="14" />导出看板工程 ZIP</button>
          <button class="fb-btn" @click="backupDb"><Icon name="download" :size="14" />整库备份下载</button>
          <button class="fb-btn" v-if="s.pendingUpgrade" @click="applyUpgrade">应用升级包定义</button>
        </div>
        <div class="fb-banner warn" style="margin-top:10px" v-if="s.pendingUpgrade"><Icon class="ico" name="alert" :size="16" />
          <span>检测到新版看板定义，应用前会自动创建快照；删除类变更需单独确认。</span></div>
        <div class="fb-muted" style="margin-top:10px" v-if="s.version">版本：{{ s.version }}</div>
      </div>
    </div>

    <ConfirmName v-if="resetConfirm" title="重置访问令牌"
      message="重置后旧令牌立即失效，所有远程会话需要重新携带新令牌。"
      name="RESET" label="重置" @close="resetConfirm=false" @confirm="resetToken" />
  </div>`
}
