import { api } from './api.js'
import { notifyDataChanged } from './store.js'
import { validateCell } from './rowedit.js'
import './multiCell.css'

function inputValue(type, value) {
  if (value == null || value === '') return ''
  if (type === 'bool') return [true, 1, '1', 'true', '是'].includes(value) ? '是' : '否'
  if (type === 'datetime') return String(value).replace(' ', 'T')
  return String(value)
}

export const MultiCell = {
  name: 'MultiCell',
  props: {
    row: { type: Object, required: true },
    column: { type: Object, required: true },
    dataset: String,
    editable: Boolean
  },
  data: () => ({ edit: null }),
  computed: {
    identity() {
      const { field, type } = this.column
      if (!this.editable || !this.dataset || !field || field === '_rid' || this.row._rid == null || this.row._rid === '') return ''
      return JSON.stringify([this.dataset, this.row._rid, field, type])
    },
    current() { return this.row[this.column.field] ?? null },
    label() { return this.column.title || this.column.field },
    changedElsewhere() { return this.edit && this.current !== this.edit.original },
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
  watch: {
    // 刷新可能替换整行对象；只在单元格身份变化或失去编辑权限时放弃会话。
    identity() { this.edit = null }
  },
  methods: {
    begin() {
      if (!this.identity || this.edit) return
      const original = this.current
      const initial = inputValue(this.column.type, original)
      this.edit = { original, initial, draft: initial, saving: false, error: '' }
      this.$nextTick(() => {
        const el = this.$refs.input
        el?.focus()
        if (el?.tagName === 'TEXTAREA') el.select()
      })
    },
    activate(event) {
      const touch = event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents ||
        (!event.pointerType && window.matchMedia?.('(pointer: coarse)').matches)
      if (touch || event.pointerType === 'pen' || event.detail === 0) this.begin()
    },
    finish() {
      if (this.edit?.saving) return
      const restore = this.$refs.editor?.contains(document.activeElement)
      this.edit = null
      if (restore) this.$nextTick(() => this.$refs.display?.focus({ preventScroll: true }))
    },
    keydown(event) {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        this.finish()
      } else if (event.key === 'Enter' && !event.shiftKey && event.target === this.$refs.input) {
        event.preventDefault()
        if (!event.repeat) this.save()
      }
    },
    async save() {
      const session = this.edit
      if (!session || session.saving || !this.identity || this.changedElsewhere) return
      const { field, type } = this.column
      const { original, draft, initial } = session
      if (this.$refs.input.validity?.badInput) {
        session.error = '请填写完整的日期或时间'
        return
      }
      if (draft === initial) return this.finish()
      let value = this.numeric ? draft.trim() : draft
      session.error = validateCell(this.column, value)
      if (session.error) return
      if (value === '') value = null
      else if (this.numeric) {
        value = Number(value)
        if (!Number.isFinite(value) || (type === 'int' && !Number.isSafeInteger(value))) {
          session.error = '数字超出可编辑范围'
          return
        }
      } else if (type === 'bool') value = value === '是'
      else if (type === 'datetime') value = value.replace('T', ' ')
      if (value === original) return this.finish()

      session.saving = true
      try {
        await api(`/api/admin/datasets/${encodeURIComponent(this.dataset)}/cell`, {
          method: 'PATCH', body: { rid: this.row._rid, field, value, original }
        })
      } catch (err) {
        session.saving = false
        session.error = err.message || '未能保存，请重试'
        return
      }
      // 请求期间表格可能已复用该组件，不关闭另一条记录的编辑器。
      session.saving = false
      if (this.edit === session) this.finish()
      notifyDataChanged()
    }
  },
  template: `
    <slot v-if="!identity">{{ current }}</slot>
    <span v-else-if="!edit" ref="display" class="mc-display" tabindex="0" role="button"
      :aria-label="'编辑' + label + '：' + (current ?? '空')"
      :title="String(current ?? '') + '  双击、轻触或按 Enter 编辑'"
      @click="activate" @dblclick.stop.prevent="begin"
      @keydown.enter.stop.prevent="!$event.repeat && begin()" @keydown.f2.stop.prevent="begin"
      @keydown.space.stop.prevent="begin">
      <slot>{{ current }}</slot>
    </span>
    <span v-else ref="editor" class="mc-editor" :class="{'mc-invalid':edit.error || changedElsewhere}"
      :aria-busy="edit.saving" title="" @click.stop @dblclick.stop @keydown.stop="keydown" @input="edit.error=''">
      <select v-if="choices" ref="input" class="mc-input" v-model="edit.draft" :disabled="edit.saving" :aria-label="label">
        <option value="">留空</option>
        <option v-if="edit.initial && !choices.includes(edit.initial)" disabled :value="edit.initial">{{ edit.initial }}</option>
        <option v-for="item in choices" :key="item" :value="item">{{ item }}</option>
      </select>
      <input v-else-if="dateType" ref="input" class="mc-input" :type="dateType" step="1"
        v-model="edit.draft" :readonly="edit.saving" :aria-label="label">
      <textarea v-else ref="input" class="mc-input" :rows="numeric ? 1 : 2" :inputmode="numeric ? 'decimal' : 'text'"
        v-model="edit.draft" :readonly="edit.saving" :aria-label="label" :aria-invalid="!!edit.error"></textarea>
      <span v-if="changedElsewhere && !edit.saving" role="alert">原值已更新，请复制草稿后取消，再重新编辑。</span>
      <span v-else-if="edit.error" role="alert">{{ edit.error }}</span>
      <span class="mc-actions">
        <button class="fb-btn small" type="button" :disabled="edit.saving" @click="finish">取消</button>
        <button class="fb-btn small primary" type="button" :disabled="edit.saving || changedElsewhere"
          @click="save">{{ edit.saving ? '保存中…' : '保存' }}</button>
      </span>
    </span>`
}
