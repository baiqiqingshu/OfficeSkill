import { api } from './api.js'
import { notifyDataChanged, toast } from './store.js'
import { validateCell } from './rowedit.js'
import './multiCell.css'

function inputValue(type, value) {
  if (value == null || value === '') return ''
  if (type === 'bool') return [true, 1, '1', 'true', '是'].includes(value) ? '是' : '否'
  if (type === 'datetime') return String(value).replace(' ', 'T')
  return String(value)
}

const conflict = '原值已更新，未保存。请复制草稿，按 Esc 后重新编辑。'

// 只在激活格挂载。草稿交给原生控件管理，避免逐字触发表格渲染或被刷新覆盖。
export const MultiCell = {
  name: 'MultiCell',
  props: { row: Object, column: Object, dataset: String },
  emits: ['finish', 'saving', 'failed'],
  data() {
    const original = this.row[this.column.field] ?? null
    return {
      original, initial: inputValue(this.column.type, original),
      saving: false, closed: false, composing: false, error: ''
    }
  },
  computed: {
    label() { return this.column.title || this.column.field },
    changedElsewhere() { return (this.row[this.column.field] ?? null) !== this.original },
    numeric() { return ['number', 'int'].includes(this.column.type) },
    choices() {
      if (this.column.type === 'bool') return ['是', '否']
      const options = this.column.rules?.enum
      return Array.isArray(options) && options.length ? options.map(String) : null
    },
    dateType() {
      if (this.column.type === 'datetime') return 'datetime-local'
      if (this.column.type === 'date') return 'date'
      return null
    }
  },
  mounted() {
    const el = this.$refs.input
    el.value = this.initial
    // 浏览器可能规范化换行与日期秒数；不改动时不要写回。
    this.initial = el.value
    el.focus({ preventScroll: true })
    if (el.tagName === 'TEXTAREA') el.select()
    if (this.choices) {
      try { el.showPicker?.() } catch { /* 不支持直接唤起时仍可用原生下拉 */ }
    }
  },
  beforeUnmount() { this.closed = true },
  methods: {
    finish(restoreSelect = false) {
      this.closed = true
      const input = this.$refs.input
      const restore = input === document.activeElement || (restoreSelect && document.activeElement === document.body)
      this.$emit('finish', restore)
    },
    fail(message) {
      this.error = message
      toast(`${this.label}：${message}`, 'error', 6000)
      if (!this.closed) this.$emit('failed')
    },
    keydown(event) {
      if (this.composing || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!this.saving) this.finish()
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        if (!event.repeat) this.save()
      }
    },
    blur() {
      // 先让中文输入法落字；失败后失焦不再自动重试同一份草稿。
      this.$nextTick(() => {
        if (!this.error && !this.composing) this.save()
      })
    },
    compositionEnd() {
      this.composing = false
      if (this.$refs.input !== document.activeElement) this.blur()
    },
    async save() {
      const el = this.$refs.input
      if (this.closed || this.saving || this.composing || !el) return
      const { field, type } = this.column
      const { original } = this
      if (el.validity.badInput) return this.fail('请填写完整的日期或时间')
      if (el.value === this.initial) return this.finish()
      if (this.changedElsewhere) return this.fail(conflict)
      let value = this.numeric ? el.value.trim() : el.value
      const error = validateCell(this.column, value)
      if (error) return this.fail(error + '，请修改后重试')
      if (value === '') value = null
      else if (this.numeric) {
        value = Number(value)
        if (!Number.isFinite(value) || (type === 'int' && !Number.isSafeInteger(value))) {
          return this.fail('数字超出可编辑范围')
        }
      } else if (type === 'bool') value = value === '是'
      else if (type === 'datetime') value = value.replace('T', ' ')
      if (value === original) return this.finish()

      // 禁用原生 select 会让焦点临时回到 body，不要抢走用户已移至别处的焦点。
      const restoreSelect = !!this.choices && el === document.activeElement
      this.saving = true
      this.$emit('saving')
      let result
      try {
        result = await api(`/api/admin/datasets/${encodeURIComponent(this.dataset)}/cell`, {
          method: 'PATCH', body: { rid: this.row._rid, field, value, original }
        })
      } catch (err) {
        this.saving = false
        this.fail(err.status === 409 ? conflict : (err.message || '未能保存') + '，按 Enter 重试或 Esc 取消')
        return
      }
      if (!this.closed) this.finish(restoreSelect)
      notifyDataChanged(this.dataset, result.revision)
    }
  },
  template: `
    <span class="mc-editor" :class="{'mc-invalid':error || changedElsewhere}"
      :aria-busy="saving" :title="error || 'Enter 保存，Esc 取消'"
      @click.stop @dblclick.stop @keydown.stop="keydown" @input="error=''" @focusout="blur"
      @compositionstart="composing=true" @compositionend="compositionEnd">
      <select v-if="choices" ref="input" class="mc-input" :disabled="saving" :aria-label="label" :aria-invalid="!!error" @change="save">
        <option value="">留空</option>
        <option v-if="initial && !choices.includes(initial)" disabled :value="initial">{{ initial }}</option>
        <option v-for="item in choices" :key="item" :value="item">{{ item }}</option>
      </select>
      <input v-else-if="dateType" ref="input" class="mc-input" :type="dateType" step="1"
        :readonly="saving" :aria-label="label" :aria-invalid="!!error">
      <textarea v-else ref="input" class="mc-input" rows="1" wrap="off" :inputmode="numeric ? 'decimal' : 'text'"
        :readonly="saving" :aria-label="label" :aria-invalid="!!error"></textarea>
    </span>`
}
