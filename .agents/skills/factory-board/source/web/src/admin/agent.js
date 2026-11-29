// 管理端 - Agent 协作：提示词复制、guide 预览、agentReadRows 开关
import { adminApi, api, apiState } from '../api.js'
import { state, toast } from '../store.js'
import { Modal } from '../ui.js'
import { copyText, renderMarkdown } from '../util.js'

export const AgentSection = {
  components: { Modal },
  data: () => ({ datasets: [], guideMd: '', guideOpen: false, settings: {}, manualOpen: false, manualText: '' }),
  async mounted() {
    try {
      this.datasets = await adminApi.datasets() || []
      this.settings = await adminApi.settings() || {}
    } catch (e) { /* 设置可能无权限 */ }
  },
  computed: {
    guideBase() { return location.origin + '/api/agent/guide' },
    boardTitle() { return (state.board && state.board.title) || '看板' },
    readRows() { return !!(this.settings && this.settings.agentReadRows) }
  },
  methods: {
    promptText(d) {
      const url = this.guideBase + (d ? `?dataset=${d.id}` : '')
      const name = d ? `「${d.title}」数据` : '看板数据'
      return `请访问 ${url} 获取「${this.boardTitle}」的数据更新方法，并按其中步骤更新${d ? `「${d.title}」` : '相关'}数据。\n数据来源：{请在此补充，例如某个 Excel 路径或口头描述}\n要求：提交前先执行 dryRun，把新增/修改/删除的条数和样例给我确认后再正式提交。`
    },
    async copy(d) {
      const text = this.promptText(d)
      const r = await copyText(text)
      if (r === 'ok') toast('提示词已复制，粘贴给 agent 即可', 'ok')
      else { this.manualText = text; this.manualOpen = true }
    },
    async preview() {
      try {
        this.guideMd = await fetch(this.guideBase + '?format=md', { headers: apiState.token ? { 'X-FB-Token': apiState.token } : {} }).then(r => r.text())
        this.guideOpen = true
      } catch (e) { toast('guide 获取失败：' + e.message, 'error') }
    },
    guideHtml() { return renderMarkdown(this.guideMd) },
    async toggleReadRows() {
      try {
        await adminApi.saveSettings({ agentReadRows: !this.readRows })
        this.settings.agentReadRows = !this.readRows
        toast(this.settings.agentReadRows ? '已开启明细读取（注意数据边界）' : '已关闭明细读取', 'ok')
      } catch (e) { toast(e.message, 'error') }
    }
  },
  template: `
  <div>
    <div class="fb-section-title">Agent 协作</div>
    <div class="fb-card" style="padding:14px;margin-bottom:14px">
      <div class="fb-muted" style="margin-bottom:8px">
        工作流程：复制提示词 → 粘贴给 agent → agent 按 guide 先 dryRun 再提交。<br/>
        guide 地址：<code class="num">{{ guideBase }}</code>
        <button class="fb-btn small" style="margin-left:8px" @click="preview">在浏览器中预览 guide</button>
      </div>
      <button class="fb-btn" @click="copy(null)">复制全局更新提示词</button>
    </div>
    <div v-for="d in datasets" :key="d.id" class="fb-list-item">
      <div class="grow"><b>{{ d.title }}</b> <span class="fb-muted">{{ d.id }}</span></div>
      <button class="fb-btn small" @click="copy(d)">复制更新提示词</button>
    </div>
    <div class="fb-card" style="padding:14px;margin-top:14px">
      <label style="display:flex;align-items:center;gap:8px">
        <input type="checkbox" class="fb-checkbox" :checked="readRows" @change="toggleReadRows" />
        允许 agent 读取明细行（agentReadRows）
      </label>
      <div class="fb-muted" style="margin-top:6px">
        默认关闭：agent 只能获取 schema 与统计信息（行数、日期范围）。开启后 agent 可读取全部明细数据；
        若 agent 使用云端模型，数据将进入模型上下文，请自行评估风险。
      </div>
    </div>

    <Modal v-if="guideOpen" title="Agent Guide 预览" width="72vw" @close="guideOpen=false">
      <div class="fb-md" v-html="guideHtml()"></div>
    </Modal>
    <Modal v-if="manualOpen" title="手动复制提示词" @close="manualOpen=false">
      <p class="fb-muted">自动复制失败，请全选以下文本手动复制：</p>
      <textarea class="fb-textarea" style="width:100%" rows="8" :value="manualText" onclick="this.select()" readonly></textarea>
    </Modal>
  </div>`,
  setup() { return { state } }
}
