// 自研 UI 基础组件：Modal / Drawer / ConfirmName / SchemaForm / JsonField / ToastHost
import { toasts } from './store.js'

export const ToastHost = {
  template: `
  <div class="fb-toasts">
    <div v-for="t in toasts" :key="t.id" class="fb-toast" :class="t.type">{{ t.message }}</div>
  </div>`,
  computed: { toasts: () => toasts }
}

export const Modal = {
  props: { title: String, width: String },
  emits: ['close'],
  computed: { style() { return this.width ? { width: this.width, minWidth: this.width } : {} } },
  template: `
  <div class="fb-mask" @mousedown.self="$emit('close')">
    <div class="fb-modal" :style="style">
      <div class="fb-modal-head"><span>{{ title }}</span>
        <button class="fb-btn text" @click="$emit('close')">✕</button></div>
      <div class="fb-modal-body"><slot/></div>
      <div class="fb-modal-foot" v-if="$slots.foot"><slot name="foot"/></div>
    </div>
  </div>`
}

export const Drawer = {
  props: { title: String, width: { type: String, default: '560px' } },
  emits: ['close'],
  template: `
  <div>
    <div class="fb-mask" style="background:rgba(0,0,0,.3)" @mousedown.self="$emit('close')"></div>
    <div class="fb-drawer" :style="{width}">
      <div class="fb-drawer-head"><span>{{ title }}</span>
        <button class="fb-btn text" @click="$emit('close')">✕</button></div>
      <div class="fb-drawer-body"><slot/></div>
    </div>
  </div>`
}

// 破坏性操作确认：输入名称确认
export const ConfirmName = {
  props: { title: String, message: String, name: String, label: { type: String, default: '确认' } },
  emits: ['close', 'confirm'],
  components: { Modal },
  data: () => ({ input: '' }),
  computed: { ok() { return this.input.trim() === this.name } },
  template: `
  <Modal :title="title || '确认操作'" @close="$emit('close')">
    <p style="margin-top:0">{{ message }}</p>
    <p class="fb-muted">请输入 <b>{{ name }}</b> 以确认：</p>
    <input class="fb-input" style="width:100%" v-model="input" :placeholder="name" />
    <template #foot>
      <button class="fb-btn" @click="$emit('close')">取消</button>
      <button class="fb-btn danger" :disabled="!ok" @click="$emit('confirm')">{{ label }}</button>
    </template>
  </Modal>`
}

