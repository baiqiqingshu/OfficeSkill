// 管理端 - Excel：Excel 快速编辑（推荐）、模板/导出/导入三步向导（上传→校验差异→确认），错误标注下载
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { Modal, ConfirmName, Radio, EmptyState } from '../ui.js'
import { Icon } from '../icons.js'
import { QuickEditDialog, qe } from '../quickedit.js'
import { download } from '../util.js'

const ImportWizard = {
  props: { dataset: Object },
  components: { Modal, ConfirmName, Radio, Icon },
  emits: ['close', 'done'],
  data: () => ({
    step: 0, file: null, mode: 'upsert',
    result: null, importId: null, committing: false, syncConfirm: false, uploading: false
  }),
  methods: {
    pick(e) { this.file = e.target.files[0] || null },
    async upload() {
      if (!this.file) { toast('请选择 .xlsx 文件', 'error'); return }
      this.uploading = true
      try {
        const res = await adminApi.importExcel(this.dataset.id, this.file, this.mode)
        this.result = res
        this.importId = res.importId
        this.step = 1
      } catch (e) { toastError(e) }
      this.uploading = false
    },
    async commit() {
      if (this.mode === 'replace' && !this.syncConfirm) { this.syncConfirm = true; return }
      this.committing = true
      try {
        await adminApi.commitImport(this.importId, this.mode)
        toast('导入完成', 'ok'); this.$emit('done'); this.$emit('close')
      } catch (e) { toastError(e) }
      this.committing = false
    },
    reportUrl() { return this.importId ? adminApi.reportUrl(this.importId) : '#' },
    errs() { return (this.result && this.result.errors) || [] },
    diff() { return (this.result && (this.result.diff || this.result.summary)) || {} }
  },
  template: `
  <Modal :title="'导入数据：'+dataset.title" width="700px" @close="$emit('close')">
    <div class="fb-steps"><span class="st" :class="{on: step>=0}"></span><span class="st" :class="{on: step>=1}"></span><span class="st" :class="{on: step>=2}"></span></div>
    <div class="fb-muted" style="margin-bottom:14px">第 {{ step+1 }} / 3 步：{{ ['上传文件','校验结果与差异','确认导入'][step] }}</div>

    <template v-if="step===0">
      <div class="fb-form-row"><label>文件</label><div class="ctl">
        <input type="file" accept=".xlsx" class="fb-input" style="width:100%" @change="pick" />
        <div class="hint">仅支持 .xlsx，不超过 50MB；建议使用「下载模板」或「导出数据」的文件修改后导入。</div></div></div>
      <div class="fb-form-row"><label>导入模式</label><div class="ctl fb-stack" style="padding-top:6px">
        <Radio name="imp-mode" v-model="mode" value="upsert">追加 / 更新（不删除已有行）</Radio>
        <Radio name="imp-mode" v-model="mode" value="replace">整表同步（库中有、文件中没有的行将被删除）</Radio></div></div>
    </template>

    <template v-else-if="step===1">
      <div v-if="errs().length" class="fb-banner error" style="margin-bottom:10px"><Icon class="ico" name="x-circle" :size="16" />
        <span>发现 {{ result.errorCount ?? errs().length }} 个错误，请修正后重新上传。</span></div>
      <div class="fb-table-wrap" v-if="errs().length" style="max-height:280px">
        <table class="fb-table compact">
          <thead><tr><th class="num">行</th><th>列</th><th>原值</th><th>原因</th></tr></thead>
          <tbody><tr v-for="(e,i) in errs().slice(0,1000)" :key="i">
            <td class="num">{{ e.row }}</td><td>{{ e.field || e.column }}</td><td>{{ e.value }}</td><td class="fb-danger-text">{{ e.reason || e.message }}</td>
          </tr></tbody>
        </table>
      </div>
      <div v-else>
        <div class="fb-banner" style="margin-bottom:10px"><Icon class="ico" name="check-circle" :size="16" /><span>校验通过，差异预览如下。</span></div>
        <div class="fb-row wrap">
          <span class="fb-tag run">新增 {{ diff().insert ?? diff().inserts ?? 0 }}</span>
          <span class="fb-tag info">修改 {{ diff().update ?? diff().updates ?? 0 }}</span>
          <span class="fb-tag warn">删除 {{ diff().delete ?? diff().deletes ?? 0 }}</span>
          <span class="fb-tag">不变 {{ diff().unchanged ?? 0 }}</span>
        </div>
        <p v-if="result.warnings && result.warnings.length" class="fb-muted">警告：{{ result.warnings.join('；') }}</p>
      </div>
      <div v-if="importId && errs().length" style="margin-top:10px">
        <a class="fb-btn small" :href="reportUrl()"><Icon name="download" :size="13" />下载错误标注版 xlsx</a>
      </div>
    </template>

    <template v-else>
      <div v-if="mode==='replace'" class="fb-banner warn" style="margin-bottom:10px"><Icon class="ico" name="alert" :size="16" /><span>整表同步将删除库中存在但文件中缺少的行，且不可撤销（系统会自动创建快照）。</span></div>
      <p>即将提交：新增 <b>{{ diff().insert ?? diff().inserts ?? 0 }}</b> 行、修改 <b>{{ diff().update ?? diff().updates ?? 0 }}</b> 行、删除 <b>{{ diff().delete ?? diff().deletes ?? 0 }}</b> 行。</p>
    </template>

    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" v-if="step>0" @click="step=0">重新上传</button>
      <button class="fb-btn primary" v-if="step===0" :disabled="!file||uploading" @click="upload">{{ uploading ? '校验中…' : '上传并校验' }}</button>
      <button class="fb-btn primary" v-if="step===1 && !errs().length" @click="step=2">下一步</button>
      <button class="fb-btn primary" v-if="step===2" :disabled="committing" @click="commit">{{ committing?'提交中…':'确认导入' }}</button>
    </template>
  </Modal>
  <ConfirmName v-if="syncConfirm" title="整表同步确认"
    message="整表同步将删除库中多余的行。请输入数据集 ID 确认。"
    :name="dataset.id" label="继续" @close="syncConfirm=false" @confirm="syncConfirm=false;commit()" />`
}

