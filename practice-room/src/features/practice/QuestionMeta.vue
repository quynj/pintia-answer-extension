<script setup lang="ts">
import { computed } from 'vue'
import type { PracticeQuestion } from '../common/practice-data'

const props = defineProps<{
  question: PracticeQuestion
  position: number
  total: number
  typeName: string
}>()

defineEmits<{
  copy: [question: PracticeQuestion]
}>()

const turnLabel = computed(() =>
  `${String(props.position).padStart(2, '0')} / ${String(props.total).padStart(2, '0')}`)
const scoreLabel = computed(() =>
  props.question.score === null ? '分值未提供' : `${props.question.score} 分`)
</script>

<template>
  <div class="question-meta">
    <div class="question-meta-primary">
      <span class="question-turn">本轮 <strong>{{ turnLabel }}</strong></span>
      <span class="meta-divider" aria-hidden="true" />
      <span>原题 {{ question.sourceNumber }}</span>
      <span class="meta-divider" aria-hidden="true" />
      <span class="question-kind">{{ typeName }} <i aria-hidden="true">·</i> {{ scoreLabel }}</span>
      <a
        v-if="question.sourceUrl"
        class="source-link"
        :href="question.sourceUrl"
        target="_blank"
        rel="noopener noreferrer"
      >原题集 <span aria-hidden="true">↗</span></a>
    </div>
    <button
      class="copy-question-button"
      type="button"
      aria-label="复制题干和选项"
      @click="$emit('copy', question)"
    ><span aria-hidden="true">⧉</span>复制</button>
  </div>
</template>
