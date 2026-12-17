<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{
  bankTitle: string
  questionCount: number
}>()
const emit = defineEmits<{
  start: [durationMinutes: number | null]
  cancel: []
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const selectedDuration = ref<'untimed' | number>('untimed')
const durationOptions = [
  { value: 'untimed' as const, label: '不限时', detail: '按自己的节奏完成，可随时交卷' },
  { value: 30, label: '30 分钟', detail: '适合小测验' },
  { value: 60, label: '60 分钟', detail: '标准考试时长' },
  { value: 90, label: '90 分钟', detail: '适合题量较大的试卷' },
  { value: 120, label: '120 分钟', detail: '完整模拟' }
]

onMounted(() => {
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
})

function cancel(): void {
  emit('cancel')
}

function start(): void {
  emit('start', selectedDuration.value === 'untimed' ? null : selectedDuration.value)
}
</script>

<template>
  <dialog
    ref="dialog"
    class="exam-setup-dialog"
    aria-labelledby="exam-setup-title"
    @cancel.prevent="cancel"
    @click.self="cancel"
  >
    <form class="exam-setup-sheet" @submit.prevent="start">
      <header class="exam-setup-heading">
        <div>
          <span>NEW EXAM</span>
          <h2 id="exam-setup-title">准备开始考试</h2>
        </div>
        <button class="progress-dialog-close" type="button" aria-label="关闭考试设置" @click="cancel">×</button>
      </header>

      <div class="exam-setup-bank">
        <strong>{{ props.bankTitle }}</strong>
        <span>{{ props.questionCount }} 道题 · 按题库原顺序作答</span>
      </div>

      <fieldset class="exam-duration-options">
        <legend>选择考试时长</legend>
        <label
          v-for="option in durationOptions"
          :key="option.value"
          class="exam-duration-option"
          :class="{ 'exam-duration-selected': selectedDuration === option.value }"
        >
          <input v-model="selectedDuration" type="radio" name="exam-duration" :value="option.value">
          <span>
            <strong>{{ option.label }}</strong>
            <small>{{ option.detail }}</small>
          </span>
        </label>
      </fieldset>

      <div class="exam-setup-rules">
        <p><strong>交卷前不显示答案。</strong>所有作答先保存在当前浏览器，统一交卷后再显示核对结果。</p>
        <p><strong>计时不会暂停。</strong>刷新、关闭页面或返回题库后，已选时长仍按实际经过时间计算。</p>
      </div>

      <footer class="exam-setup-actions">
        <button class="button button-outline" type="button" @click="cancel">取消</button>
        <button class="button button-accent" type="submit">
          创建考试 <span aria-hidden="true">↗</span>
        </button>
      </footer>
    </form>
  </dialog>
</template>
