// 管理端 - Excel：模板/导出/导入三步向导（上传→校验差异→确认），错误标注下载
import { adminApi } from '../api.js'
import { toast, toastError } from '../store.js'
import { Modal, ConfirmName } from '../ui.js'
import { download } from '../util.js'

const ImportWizard = {
  props: { dataset: Object },
  components: { Modal, ConfirmName },
  emits: ['close', 'done'],
  data: () => ({
    step: 0, file: null, mode: 'upsert',
    result: null, importId: null, committing: false, syncConfirm: false
  }),
  methods: {
    pick(e) { this.file = e.target.files[0] || null },
    async upload() {
      if (!this.file) { toast('请选择 .xlsx 文件', 'error'); return }
      try {
        const res = await adminApi.importExcel(this.dataset.id, this.file, this.mode)
        this.result = res
        this.importId = res.importId
        this.step = 1
      } catch (e) { toastError(e) }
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
  <Modal :title="'导入数据：'+dataset.title" width="680px" @close="$emit('close')">
    <div class="fb-muted" style="margin-bottom:12px">第 {{ step+1 }} / 3 步：{{ ['上传文件','校验结果与差异','确认导入'][step] }}</div>

    <template v-if="step===0">
      <div class="fb-form-row"><label>文件</label><div class="ctl">
        <input type="file" accept=".xlsx" class="fb-input" style="width:100%" @change="pick" />
        <div class="hint">仅支持 .xlsx，≤50MB；建议使用「下载模板」或「导出数据」的文件修改后导入。</div></div></div>
      <div class="fb-form-row"><label>导入模式</label><div class="ctl">
        <label style="margin-right:16px"><input type="radio" class="fb-checkbox" value="upsert" v-model="mode" /> 追加/更新（不删除）</label>
        <label><input type="radio" class="fb-checkbox" value="replace" v-model="mode" /> 整表同步（库中有、文件中无的行将删除）</label></div></div>
    </template>

    <template v-else-if="step===1">
      <div v-if="errs().length" class="fb-danger-text" style="margin-bottom:8px">
        发现 {{ result.errorCount ?? errs().length }} 个错误，须修正后重新上传：</div>
      <table class="fb-table" v-if="errs().length" style="max-height:260px;display:block;overflow:auto">
        <thead><tr><th>行</th><th>列</th><th>原值</th><th>原因</th></tr></thead>
        <tbody><tr v-for="(e,i) in errs().slice(0,1000)" :key="i">
          <td class="num">{{ e.row }}</td><td>{{ e.field || e.column }}</td><td>{{ e.value }}</td><td class="fb-danger-text">{{ e.reason || e.message }}</td>
        </tr></tbody>
      </table>
      <div v-else>
        <p>校验通过。差异预览：
          <span class="fb-tag run">新增 {{ diff().insert ?? diff().inserts ?? 0 }}</span>
          <span class="fb-tag info">修改 {{ diff().update ?? diff().updates ?? 0 }}</span>
          <span class="fb-tag warn">删除 {{ diff().delete ?? diff().deletes ?? 0 }}</span>
          <span class="fb-tag">不变 {{ diff().unchanged ?? 0 }}</span>
        </p>
        <p v-if="result.warnings && result.warnings.length" class="fb-muted">
          警告：{{ result.warnings.join('；') }}</p>
      </div>
      <div v-if="importId && errs().length" style="margin-top:8px">
        <a class="fb-btn small" :href="reportUrl()">下载错误标注版 xlsx</a>
      </div>
    </template>

    <template v-else>
      <p v-if="mode==='replace'" class="fb-danger-text">整表同步将删除库中存在但文件中缺少的行，且不可撤销（系统会自动创建快照）。</p>
      <p>即将提交：新增 {{ diff().insert ?? diff().inserts ?? 0 }}、修改 {{ diff().update ?? diff().updates ?? 0 }}、删除 {{ diff().delete ?? diff().deletes ?? 0 }}。</p>
    </template>

    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn" v-if="step>0" @click="step=0">重新上传</button>
      <button class="fb-btn primary" v-if="step===0" :disabled="!file" @click="upload">上传并校验</button>
      <button class="fb-btn primary" v-if="step===1 && !errs().length" @click="step=2">下一步</button>
      <button class="fb-btn danger" v-if="step===2" :disabled="committing" @click="commit">{{ committing?'提交中…':'确认导入' }}</button>
    </template>
  </Modal>
  <ConfirmName v-if="syncConfirm" title="整表同步确认"
    :message="'整表同步将删除库中多余的行。请输入数据集 ID 确认。'"
    :name="dataset.id" label="继续" @close="syncConfirm=false" @confirm="syncConfirm=false;commit()" />`
}

export const ExcelSection = {
  components: { ImportWizard },
  data: () => ({ datasets: [], wizardFor: null }),
  async mounted() {
    try { this.datasets = await adminApi.datasets() || [] } catch (e) { toastError(e) }
  },
  methods: {
    tpl(id) { download(adminApi.templateUrl(id)) },
    exp(id) { download(adminApi.exportUrl(id)) }
  },
  template: `
  <div>
    <div class="fb-section-title">Excel 导入导出</div>
    <div v-for="d in datasets" :key="d.id" class="fb-list-item">
      <div class="grow"><b>{{ d.title }}</b> <span class="fb-muted">{{ d.id }} · {{ d.rowCount ?? '—' }} 行</span></div>
      <button class="fb-btn small" @click="tpl(d.id)">下载模板</button>
      <button class="fb-btn small" @click="exp(d.id)">导出数据</button>
      <button class="fb-btn small primary" @click="wizardFor=d">上传导入</button>
    </div>
    <div v-if="!datasets.length" class="fb-widget-state" style="height:200px">暂无数据集</div>
    <ImportWizard v-if="wizardFor" :dataset="wizardFor" @close="wizardFor=null" @done="wizardFor=null" />
  </div>`
}
