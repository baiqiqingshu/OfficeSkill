// 管理端 - Agent 协作：提示词复制、guide 预览、agentReadRows 开关
import { adminApi, apiState } from '../api.js'
import { state, toast, toastError } from '../store.js'
import { Modal, Switch, EmptyState } from '../ui.js'
import { Icon } from '../icons.js'
import { copyText, renderMarkdown } from '../util.js'

export const AgentSection = {
  components: { Modal, Switch, EmptyState, Icon },
  data: () => ({ datasets: [], guideMd: '', guideOpen: false, settings: {}, manualOpen: false, manualText: '' }),
  async mounted() {
    try {
      this.datasets = await adminApi.datasets() || []
      this.settings = await adminApi.settings() || {}
    } catch (e) { toastError(e) }
  },
  computed: {
    guideBase() { return location.origin + '/api/agent/guide' },
    boardTitle() { return (state.board && state.board.title) || '看板' },
    readRows() { return !!(this.settings && this.settings.agentReadRows) },
    guideHtml() { return renderMarkdown(this.guideMd) }   // 受限 Markdown：先转义再输出白名单标签
  },
  methods: {
    promptText(d) {
      const url = this.guideBase + (d ? `?dataset=${d.id}` : '')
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
        const res = await fetch(this.guideBase + '?format=md', { headers: apiState.token ? { 'X-FB-Token': apiState.token } : {} })
        if (!res.ok) throw new Error('HTTP ' + res.status)
        this.guideMd = await res.text()
        this.guideOpen = true
      } catch (e) { toast('获取 guide 失败：' + e.message, 'error') }
    },
    async toggleReadRows(v) {
      try {
        await adminApi.saveSettings({ agentReadRows: v })
        this.settings.agentReadRows = v
        toast(v ? '已开启明细读取（请注意数据边界）' : '已关闭明细读取', 'ok')
      } catch (e) { toastError(e) }
    }
  },
  template: `
  <div style="max-width:880px">
    <div class="fb-section-head"><div><div class="fb-section-title">Agent 协作</div><div class="fb-section-desc">让 AI 助手按规范更新看板数据</div></div></div>
    <div class="fb-card pad" style="margin-bottom:16px">
      <div class="fb-card-title"><Icon name="bot" :size="17" />使用方式</div>
      <ol style="margin:0 0 12px;padding-left:20px;line-height:1.9;color:var(--fb-text-2)">
        <li>点击下方「复制提示词」</li><li>粘贴给你的 agent，并补充数据来源</li><li>agent 会先 dryRun 给出变更预览，确认后再正式提交</li></ol>
      <div class="fb-row wrap">
        <button class="fb-btn primary" @click="copy(null)"><Icon name="copy" :size="14" />复制全局更新提示词</button>
        <button class="fb-btn" @click="preview"><Icon name="eye" :size="14" />预览 guide</button>
        <span class="fb-muted">guide 地址：<code>{{ guideBase }}</code></span>
      </div>
    </div>
    <div v-for="d in datasets" :key="d.id" class="fb-list-item">
      <div class="ic"><Icon name="database" :size="17" /></div>
      <div class="grow"><b>{{ d.title }}</b> <span class="fb-muted">{{ d.id }}</span></div>
      <button class="fb-btn small" @click="copy(d)"><Icon name="copy" :size="13" />复制更新提示词</button>
    </div>
    <EmptyState v-if="!datasets.length" icon="database" title="暂无数据集" />
    <div class="fb-card pad" style="margin-top:16px">
      <Switch :modelValue="readRows" @update:modelValue="toggleReadRows">允许 agent 读取明细行（agentReadRows）</Switch>
      <div class="fb-muted" style="margin-top:8px;line-height:1.7">
        默认关闭：agent 只能获取 schema 与统计信息（行数、日期范围）。开启后 agent 可读取全部明细数据；
        若 agent 使用云端模型，数据将进入模型上下文，请自行评估风险。
      </div>
    </div>

    <Modal v-if="guideOpen" title="Agent Guide 预览" width="min(900px,92vw)" @close="guideOpen=false">
      <div class="fb-md" v-html="guideHtml"></div>
    </Modal>
    <Modal v-if="manualOpen" title="手动复制提示词" @close="manualOpen=false">
      <p class="fb-muted" style="margin-top:0">自动复制失败，请全选以下文本后手动复制：</p>
      <textarea class="fb-textarea" style="width:100%" rows="8" :value="manualText" readonly @focus="$event.target.select()"></textarea>
    </Modal>
  </div>`
}
