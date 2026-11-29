// 管理端 - 设置
import { adminApi, apiState } from '../api.js'
import { state, toast, toastError, applyTheme } from '../store.js'
import { Modal, ConfirmName } from '../ui.js'
import { copyText, download } from '../util.js'

export const SettingsSection = {
  components: { Modal, ConfirmName },
  data: () => ({
    s: {}, loading: true, saving: false, shiftText: '',
    tokenVisible: false, resetConfirm: false, upgradeInfo: null
  }),
  async mounted() {
    try {
      this.s = await adminApi.settings() || {}
      this.shiftText = JSON.stringify(this.s.shifts || [], null, 1)
    } catch (e) { toastError(e) }
    this.loading = false
  },
  methods: {
    async save(patch) {
      this.saving = true
      try {
        await adminApi.saveSettings(patch)
        Object.assign(this.s, patch)
        toast('已保存', 'ok')
      } catch (e) { toastError(e) }
      this.saving = false
    },
    saveAll() {
      let shifts
      try { shifts = JSON.parse(this.shiftText || '[]') } catch (e) { toast('班次定义 JSON 错误', 'error'); return }
      this.save({
        title: this.s.title, theme: this.s.theme, port: this.s.port,
        lan: this.s.lan, refreshSeconds: this.s.refreshSeconds,
        snapshotKeep: this.s.snapshotKeep, snapshotMaxMB: this.s.snapshotMaxMB,
        agentReadRows: this.s.agentReadRows, shifts
      })
      if (this.s.theme) applyTheme(this.s.theme)
    },
    async genToken() {
      try {
        const res = await adminApi.saveSettings({ generateToken: true })
        if (res && res.token) { this.s.token = res.token; this.tokenVisible = true }
        else this.s.tokenEnabled = true
        toast('令牌已生成', 'ok')
      } catch (e) {
        // 兼容：后端可能在 PATCH 返回全部设置
        try { const r = await adminApi.saveSettings({ tokenGenerate: true }); Object.assign(this.s, r || {}); toast('令牌已生成', 'ok') }
        catch (e2) { toastError(e) }
      }
    },
    async resetToken() {
      try {
        const res = await adminApi.saveSettings({ resetToken: true })
        if (res && res.token) this.s.token = res.token
        toast('令牌已重置', 'ok'); this.resetConfirm = false
      } catch (e) { toastError(e) }
    },
    async copyToken() {
      const t = this.s.token || ''
      const r = await copyText(t)
      toast(r === 'ok' ? '已复制' : '复制失败：' + t, r === 'ok' ? 'ok' : 'warn', r === 'ok' ? 3000 : 15000)
    },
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
  <div v-if="!loading">
    <div class="fb-section-title">设置</div>
    <div class="fb-card" style="padding:16px;max-width:720px">
      <div class="fb-form-row"><label>看板标题</label><div class="ctl"><input class="fb-input" style="width:100%" v-model="s.title" /></div></div>
      <div class="fb-form-row"><label>默认主题</label><div class="ctl">
        <select class="fb-select" v-model="s.theme"><option value="steel">钢灰（浅色）</option><option value="graphite">石墨（深色）</option></select></div></div>
      <div class="fb-form-row"><label>端口</label><div class="ctl">
        <input type="number" class="fb-input" style="width:140px" v-model.number="s.port" />
        <div class="hint">修改后需重启程序生效；被占用时自动尝试 +1…+20</div></div></div>
      <div class="fb-form-row"><label>局域网访问</label><div class="ctl">
        <label><input type="checkbox" class="fb-checkbox" v-model="s.lan" /> 允许局域网设备浏览看板（只读）</label>
        <div class="hint">首次开启时 Windows 防火墙可能弹窗，需放行端口。远程访问管理端需同时开启访问令牌。</div></div></div>
      <div class="fb-form-row"><label>访问令牌</label><div class="ctl">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button class="fb-btn small" @click="genToken">生成令牌</button>
          <template v-if="s.token">
            <code class="num" v-if="tokenVisible" style="font-size:12px">{{ s.token }}</code>
            <code v-else>••••••••</code>
            <button class="fb-btn small" @click="tokenVisible=!tokenVisible">{{ tokenVisible?'隐藏':'显示' }}</button>
            <button class="fb-btn small" @click="copyToken">复制</button>
          </template>
          <button class="fb-btn small danger" v-if="s.token||s.tokenEnabled" @click="resetConfirm=true">重置</button>
        </div>
        <div class="hint">远程访问管理端/agent 接口需携带 X-FB-Token 头或使用 /admin?token=… 首次登录。</div></div></div>
      <div class="fb-form-row"><label>班次定义</label><div class="ctl">
        <textarea class="fb-textarea" style="width:100%" rows="4" v-model="shiftText"></textarea>
        <div class="hint">JSON 数组：[{"name":"白班","start":"08:00","end":"20:00"},…]，跨零点班次归属开始日期。</div></div></div>
      <div class="fb-form-row"><label>自动刷新(秒)</label><div class="ctl">
        <input type="number" class="fb-input" style="width:140px" v-model.number="s.refreshSeconds" min="0" />
        <div class="hint">0 = 不自动刷新</div></div></div>
      <div class="fb-form-row"><label>快照保留</label><div class="ctl" style="display:flex;gap:8px;align-items:center">
        <input type="number" class="fb-input" style="width:100px" v-model.number="s.snapshotKeep" min="1" /> 份，
        总大小 ≤ <input type="number" class="fb-input" style="width:100px" v-model.number="s.snapshotMaxMB" /> MB</div></div>
      <div class="fb-form-row"><label>数据目录</label><div class="ctl">
        <code style="font-size:12px">{{ s.dataDir || '（由程序决定）' }}</code></div></div>
      <div style="display:flex;justify-content:flex-end"><button class="fb-btn primary" :disabled="saving" @click="saveAll">保存设置</button></div>
    </div>

    <div class="fb-card" style="padding:16px;max-width:720px;margin-top:14px">
      <div style="font-weight:600;margin-bottom:10px">维护</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="fb-btn" @click="exportProject">导出看板工程 ZIP</button>
        <button class="fb-btn" @click="backupDb">整库备份下载</button>
        <button class="fb-btn" v-if="s.pendingUpgrade" @click="applyUpgrade">应用升级包定义</button>
      </div>
      <div class="fb-muted" style="margin-top:8px" v-if="s.pendingUpgrade">
        检测到新版看板定义（specVersion {{ s.pendingUpgrade }}），应用前会自动创建快照；删除类变更需单独确认。
      </div>
      <div class="fb-muted" style="margin-top:8px">版本：{{ s.version || '—' }}　服务：{{ s.service || 'asina-factory-board' }}</div>
    </div>

    <ConfirmName v-if="resetConfirm" title="重置访问令牌"
      message="重置后旧令牌立即失效，所有远程会话需要重新携带新令牌。请输入 RESET 确认。"
      name="RESET" label="重置" @close="resetConfirm=false" @confirm="resetToken" />
  </div>`,
  setup() { return { state } }
}
