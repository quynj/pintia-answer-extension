<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import MarkdownContent from '../../components/MarkdownContent.vue'
import type { PracticeQuestion } from '../common/practice-data'
import { splitProgramFillSections } from './program-fill'

const props = withDefaults(defineProps<{
  question: PracticeQuestion
  responses: string[]
  submitted: boolean
  defaultCodeExpanded?: boolean
  stickyActions?: boolean
  showSubmit?: boolean
}>(), {
  defaultCodeExpanded: true,
  stickyActions: true,
  showSubmit: true
})
const emit = defineEmits<{
  'blank-input': [index: number, value: string]
  submit: []
}>()

const workbench = ref<HTMLElement | null>(null)
const codePanel = ref<HTMLDetailsElement | null>(null)
const codeExpanded = ref(props.defaultCodeExpanded)
const activeBlank = ref<number | null>(null)
const editedAfterSubmit = ref(false)

const sections = computed(() => splitProgramFillSections(props.question.text))
const totalBlankCount = computed(() => Math.max(1, props.question.blankCount))
const blankIndexes = computed(() => Array.from({ length: totalBlankCount.value }, (_, index) => index))
const filledIndexes = computed(() => blankIndexes.value.filter((index) =>
  (props.responses[index] ?? '').trim().length > 0))
const missingIndexes = computed(() => blankIndexes.value.filter((index) => !filledIndexes.value.includes(index)))
const allFilled = computed(() => missingIndexes.value.length === 0)
const statusText = computed(() => allFilled.value
  ? '所有空位均已填写，可以提交查看参考答案。'
  : `还有 ${missingIndexes.value.length} 个空未填写：${missingIndexes.value.map((index) => index + 1).join('、')}。`)
const statusId = computed(() => `program-fill-status-${props.question.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`)
const submitLabel = computed(() => props.submitted || (editedAfterSubmit.value && allFilled.value)
  ? '更新本题作答'
  : '检查并提交')

watch(() => props.submitted, (submitted, wasSubmitted) => {
  if (!submitted && wasSubmitted) editedAfterSubmit.value = true
})

function handleInput(index: number, value: string): void {
  emit('blank-input', index, value)
}

function handleFocusIn(event: FocusEvent): void {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-blank-index')) return
  const index = Number(target.dataset.blankIndex)
  activeBlank.value = Number.isInteger(index) ? index : null
}

function handleCodeToggle(): void {
  codeExpanded.value = codePanel.value?.open ?? false
}

function focusBlank(index: number): void {
  if (index < 0 || index >= totalBlankCount.value) return
  codeExpanded.value = true
  activeBlank.value = index
  void nextTick(() => {
    const input = workbench.value?.querySelector<HTMLInputElement>(
      `[data-blank-index="${index}"]`
    )
    if (!input) return
    input.focus({ preventScroll: true })
    input.scrollIntoView({ block: 'center' })
  })
}

function handleSubmit(): void {
  if (!allFilled.value) {
    focusBlank(missingIndexes.value[0] ?? 0)
    return
  }
  emit('submit')
}
</script>

<template>
  <div class="program-fill">
    <div v-if="sections.before" class="question-text program-fill-guidance">
      <MarkdownContent :content="sections.before" />
    </div>

    <section ref="workbench" class="program-fill-workbench" aria-label="程序填空作答区">
      <header class="program-fill-heading">
        <div>
          <span class="program-fill-kicker">PROGRAM FILL</span>
          <strong>按代码顺序填空</strong>
        </div>
        <span class="program-fill-count">
          已填写 <strong>{{ filledIndexes.length }}</strong> / {{ totalBlankCount }}
        </span>
      </header>

      <nav class="blank-navigation" aria-label="跳转到指定填空">
        <button
          v-for="index in blankIndexes"
          :key="index"
          class="blank-navigation-button"
          :class="{
            'blank-navigation-filled': filledIndexes.includes(index),
            'blank-navigation-current': activeBlank === index
          }"
          type="button"
          :aria-label="`填空 ${index + 1}：${filledIndexes.includes(index) ? '已填写' : '未填写'}`"
          :aria-current="activeBlank === index ? 'true' : undefined"
          @click="focusBlank(index)"
        >{{ index + 1 }}</button>
      </nav>

      <p
        :id="statusId"
        class="blank-status"
        :class="{ 'blank-status-complete': allFilled }"
        role="status"
        aria-live="polite"
      >{{ statusText }}</p>

      <details
        ref="codePanel"
        class="program-fill-code"
        :class="{ 'program-fill-code-plain': !sections.hasCodeBlock }"
        :open="codeExpanded"
        @toggle="handleCodeToggle"
      >
        <summary>
          <span>
            <small>{{ sections.hasCodeBlock ? 'CODE TO FILL' : 'ANSWER AREA' }}</small>
            <strong>{{ sections.hasCodeBlock ? '代码作答区' : '题目作答区' }}</strong>
          </span>
          <span class="program-fill-code-toggle">
            <small>{{ filledIndexes.length }} / {{ totalBlankCount }} 空</small>
            <i aria-hidden="true">⌄</i>
          </span>
        </summary>
        <div class="program-fill-code-content" @focusin="handleFocusIn">
          <MarkdownContent
            :content="sections.code"
            interactive-blanks
            :blank-values="responses"
            @blank-input="handleInput"
          />
        </div>
      </details>

      <div v-if="sections.after" class="program-fill-outro">
        <MarkdownContent :content="sections.after" />
      </div>

      <footer
        v-if="showSubmit"
        class="program-fill-actions"
        :class="{ 'program-fill-actions-sticky': stickyActions }"
      >
        <span>
          <strong>{{ allFilled ? '空位已填写完整' : `还剩 ${missingIndexes.length} 空` }}</strong>
          <small>{{ allFilled ? '提交后显示参考答案，结果需自行核对。' : '点击题号可定位到对应空位。' }}</small>
        </span>
        <button
          class="button button-dark submit-answer"
          type="button"
          :aria-describedby="statusId"
          @click="handleSubmit"
        >{{ submitLabel }} <span aria-hidden="true">↗</span></button>
      </footer>
    </section>
  </div>
</template>
