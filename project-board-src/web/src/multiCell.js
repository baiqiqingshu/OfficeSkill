import { useId } from 'vue'
import { api } from './api.js'
import { FloatPanel } from './ui.js'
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

// 浮层栈在 document 捕获阶段处理 Esc，需与点击外部的 close 区分。
const ChoicePanel = {
  extends: FloatPanel,
  emits: ['escape'],
  methods: { onEsc() { this.$emit('escape') } }
}

const ChoiceLabel = {
  props: { column: Object, value: String },
  computed: { tone() { return this.value && this.column.choiceColor?.(this.value) } },
  template: `
    <span v-if="tone" class="mt-choice" :data-tone="tone">{{ value }}</span>
    <span v-else-if="value">{{ value }}</span>
    <span v-else class="mc-choice-empty">{{ column.rules?.required ? '请选择' : '留空' }}</span>`
}

// 只在激活格挂载。文本草稿交给原生控件管理，避免逐字触发表格渲染或被刷新覆盖。
export const MultiCell = {
  name: 'MultiCell',
  components: { ChoicePanel, ChoiceLabel },
  setup() { return { listId: useId() } },
  props: { row: Object, column: Object, dataset: String },
  emits: ['finish', 'saving', 'failed'],
  data() {
    const original = this.row[this.column.field] ?? null
    const initial = inputValue(this.column.type, original)
    return {
      original, initial, draft: initial, anchor: null, active: -1,
      creating: false, optionName: '',
      saving: false, closed: false, composing: false, error: ''
    }
  },
  computed: {
    label() { return this.column.title || this.column.field },
    changedElsewhere() { return (this.row[this.column.field] ?? null) !== this.original },
    numeric() { return ['number', 'int'].includes(this.column.type) },
    canCreate() { return this.column.type === 'enum' && this.column.editable },
    choices() {
      const options = this.column.type === 'bool' ? ['是', '否'] : this.column.rules?.enum ?? []
      if (!Array.isArray(options) || (!options.length && !this.canCreate)) return null
      const items = [...new Set(options.map(String).filter(Boolean))]
      if (!this.column.rules?.required) items.unshift('')
      return items
    },
    dateType() {
      if (this.column.type === 'datetime') return 'datetime-local'
      if (this.column.type === 'date') return 'date'
      return null
    }
  },
  mounted() {
    const el = this.$refs.input
    if (this.choices) {
      el.focus({ preventScroll: true })
      return
    }
    el.value = this.initial
    // 浏览器可能规范化换行与日期秒数；不改动时不要写回。
    this.initial = el.value
    el.focus({ preventScroll: true })
    if (el.tagName === 'TEXTAREA') el.select()
  },
  beforeUnmount() { this.closed = true },
  methods: {
    openChoices() {
      if (this.closed || this.anchor) return
      this.anchor = this.$refs.input
      this.active = Math.max(0, this.choices.indexOf(this.draft))
      this.scrollActive()
    },
    scrollActive() {
      this.$nextTick(() => this.$refs.list?.children[this.active]?.scrollIntoView({ block: 'nearest' }))
    },
    cancelChoices() {
      if (!this.saving && !this.closed) this.finish()
    },
    startCreate() {
      if (this.saving || this.closed) return
      // 键盘激活时先移走焦点，避免卸载新增按钮触发无目标的 focusout。
      this.$refs.input.focus({ preventScroll: true })
      this.creating = true
      this.error = ''
      this.$nextTick(() => {
        this.$refs.option?.focus({ preventScroll: true })
        this.$refs.create?.scrollIntoView({ block: 'nearest' })
      })
    },
    cancelCreate() {
      if (this.saving || this.closed || this.composing) return
      if (!this.creating) return this.cancelChoices()
      this.$refs.input.focus({ preventScroll: true })
      this.creating = false
      this.optionName = ''
      this.error = ''
      this.scrollActive()
    },
    confirmCreate() {
      const name = this.optionName.trim()
      if (!name || this.composing || this.saving || this.closed) return
      const index = this.choices.indexOf(name)
      if (index >= 0) return this.pick(index)
      this.$refs.option.focus({ preventScroll: true })
      this.save(name)
    },
    optionKeydown(event) {
      if (event.key !== 'Enter' || this.composing || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      if (!event.repeat) this.confirmCreate()
    },
    pick(index) {
      if (this.saving || this.closed || this.composing || this.choices[index] === undefined) return
      if (this.creating) this.cancelCreate()
      this.active = index
      this.draft = this.choices[index]
      this.error = ''
      this.save()
    },
    finish() {
      this.closed = true
      this.$emit('finish', this.$refs.input === document.activeElement || !!this.$refs.create?.contains(document.activeElement))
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
      } else if (this.choices) {
        if (this.canCreate && event.key === 'ArrowDown' && this.active >= this.choices.length - 1) {
          event.preventDefault()
          this.$refs.add?.focus()
          return
        }
        // Tab 保留浏览器默认移焦，由 focusout 取消未确认的高亮项。
        if (!['ArrowUp', 'ArrowDown', 'Enter', ' '].includes(event.key)) return
        event.preventDefault()
        if (this.saving) return
        if (event.key === 'Enter' || event.key === ' ') {
          if (!event.repeat) this.pick(this.active)
        } else {
          const next = this.active + (event.key === 'ArrowDown' ? 1 : -1)
          this.active = Math.max(0, Math.min(this.choices.length - 1, next))
          this.scrollActive()
        }
      } else if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        if (!event.repeat) this.save()
      }
    },
    blur(event) {
      if (this.choices) {
        // 新增区被 Teleport 到 body，但与触发器属于同一个编辑器。
        if (event?.relatedTarget && (event.relatedTarget === this.$refs.input || this.$refs.create?.contains(event.relatedTarget))) return
        this.cancelChoices()
        return
      }
      // 先让中文输入法落字；失败后失焦不再自动重试同一份草稿。
      this.$nextTick(() => {
        if (!this.error && !this.composing) this.save()
      })
    },
    compositionEnd() {
      this.composing = false
      if (this.$refs.input !== document.activeElement) this.blur()
    },
    async save(newOption) {
      const el = this.$refs.input
      if (this.closed || this.saving || this.composing || !el) return
      const { field, type } = this.column
      const { original } = this
      if (!this.choices && el.validity.badInput) return this.fail('请填写完整的日期或时间')
      const addOption = this.canCreate && !!newOption && !this.choices.includes(newOption)
      const raw = newOption ?? (this.choices ? this.draft : el.value)
      if (!addOption && raw === this.initial) return this.finish()
      if (this.changedElsewhere) return this.fail(conflict)
      let value = this.numeric ? raw.trim() : raw
      const column = addOption
        ? { ...this.column, rules: { ...this.column.rules, enum: [value] } }
        : this.column
      const error = validateCell(column, value)
      if (error) return this.fail(error + '，请修改后重试')
      if (value === '') value = null
      else if (this.numeric) {
        value = Number(value)
        if (!Number.isFinite(value) || (type === 'int' && !Number.isSafeInteger(value))) {
          return this.fail('数字超出可编辑范围')
        }
      } else if (type === 'bool') value = value === '是'
      else if (type === 'datetime') value = value.replace('T', ' ')
      if (!addOption && value === original) return this.finish()

      this.saving = true
      this.$emit('saving')
      let result
      try {
        result = await api(`/api/admin/datasets/${encodeURIComponent(this.dataset)}/cell`, {
          method: 'PATCH', body: { rid: this.row._rid, field, value, original, ...(addOption ? { addOption: true } : {}) }
        })
      } catch (err) {
        this.saving = false
        this.fail(err.status === 409 ? conflict : (err.message || '未能保存') + '，按 Enter 重试或 Esc 取消')
        if (this.creating) this.$nextTick(() => this.$refs.option?.focus())
        return
      }
      if (!this.closed) this.finish()
      notifyDataChanged(this.dataset, result.revision)
    }
  },
  template: `
    <span class="mc-editor" :class="{'mc-invalid':error || changedElsewhere}"
      :aria-busy="saving" :title="error || 'Enter 保存，Esc 取消'"
      @click.stop @dblclick.stop @keydown.stop="keydown" @input="error=''" @focusout="blur"
      @compositionstart="composing=true" @compositionend="compositionEnd">
      <template v-if="choices">
        <button ref="input" type="button" class="mc-input mc-choice-trigger" role="combobox"
          :aria-label="label" :aria-invalid="!!error" :aria-disabled="saving" :aria-expanded="!!anchor"
          :aria-controls="anchor ? listId : undefined"
          :aria-activedescendant="anchor && choices.length ? listId+'-'+active : undefined"
          @focus="openChoices" @click="creating ? cancelCreate() : openChoices()">
          <ChoiceLabel :column="column" :value="draft"/>
        </button>
        <ChoicePanel v-if="anchor" :anchor="anchor" match-width panel-class="mc-choice-menu"
          @close="cancelChoices" @escape="cancelCreate">
          <!-- Teleport 后仍让焦点留在触发器，避免 click 前先触发 focusout。 -->
          <div ref="list" :id="listId" role="listbox" :aria-label="label" @mousedown.prevent>
            <div v-for="(item,i) in choices" :key="item" :id="listId+'-'+i"
              class="mc-choice-option" :class="{'is-active':i===active}" role="option"
              :aria-selected="item===draft" @click="pick(i)">
              <ChoiceLabel :column="column" :value="item"/>
              <span v-if="item===draft" class="mc-choice-check" aria-hidden="true">✓</span>
            </div>
          </div>
          <div v-if="canCreate" ref="create" class="mc-create" @focusout="blur" @keydown.stop>
            <button v-if="!creating" ref="add" type="button" class="mc-create-add" :disabled="saving"
              @mousedown.prevent @click="startCreate" @keydown.up.prevent="$refs.input.focus()">＋ 新增选项</button>
            <template v-else>
              <input ref="option" v-model="optionName" class="mc-create-input" placeholder="输入选项名称"
                aria-label="选项名称" :aria-invalid="!!error" :readonly="saving"
                @input="error=''" @compositionstart="composing=true" @compositionend="composing=false"
                @keydown="optionKeydown">
              <div class="mc-create-actions" @mousedown.prevent>
                <button type="button" class="fb-btn small" :disabled="saving" @click="cancelCreate">取消</button>
                <button type="button" class="fb-btn small primary" :disabled="saving || !optionName.trim()"
                  @click="confirmCreate">添加并选中</button>
              </div>
            </template>
          </div>
        </ChoicePanel>
      </template>
      <input v-else-if="dateType" ref="input" class="mc-input" :type="dateType" step="1"
        :readonly="saving" :aria-label="label" :aria-invalid="!!error">
      <textarea v-else ref="input" class="mc-input" rows="1" wrap="off" :inputmode="numeric ? 'decimal' : 'text'"
        :readonly="saving" :aria-label="label" :aria-invalid="!!error"></textarea>
    </span>`
}
