<script setup lang="ts">
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { applyCodeBlockFormat, codeFontSizes, codeThemes, getCodeBlockFormat } from '../utils/markdown'

type CodeLanguage = 'cpp' | 'java' | 'python' | 'javascript' | 'typescript' | 'sql' | 'html' | 'css' | 'json' | 'text'

const props = defineProps<{
  modelValue: string
  label: string
  rows: number
  initialLanguage: CodeLanguage
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const languageOptions: { value: CodeLanguage; label: string }[] = [
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'sql', label: 'SQL' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'text', label: '纯文本' }
]

const editorRoot = ref<HTMLDivElement | null>(null)
const editorHost = ref<HTMLDivElement | null>(null)
const language = ref<CodeLanguage>(props.initialLanguage)
const formatPanelOpen = ref(false)
const selectedFontSize = ref('12')
const selectedTheme = ref('forest')
const copyLabel = ref('复制')
const statusMessage = ref('')
const isFullscreen = ref(false)
const languageCompartment = new Compartment()
let editorView: EditorView | null = null
let languageRequest = 0

const codeHighlightStyle = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: 'var(--code-keyword)' },
  { tag: [tags.string, tags.regexp], color: 'var(--code-string)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--code-title)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--code-number)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--code-title)' }
]))

const editorTheme = EditorView.theme({
  '&': {
    color: 'var(--code-foreground)',
    backgroundColor: 'var(--code-background)',
    fontSize: 'var(--code-font-size)',
    height: 'auto'
  },
  '.cm-scroller': { fontFamily: 'var(--mono)', overflow: 'auto' },
  '.cm-content': { minHeight: `${props.rows * 1.75}em`, padding: '12px 10px' },
  '.cm-gutters': { backgroundColor: 'var(--code-toolbar-background)', color: 'var(--code-muted)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--code-hover)' },
  '.cm-cursor': { borderLeftColor: 'var(--code-keyword)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--code-hover) !important' },
  '&.cm-focused': { outline: '2px solid var(--code-keyword)', outlineOffset: '-2px' }
}, { dark: true })

onMounted(() => {
  const parent = editorHost.value
  if (!parent) throw new Error('代码编辑器容器未挂载。')

  editorView = new EditorView({
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        languageCompartment.of([]),
        editorTheme,
        codeHighlightStyle,
        EditorView.contentAttributes.of({ 'aria-label': props.label, 'aria-multiline': 'true' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
        })
      ]
    }),
    parent
  })

  document.addEventListener('fullscreenchange', syncFullscreenState)
  void configureLanguage(language.value)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreenState)
  editorView?.destroy()
  editorView = null
})

watch(() => props.modelValue, (value) => {
  if (!editorView) return
  const currentValue = editorView.state.doc.toString()
  if (currentValue !== value) {
    editorView.dispatch({ changes: { from: 0, to: currentValue.length, insert: value } })
  }
})

watch(language, (value) => {
  void configureLanguage(value)
})

async function configureLanguage(value: CodeLanguage): Promise<void> {
  const request = ++languageRequest
  try {
    let extension: Extension = []
    switch (value) {
      case 'cpp': extension = (await import('@codemirror/lang-cpp')).cpp(); break
      case 'java': extension = (await import('@codemirror/lang-java')).java(); break
      case 'python': extension = (await import('@codemirror/lang-python')).python(); break
      case 'javascript': extension = (await import('@codemirror/lang-javascript')).javascript(); break
      case 'typescript': extension = (await import('@codemirror/lang-javascript')).javascript({ typescript: true }); break
      case 'sql': extension = (await import('@codemirror/lang-sql')).sql(); break
      case 'html': extension = (await import('@codemirror/lang-html')).html(); break
      case 'css': extension = (await import('@codemirror/lang-css')).css(); break
      case 'json': extension = (await import('@codemirror/lang-json')).json(); break
      case 'text': break
    }

    if (request === languageRequest) {
      editorView?.dispatch({
        effects: languageCompartment.reconfigure(extension)
      })
    }
  } catch (error) {
    if (request === languageRequest) {
      statusMessage.value = error instanceof Error
        ? `语言模式加载失败：${error.message}`
        : '语言模式加载失败。'
    }
  }
}

