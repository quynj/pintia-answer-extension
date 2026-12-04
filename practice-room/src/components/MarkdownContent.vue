<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { applyCodeBlockFormat, getCodeBlockFormat, renderMarkdown } from '../utils/markdown'

const props = withDefaults(defineProps<{
  content: string
  interactiveBlanks?: boolean
  blankValues?: string[]
}>(), {
  interactiveBlanks: false,
  blankValues: () => []
})
const emit = defineEmits<{
  'blank-input': [index: number, value: string]
}>()
const contentRoot = ref<HTMLDivElement | null>(null)
const renderedContent = ref('')
let renderRequest = 0

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreenControls)
  document.addEventListener('click', handleOutsideCodeFormatClick)
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreenControls)
  document.removeEventListener('click', handleOutsideCodeFormatClick)
})

watch(
  () => [props.content, props.interactiveBlanks] as const,
  async ([content, interactiveBlanks]) => {
    const request = ++renderRequest
    const rendered = await renderMarkdown(content, {
      interactiveBlanks,
      blankValues: props.blankValues
    })
    if (request !== renderRequest) return
    renderedContent.value = rendered
    await nextTick()
    if (request === renderRequest) syncBlankValues(props.blankValues)
  },
  { immediate: true }
)

watch(() => props.blankValues, syncBlankValues, { deep: true, flush: 'post' })

function syncBlankValues(values: string[]): void {
  contentRoot.value?.querySelectorAll<HTMLInputElement>('[data-blank-index]').forEach((input) => {
    const index = Number(input.dataset.blankIndex)
    const value = Number.isInteger(index) && index >= 0 ? values[index] ?? '' : ''
    if (input.value !== value) input.value = value
    resizeBlankInput(input)
  })
}

function resizeBlankInput(input: HTMLInputElement): void {
  input.size = Math.max(4, [...input.value].length + 1)
}

function handleInput(event: Event): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-blank-index')) return
  const index = Number(target.dataset.blankIndex)
  resizeBlankInput(target)
  if (Number.isInteger(index) && index >= 0) emit('blank-input', index, target.value)
}

async function handleCodeAction(event: MouseEvent): Promise<void> {
  const target = event.target
  if (!(target instanceof Element)) return

  const button = target.closest<HTMLButtonElement>('[data-code-action]')
  const block = button?.closest<HTMLElement>('.code-block')
  if (!button || !block || !contentRoot.value?.contains(button)) return

  const status = block.querySelector<HTMLElement>('.code-block-status')
  if (status) status.textContent = ''

  if (button.dataset.codeAction === 'copy') {
    const code = block.querySelector('code')
    if (!code) return
    try {
      await navigator.clipboard.writeText(code.textContent ?? '')
      setButtonLabel(button, '已复制', '代码已复制')
    } catch {
      if (status) status.textContent = '复制失败，请检查剪贴板权限。'
    }
    return
  }

  if (button.dataset.codeAction === 'format') {
    toggleCodeFormatPanel(block, button)
    return
  }

  if (button.dataset.codeAction === 'cancel-format') {
    closeCodeFormatPanel(block)
    return
  }

  if (button.dataset.codeAction === 'apply-format') {
    const panel = block.querySelector<HTMLElement>('.code-block-format-panel')
    const fontSize = panel?.querySelector<HTMLSelectElement>('[data-code-format="font-size"]')
    const theme = panel?.querySelector<HTMLSelectElement>('[data-code-format="theme"]')
    if (!fontSize || !theme) return

    try {
      applyCodeBlockFormat(fontSize.value, theme.value)
      if (status) status.textContent = '格式已应用。'
      closeCodeFormatPanel(block)
    } catch (error) {
      if (status) status.textContent = error instanceof Error ? error.message : '格式设置失败。'
    }
    return
  }

  if (button.dataset.codeAction !== 'fullscreen') return

  try {
    if (document.fullscreenElement === block) {
      await document.exitFullscreen()
    } else {
      await block.requestFullscreen()
    }
  } catch {
    if (status) status.textContent = '无法进入全屏，请检查浏览器权限。'
  }
}

function toggleCodeFormatPanel(block: HTMLElement, button: HTMLButtonElement): void {
  const panel = block.querySelector<HTMLElement>('.code-block-format-panel')
  if (!panel) return

  const shouldOpen = panel.hidden
  closeAllCodeFormatPanels()
  if (!shouldOpen) return

  const format = getCodeBlockFormat()
  const fontSize = panel.querySelector<HTMLSelectElement>('[data-code-format="font-size"]')
  const theme = panel.querySelector<HTMLSelectElement>('[data-code-format="theme"]')
  if (fontSize) fontSize.value = format.fontSize
  if (theme) theme.value = format.theme
  panel.hidden = false
  button.setAttribute('aria-expanded', 'true')
}

function closeCodeFormatPanel(block: HTMLElement): void {
  const panel = block.querySelector<HTMLElement>('.code-block-format-panel')
  if (panel) panel.hidden = true
  block.querySelector('[data-code-action="format"]')?.setAttribute('aria-expanded', 'false')
}

function closeAllCodeFormatPanels(): void {
  contentRoot.value?.querySelectorAll<HTMLElement>('.code-block-format-panel').forEach((panel) => {
    const block = panel.closest<HTMLElement>('.code-block')
    if (block) closeCodeFormatPanel(block)
  })
}

function handleOutsideCodeFormatClick(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('.code-block-format-panel, [data-code-action="format"]')) return
  closeAllCodeFormatPanels()
}

function syncFullscreenControls(): void {
  contentRoot.value?.querySelectorAll<HTMLButtonElement>('[data-code-action="fullscreen"]').forEach((button) => {
    const active = button.closest('.code-block') === document.fullscreenElement
    setButtonLabel(button, active ? '退出全屏' : '全屏', active ? '退出代码全屏' : '全屏显示代码')
  })
}

function setButtonLabel(button: HTMLButtonElement, label: string, accessibleLabel: string): void {
  const labelElement = button.querySelector<HTMLElement>('[data-code-label]')
  if (labelElement) labelElement.textContent = label
  button.setAttribute('aria-label', accessibleLabel)
  button.title = accessibleLabel
}
</script>

<template>
  <div ref="contentRoot" class="markdown-content" v-html="renderedContent" @input="handleInput" @click="handleCodeAction" />
</template>
