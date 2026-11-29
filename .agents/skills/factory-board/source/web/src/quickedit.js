// Excel 快速编辑：会话状态、全界面锁定遮罩、启动对话框
// 服务端持有单例会话；页面刷新后通过 GET /excel/quick-edit 自动恢复遮罩
import { reactive } from 'vue'
import { adminApi, ApiError } from './api.js'
import { toast, toastError } from './store.js'
import { Icon } from './icons.js'
import { Modal, Confirm, Checkbox, Radio, LoadingDots } from './ui.js'
import { download } from './util.js'

export const qe = reactive({
  session: null,       // 服务端会话：{id,path,datasets,startedAt,fileModifiedAt,modifiedSinceStart,excelLockFile}
  loaded: false,
  disabled: false,     // 无管理权限（局域网只读访问等）时不再轮询
  stage: 'edit',       // edit | checking | result | committing
  check: null,         // /check 结果
  errors: [],          // 校验错误
  busy: false,
  rev: 0               // 数据变更版本号：commit 成功后 +1，页面据此刷新
})

let pollTimer = null
export async function refreshQuickEdit() {
  if (qe.disabled) return
  try {
    const s = await adminApi.quickEditStatus()
    const had = !!qe.session
    qe.session = s && s.active ? s : null
    if (qe.session && !had) { qe.stage = 'edit'; qe.check = null; qe.errors = [] }
  } catch (e) {
    if (e instanceof ApiError && (e.code === 'FORBIDDEN' || e.code === 'LOCAL_ONLY' || e.status === 403 || e.status === 404)) { qe.disabled = true; stopPolling() }
  }
  qe.loaded = true
}
export function startPolling() {
  stopPolling()
  pollTimer = setInterval(() => { if (qe.session && !document.hidden && !qe.busy) refreshQuickEdit() }, 2000)
}
export function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null } }

export async function startQuickEdit(datasetIds) {
  try {
    const s = await adminApi.quickEditStart(datasetIds)
    qe.session = { active: true, ...s }
    qe.stage = 'edit'; qe.check = null; qe.errors = []
    toast('已在 Excel 中打开，请修改并保存后回到此处', 'ok', 5000)
    refreshQuickEdit()
    return true
  } catch (e) {
    if (e instanceof ApiError && e.code === 'QUICK_EDIT_ACTIVE') { await refreshQuickEdit(); toast('已有一个 Excel 快速编辑正在进行', 'warn'); return false }
    toastError(e)
    return false
  }
}