async function copyCode(): Promise<void> {
  statusMessage.value = ''
  try {
    await navigator.clipboard.writeText(editorView?.state.doc.toString() ?? '')
    copyLabel.value = '已复制'
  } catch {
    statusMessage.value = '复制失败，请检查剪贴板权限。'
  }
}

function openFormatPanel(): void {
  if (formatPanelOpen.value) {
    formatPanelOpen.value = false
    return
  }
  const format = getCodeBlockFormat()
  selectedFontSize.value = format.fontSize
  selectedTheme.value = format.theme
  statusMessage.value = ''
  formatPanelOpen.value = true
}

function applyFormat(): void {
  try {
    applyCodeBlockFormat(selectedFontSize.value, selectedTheme.value)
    formatPanelOpen.value = false
    statusMessage.value = '格式已应用。'
  } catch (error) {
    statusMessage.value = error instanceof Error ? error.message : '格式设置失败。'
  }
}

async function toggleFullscreen(): Promise<void> {
  const root = editorRoot.value
  if (!root) return
  statusMessage.value = ''

  try {
    if (document.fullscreenElement === root) {
      await document.exitFullscreen()
    } else {
      await root.requestFullscreen()
    }
  } catch {
    statusMessage.value = '无法进入全屏，请检查浏览器权限。'
  }
}

function syncFullscreenState(): void {
  isFullscreen.value = document.fullscreenElement === editorRoot.value
}
</script>

<template>
  <div ref="editorRoot" class="code-block code-editor">
    <div class="code-block-toolbar">
      <label class="code-editor-language">
        <span>语言</span>
        <select v-model="language" :aria-label="`${label}语言`">
          <option v-for="option in languageOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <div class="code-block-tools">
        <span class="code-block-status" role="status" aria-live="polite">{{ statusMessage }}</span>
        <button class="code-block-button" type="button" aria-label="复制代码" title="复制代码" @click="copyCode">
          <span aria-hidden="true">⧉</span><span>{{ copyLabel }}</span>
        </button>
        <button
          class="code-block-button"
          type="button"
          :aria-expanded="formatPanelOpen"
          aria-label="调整代码格式"
          title="调整代码格式"
          @click="openFormatPanel"
        ><span aria-hidden="true">Aa</span><span>格式</span></button>
        <button
          class="code-block-button"
          type="button"
          :aria-label="isFullscreen ? '退出代码全屏' : '全屏显示代码'"
          :title="isFullscreen ? '退出代码全屏' : '全屏显示代码'"
          @click="toggleFullscreen"
        ><span aria-hidden="true">⛶</span><span>{{ isFullscreen ? '退出全屏' : '全屏' }}</span></button>
      </div>
    </div>
    <div v-if="formatPanelOpen" class="code-block-format-panel" role="group" aria-label="代码格式设置">
      <label>字号
        <select v-model="selectedFontSize" aria-label="代码字号">
          <option v-for="size in codeFontSizes" :key="size" :value="String(size)">{{ size }}px</option>
        </select>
      </label>
      <label>配色方案
        <select v-model="selectedTheme" aria-label="代码配色方案">
          <option v-for="theme in codeThemes" :key="theme.value" :value="theme.value">{{ theme.label }}</option>
        </select>
      </label>
      <div class="code-format-actions">
        <button class="code-format-cancel" type="button" @click="formatPanelOpen = false">取消</button>
        <button class="code-format-apply" type="button" @click="applyFormat">确认</button>
      </div>
    </div>
    <div ref="editorHost" class="code-editor-content" />
  </div>
</template>