// JSON Schema 自动表单（支持 object properties / string / number / integer / boolean /
// enum / array<string> / array<object> 简化）
export const SchemaForm = {
  props: { schema: Object, modelValue: Object, context: Object },
  emits: ['update:modelValue'],
  methods: {
    get(k) { return (this.modelValue || {})[k] },
    set(k, v) {
      const o = { ...(this.modelValue || {}) }
      if (v === undefined || v === '') delete o[k]; else o[k] = v
      this.$emit('update:modelValue', o)
    },
    props2() { return (this.schema && this.schema.properties) || {} },
    required(k) { return (this.schema && this.schema.required || []).includes(k) },
    typeOf(s) { return s.type || (s.enum ? 'string' : 'string') },
    enumOptions(s) {
      if (s.enum) return s.enum
      if (s['x-options']) {
        const src = this.context && this.context[s['x-options']]
        return Array.isArray(src) ? src : []
      }
      return null
    },
    arrItem(s, i, k) { return (this.get(k) || [])[i] },
    setArrItem(k, i, v) {
      const arr = [...(this.get(k) || [])]; arr[i] = v; this.set(k, arr)
    },
    addArrItem(k, s) {
      const arr = [...(this.get(k) || [])]
      arr.push(s.items && s.items.type === 'object' ? {} : '')
      this.set(k, arr)
    },
    delArrItem(k, i) { const arr = [...(this.get(k) || [])]; arr.splice(i, 1); this.set(k, arr) }
  },
  template: `
  <div class="fb-schema-form">
    <div class="fb-form-row" v-for="(s,k) in props2()" :key="k">
      <label>{{ s.title || k }}<span v-if="required(k)" class="fb-danger-text"> *</span></label>
      <div class="ctl">
        <select v-if="enumOptions(s)" class="fb-select" style="width:100%" :value="get(k)" @change="set(k, $event.target.value)">
          <option value="">（未设置）</option>
          <option v-for="o in enumOptions(s)" :key="o" :value="o">{{ o }}</option>
        </select>
        <input v-else-if="typeOf(s)==='boolean'" type="checkbox" class="fb-checkbox" :checked="!!get(k)" @change="set(k, $event.target.checked)" />
        <input v-else-if="typeOf(s)==='number'||typeOf(s)==='integer'" type="number" class="fb-input" style="width:100%"
               :value="get(k)" @change="set(k, $event.target.value===''?undefined:Number($event.target.value))" />
        <template v-else-if="typeOf(s)==='array'">
          <div v-for="(it,i) in (get(k)||[])" :key="i" style="display:flex;gap:6px;margin-bottom:4px">
            <template v-if="s.items && s.items.type==='object'">
              <input v-for="(ps,pk) in (s.items.properties||{})" :key="pk" class="fb-input" style="flex:1"
                     :placeholder="ps.title||pk" :value="it[pk]"
                     @change="setArrItem(k,i,{...it,[pk]:$event.target.value})" />
            </template>
            <input v-else class="fb-input" style="flex:1" :value="it" @change="setArrItem(k,i,$event.target.value)" />
            <button class="fb-btn small" @click="delArrItem(k,i)">删</button>
          </div>
          <button class="fb-btn small" @click="addArrItem(k,s)">+ 添加</button>
        </template>
        <textarea v-else-if="typeOf(s)==='object'" class="fb-textarea" style="width:100%" rows="3"
                  :value="JSON.stringify(get(k)||{},null,1)"
                  @change="set(k, JSON.parse($event.target.value||'{}'))"></textarea>
        <input v-else class="fb-input" style="width:100%" :value="get(k)" @change="set(k,$event.target.value)" :placeholder="s.description"/>
        <div class="hint" v-if="s.description">{{ s.description }}</div>
      </div>
    </div>
  </div>`
}

// JSON 编辑器（保存前校验）
export const JsonField = {
  props: { modelValue: [Object, Array, String] },
  emits: ['update:modelValue', 'valid'],
  data() { return { text: '', err: '' } },
  mounted() { this.text = JSON.stringify(this.modelValue ?? {}, null, 2) },
  watch: {
    modelValue: {
      deep: true,
      handler(v) {
        try { if (JSON.stringify(JSON.parse(this.text || 'null')) !== JSON.stringify(v)) this.text = JSON.stringify(v ?? {}, null, 2) } catch (e) {}
      }
    }
  },
  methods: {
    onInput() {
      try {
        const v = JSON.parse(this.text || 'null')
        this.err = ''
        this.$emit('update:modelValue', v)
        this.$emit('valid', true)
      } catch (e) {
        this.err = 'JSON 语法错误：' + e.message
        this.$emit('valid', false)
      }
    }
  },
  template: `
  <div>
    <textarea class="fb-textarea" style="width:100%;min-height:220px" v-model="text" @input="onInput" spellcheck="false"></textarea>
    <div v-if="err" class="fb-danger-text" style="font-size:12px;margin-top:4px">{{ err }}</div>
  </div>`
}

export const Pager = {
  props: { page: Number, pages: Number },
  emits: ['go'],
  template: `
  <div style="display:flex;gap:6px;align-items:center;font-size:12px" v-if="pages>1">
    <button class="fb-btn small" :disabled="page<=1" @click="$emit('go',page-1)">上一页</button>
    <span class="fb-muted">{{ page }} / {{ pages }}</span>
    <button class="fb-btn small" :disabled="page>=pages" @click="$emit('go',page+1)">下一页</button>
  </div>`
}