function errorsOf(e) {
  const d = e && e.details
  if (d && Array.isArray(d.errors)) return d.errors
  if (Array.isArray(d)) return d.filter(x => x && typeof x === 'object')
  return []
}
function baseName(p) { return String(p || '').split(/[\\/]/).pop() }
function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`
}
const sumOf = (per, k) => Object.values(per || {}).reduce((a, x) => a + (Number(x && x[k]) || 0), 0)

// ---------- 全界面遮罩 ----------
export const QuickEditGate = {
  name: 'QuickEditGate',
  components: { Icon, Confirm, LoadingDots },
  data: () => ({ now: Date.now(), confirmCancel: false }),
  computed: {
    q: () => qe,
    s() { return qe.session },
    file() { return baseName(this.s && this.s.path) },
    elapsed() { return this.s && this.s.startedAt ? fmtElapsed(this.now - new Date(this.s.startedAt).getTime()) : '' },
    perDataset() {
      const per = qe.check && qe.check.perDataset
      if (!per) return []
      const titles = {}
      for (const d of (this.s && this.s.datasets) || []) titles[d.id] = d.title || d.id
      return Object.entries(per).map(([id, v]) => ({ id, title: titles[id] || id, insert: v.insert || 0, update: v.update || 0, delete: v.delete || 0, unchanged: v.unchanged || 0 }))
    },
    totals() { const per = qe.check && qe.check.perDataset; return { insert: sumOf(per, 'insert'), update: sumOf(per, 'update'), delete: sumOf(per, 'delete') } },
    changed() { return this.totals.insert + this.totals.update + this.totals.delete > 0 },
    shownErrors() { return qe.errors.slice(0, 500) }
  },
  watch: {
    s(v) {
      // 遮罩出现时锁定下层界面（键盘焦点/读屏），消失后恢复
      const app = document.getElementById('app')
      if (app) { if (v) app.setAttribute('inert', ''); else app.removeAttribute('inert') }
    }
  },
  mounted() { this._t = setInterval(() => { this.now = Date.now() }, 1000) },
  beforeUnmount() {
    clearInterval(this._t)
    const app = document.getElementById('app'); if (app) app.removeAttribute('inert')
  },
  methods: {
    async reopen() {
      try { await adminApi.quickEditReopen(); toast('已重新打开 Excel', 'ok') } catch (e) { toastError(e) }
    },
    async doCheck() {
      qe.busy = true; qe.stage = 'checking'
      try {
        const r = await adminApi.quickEditCheck()
        qe.check = r; qe.errors = r.errors || []
        qe.stage = 'result'
      } catch (e) {
        qe.stage = 'edit'
        toastError(e)
      }
      qe.busy = false
    },
    async doCommit() {
      qe.busy = true; qe.stage = 'committing'
      try {
        const r = await adminApi.quickEditCommit()
        qe.session = null; qe.check = null; qe.errors = []; qe.stage = 'edit'
        qe.rev++
        const sm = r && r.summary
        const t = sm ? `（新增 ${sumOf(sm, 'insert')}、修改 ${sumOf(sm, 'update')}、删除 ${sumOf(sm, 'delete')}）` : ''
        toast('导入完成，数据已更新' + t, 'ok', 5000)
      } catch (e) {
        const errs = errorsOf(e)
        if (e instanceof ApiError && e.code === 'IMPORT_INVALID' && errs.length) {
          qe.errors = errs; qe.check = { ...(qe.check || {}), valid: false }; qe.stage = 'result'
        } else { qe.stage = 'result'; toastError(e) }
        if (e instanceof ApiError && e.code === 'NO_ACTIVE_SESSION') { qe.session = null }
      }
      qe.busy = false
    },
    async doCancel() {
      this.confirmCancel = false
      try {
        await adminApi.quickEditCancel()
        qe.session = null; qe.check = null; qe.errors = []; qe.stage = 'edit'
        toast('已放弃 Excel 快速编辑，临时文件已删除', 'info')
      } catch (e) { toastError(e) }
    },
    backToEdit() { qe.stage = 'edit'; refreshQuickEdit() },
    report() { download(adminApi.quickEditReportUrl()) },
    fmtVal(v) { return v === null || v === undefined || v === '' ? '（空）' : String(v) }
  },
  template: `
  <Teleport to="body">
    <div v-if="s" class="fb-lockmask" role="alertdialog" aria-modal="true" aria-label="Excel 快速编辑进行中">
      <div class="fb-lockcard" style="width:min(640px,94vw)" :style="qe.stage==='result' && qe.errors.length ? {width:'min(880px,94vw)'} : {}">
        <!-- 编辑中 / 校验中 -->
        <template v-if="qe.stage==='edit' || qe.stage==='checking'">
          <div class="hd">
            <div class="ic"><Icon name="excel" :size="22" /></div>
            <div><div class="t">已在 Excel 中打开 {{ file }}</div>
              <div class="d">请在 Excel 中修改数据并保存（Ctrl+S），然后回到此处点击「导入更新」。在此期间看板界面已锁定，避免两边同时修改。</div></div>
          </div>
          <div class="fb-url path" :title="s.path">{{ s.path }}</div>
          <div class="fb-status-list">
            <div class="r"><span class="k">包含的数据集</span><span>{{ (s.datasets||[]).map(d=>d.title||d.id).join('、') || '—' }}</span></div>
            <div class="r"><span class="k">文件状态</span>
              <i class="fb-dot" :class="s.modifiedSinceStart ? 'run' : ''"></i><span>{{ s.modifiedSinceStart ? '已检测到保存的修改' : '尚未检测到修改' }}</span></div>
            <div class="r"><span class="k">Excel 状态</span>
              <i class="fb-dot" :class="s.excelLockFile ? 'info' : ''"></i><span>{{ s.excelLockFile ? 'Excel 仍在打开该文件（请先保存）' : 'Excel 已关闭该文件' }}</span></div>
            <div class="r"><span class="k">已进行</span><span class="num">{{ elapsed }}</span></div>
          </div>
          <div class="fb-banner warn" v-if="s.excelLockFile && !s.modifiedSinceStart"><Icon class="ico" name="alert" :size="16" /><span>Excel 里还没有保存修改。修改完成后按 Ctrl+S 保存，再点击「导入更新」。</span></div>
          <div class="acts">
            <button class="fb-btn danger left" :disabled="qe.busy" @click="confirmCancel=true">放弃编辑</button>
            <button class="fb-btn" :disabled="qe.busy" @click="reopen"><Icon name="external" :size="14" />重新打开 Excel</button>
            <button class="fb-btn primary" :disabled="qe.busy" @click="doCheck"><LoadingDots v-if="qe.stage==='checking'" />{{ qe.stage==='checking' ? '正在校验' : '导入更新' }}</button>
          </div>
        </template>

        <!-- 校验结果 -->
        <template v-else>
          <template v-if="qe.errors.length">
            <div class="hd">
              <div class="ic" style="background:color-mix(in srgb,var(--fb-status-alarm) 12%,transparent);color:var(--fb-status-alarm)"><Icon name="x-circle" :size="22" /></div>
              <div><div class="t">发现 {{ qe.errors.length }} 处问题，未导入任何数据</div>
                <div class="d">请回到 Excel 修正下面的单元格并保存，再重新校验。也可以下载带错误标注的文件对照修改。</div></div>
            </div>
            <div class="fb-table-wrap">
              <table class="fb-table compact">
                <thead><tr><th>数据集</th><th>Sheet</th><th class="num">行</th><th>列</th><th>值</th><th>原因</th></tr></thead>
                <tbody><tr v-for="(e,i) in shownErrors" :key="i">
                  <td>{{ e.dataset }}</td><td>{{ e.sheet }}</td><td class="num">{{ e.row }}</td><td>{{ e.field || e.column }}</td>
                  <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis">{{ fmtVal(e.value) }}</td><td class="fb-danger-text">{{ e.reason || e.message }}</td></tr></tbody>
              </table>
            </div>
            <div class="fb-muted" v-if="qe.errors.length>500">仅显示前 500 条，完整列表请下载错误标注版。</div>
            <div class="acts">
              <button class="fb-btn danger left" :disabled="qe.busy" @click="confirmCancel=true">放弃编辑</button>
              <button class="fb-btn" @click="report"><Icon name="download" :size="14" />下载错误标注版</button>
              <button class="fb-btn" :disabled="qe.busy" @click="reopen"><Icon name="external" :size="14" />重新打开 Excel</button>
              <button class="fb-btn primary" :disabled="qe.busy" @click="doCheck">修改后重新校验</button>
            </div>
          </template>
          <template v-else>
            <div class="hd">
              <div class="ic" style="background:color-mix(in srgb,var(--fb-status-run) 14%,transparent);color:var(--fb-status-run)"><Icon name="check-circle" :size="22" /></div>
              <div><div class="t">校验通过，{{ changed ? '确认后将一次性写入' : '没有检测到数据变化' }}</div>
                <div class="d">{{ changed ? '导入在单个事务中完成，并会自动创建快照，必要时可在「审计与快照」中恢复。' : '表格内容与当前数据一致。可以直接结束本次编辑。' }}</div></div>
            </div>
            <div class="fb-table-wrap">
              <table class="fb-table compact">
                <thead><tr><th>数据集</th><th class="num">新增</th><th class="num">修改</th><th class="num">删除</th><th class="num">不变</th></tr></thead>
                <tbody>
                  <tr v-for="d in perDataset" :key="d.id"><td>{{ d.title }}</td>
                    <td class="num"><span :class="d.insert?'fb-ok-text':'fb-muted'">{{ d.insert }}</span></td>
                    <td class="num"><span :class="d.update?'':'fb-muted'" :style="d.update?{color:'var(--fb-accent)'}:{}">{{ d.update }}</span></td>
                    <td class="num"><span :class="d.delete?'fb-danger-text':'fb-muted'">{{ d.delete }}</span></td>
                    <td class="num fb-muted">{{ d.unchanged }}</td></tr>
                  <tr class="total"><td>合计</td><td class="num">{{ totals.insert }}</td><td class="num">{{ totals.update }}</td><td class="num">{{ totals.delete }}</td><td class="num"></td></tr>
                </tbody>
              </table>
            </div>
            <div class="fb-banner warn" v-if="totals.delete>0" style="margin-top:8px"><Icon class="ico" name="alert" :size="16" /><span>将删除 {{ totals.delete }} 行数据。Excel 中被删掉的行会从数据集里移除。</span></div>
            <div class="acts">
              <button class="fb-btn danger left" :disabled="qe.busy" @click="confirmCancel=true">放弃编辑</button>
              <button class="fb-btn" :disabled="qe.busy" @click="backToEdit">返回继续修改</button>
              <button class="fb-btn primary" :disabled="qe.busy" @click="doCommit">{{ qe.stage==='committing' ? '正在导入…' : (changed ? '确认导入' : '结束编辑') }}</button>
            </div>
          </template>
        </template>
      </div>
      <Confirm v-if="confirmCancel" top title="放弃本次 Excel 编辑？" message="Excel 中尚未导入的修改将被丢弃，临时文件会被删除。数据集内容保持不变。" confirm-text="放弃编辑" danger @close="confirmCancel=false" @confirm="doCancel" />
    </div>
  </Teleport>`,
  setup() { return { qe } }
}

// ---------- 启动对话框：选择范围后打开 Excel ----------
export const QuickEditDialog = {
  name: 'QuickEditDialog',
  components: { Modal, Radio, Checkbox, Icon },
  props: { current: Object, datasets: Array },
  emits: ['close'],
  data() { return { scope: this.current ? 'current' : 'all', picked: [], starting: false } },
  computed: {
    ids() {
      if (this.scope === 'current') return this.current ? [this.current.id] : []
      if (this.scope === 'pick') return this.picked
      return [] // 空数组 = 全部
    },
    canStart() { return this.scope !== 'pick' || this.picked.length > 0 }
  },
  methods: {
    flip(id) { const i = this.picked.indexOf(id); if (i >= 0) this.picked.splice(i, 1); else this.picked.push(id) },
    async go() {
      this.starting = true
      const ok = await startQuickEdit(this.ids)
      this.starting = false
      if (ok) this.$emit('close')
    }
  },
  template: `
  <Modal title="Excel 快速编辑" width="520px" @close="$emit('close')">
    <p style="margin-top:0;line-height:1.7;color:var(--fb-text-2)">把数据导出到一个临时 Excel 文件并自动打开。你在 Excel 里直接增删改，保存后回到这里点击「导入更新」，系统会先校验格式再一次性写入。</p>
    <div class="fb-stack" style="gap:10px;margin:14px 0 4px">
      <Radio v-if="current" name="qe-scope" v-model="scope" value="current">仅当前数据集：{{ current.title }}（{{ current.rowCount ?? '—' }} 行）</Radio>
      <Radio name="qe-scope" v-model="scope" value="all">全部数据集（每个数据集一个工作表）</Radio>
      <Radio name="qe-scope" v-model="scope" value="pick">自选数据集</Radio>
    </div>
    <div v-if="scope==='pick'" class="fb-stack" style="padding:10px 12px;background:var(--fb-surface-2);border-radius:var(--fb-radius-md);max-height:200px;overflow:auto">
      <Checkbox v-for="d in datasets" :key="d.id" :modelValue="picked.includes(d.id)" @update:modelValue="flip(d.id)">{{ d.title }}　<span class="fb-muted">{{ d.id }}</span></Checkbox>
    </div>
    <div class="fb-banner" style="margin-top:14px"><Icon class="ico" name="info" :size="16" /><span>编辑期间看板界面会被锁定；不要修改表头与 Sheet 名称。</span></div>
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn primary" :disabled="!canStart || starting" @click="go"><Icon name="excel" :size="14" />{{ starting ? '正在打开…' : '打开 Excel' }}</button>
    </template>
  </Modal>`
}