export const ExcelSection = {
  components: { ImportWizard, QuickEditDialog, EmptyState, Icon },
  data: () => ({ datasets: [], wizardFor: null, qeOpen: false, qeCurrent: null }),
  async mounted() { await this.load() },
  watch: { 'qe.rev'() { this.load() } },
  methods: {
    async load() { try { this.datasets = await adminApi.datasets() || [] } catch (e) { toastError(e) } },
    tpl(id) { download(adminApi.templateUrl(id)) },
    exp(id) { download(adminApi.exportUrl(id)) },
    quick(d) { this.qeCurrent = d; this.qeOpen = true }
  },
  setup() { return { qe } },
  template: `
  <div>
    <div class="fb-section-head">
      <div><div class="fb-section-title">Excel</div><div class="fb-section-desc">用熟悉的表格批量维护数据；导入前会先校验格式</div></div>
      <button class="fb-btn primary" :disabled="!datasets.length" @click="quick(null)"><Icon name="excel" :size="15" />Excel 快速编辑</button>
    </div>
    <div class="fb-banner" style="margin-bottom:16px"><Icon class="ico" name="info" :size="16" />
      <span><b>快速编辑</b>：自动导出并打开 Excel，改完保存后回到这里点「导入更新」即可，无需手动上传。也可以按数据集分别下载模板、导出数据或上传导入。</span></div>
    <div v-for="d in datasets" :key="d.id" class="fb-list-item">
      <div class="ic"><Icon name="database" :size="17" /></div>
      <div class="grow"><b>{{ d.title }}</b><div class="fb-muted">{{ d.id }} · {{ d.rowCount ?? '—' }} 行</div></div>
      <button class="fb-btn small soft" @click="quick(d)"><Icon name="excel" :size="13" />快速编辑</button>
      <button class="fb-btn small" @click="tpl(d.id)"><Icon name="download" :size="13" />下载模板</button>
      <button class="fb-btn small" @click="exp(d.id)"><Icon name="download" :size="13" />导出数据</button>
      <button class="fb-btn small" @click="wizardFor=d"><Icon name="upload" :size="13" />上传导入</button>
    </div>
    <EmptyState v-if="!datasets.length" icon="excel" title="暂无数据集" desc="先到「数据」里创建数据集。" />
    <ImportWizard v-if="wizardFor" :dataset="wizardFor" @close="wizardFor=null" @done="wizardFor=null;load()" />
    <QuickEditDialog v-if="qeOpen" :current="qeCurrent" :datasets="datasets" @close="qeOpen=false" />
  </div>`
}
