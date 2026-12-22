<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import MarkdownContent from '../../components/MarkdownContent.vue'
import { codeAsMarkdown, normalizeMarkdownSource } from '../../utils/markdown'
import type { PracticeQuestion } from '../common/practice-data.ts'
import ProgramFillWorkbench from '../practice/ProgramFillWorkbench.vue'
import QuestionMeta from '../practice/QuestionMeta.vue'
import type { useExamSession } from './useExamSession.ts'
import type { ExamEvaluationStatus } from './types.ts'

const CodeEditor = defineAsyncComponent(() => import('../../components/CodeEditor.vue'))

const props = defineProps<{
  model: ReturnType<typeof useExamSession>
  bankTitle: string
}>()
const emit = defineEmits<{
  notice: [message: string, isError?: boolean]
  retake: []
}>()

const {
  activeSession,
  currentQuestion,
  currentResponse,
  currentResponseLines,
  isSubmitted,
  answeredQuestionCount,
  evaluations,
  evaluationCounts,
  questionKey,
  questionAnswer,
  responseFor,
  blankCountFor,
  setResponse,
  isOptionSelected,
  toggleOption,
  setBlankResponse,
  setBlankResponseValue,
  setTextResponse,
  moveQuestion,
  goToQuestion,
  submitExam,
  remainingSeconds,
  hasExamResponse
} = props.model

const paletteDialog = ref<HTMLDialogElement | null>(null)
const submitDialog = ref<HTMLDialogElement | null>(null)
const selectedPaletteType = ref('')

const typeNames: Record<string, string> = {
  'single-choice': '单选题',
  'multiple-choice': '多选题',
  'true-false': '判断题',
  'fill-in-the-blank': '填空题',
  'programming-fill-in-the-blank': '程序填空',
  programming: '编程题',
  'sql-programming': 'SQL 编程',
  'code-completion': '代码补全',
  subjective: '主观题'
}

const answerStatusNames: Record<string, string> = {
  accepted: '判定：通过',
  wrong: '判定：未通过',
  'partially-correct': '判定：部分正确',
  submitted: '判定：已提交',
  'not-answered': '判定：未作答',
  pending: '判定：待判定',
  unknown: '非权威状态'
}

const evaluationLabels: Record<ExamEvaluationStatus, string> = {
  unanswered: '未作答',
  correct: '回答正确',
  wrong: '回答错误',
  partial: '部分正确',
  unjudged: '需对照参考答案',
  manual: '需自行核对'
}

const evaluationSymbols: Record<ExamEvaluationStatus, string> = {
  unanswered: '○',
  correct: '✓',
  wrong: '×',
  partial: '◐',
  unjudged: '?',
  manual: '文'
}

const totalQuestionCount = computed(() => activeSession.value?.activeQuestions.length ?? 0)
const unansweredCount = computed(() => Math.max(0, totalQuestionCount.value - answeredQuestionCount.value))
const timeRemaining = computed(() => remainingSeconds(activeSession.value))
const timeLabel = computed(() => {
  if (isSubmitted.value) return '已交卷'
  const seconds = timeRemaining.value
  if (seconds === null) return '不限时'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
})
const timeIsUrgent = computed(() =>
  !isSubmitted.value && timeRemaining.value !== null && timeRemaining.value <= 300)
const currentKey = computed(() => currentQuestion.value ? questionKey(currentQuestion.value) : null)
const currentEvaluation = computed<ExamEvaluationStatus | null>(() => {
  const key = currentKey.value
  return key ? evaluations.value.get(key) ?? null : null
})
type PaletteStatus = ExamEvaluationStatus | 'answered'
type ProgressEntry = {
  question: PracticeQuestion
  index: number
  key: string
  status: PaletteStatus
}
type ProgressGroup = {
  type: string
  entries: ProgressEntry[]
  answered: number
  unanswered: number
}

const progressEntries = computed<ProgressEntry[]>(() => (activeSession.value?.activeQuestions ?? []).map((question, index) => {
  const key = questionKey(question)
  let status: PaletteStatus
  if (isSubmitted.value) {
    status = evaluations.value.get(key) ?? 'unanswered'
  } else {
    status = hasExamResponse(responseFor(question)) ? 'answered' : 'unanswered'
  }
  return { question, index, key, status }
}))
const progressGroups = computed<ProgressGroup[]>(() => {
  const groups = new Map<string, ProgressGroup>()
  for (const entry of progressEntries.value) {
    const group = groups.get(entry.question.type) ?? {
      type: entry.question.type,
      entries: [],
      answered: 0,
      unanswered: 0
    }
    group.entries.push(entry)
    if (entry.status === 'unanswered') group.unanswered += 1
    else group.answered += 1
    groups.set(entry.question.type, group)
  }
  return [...groups.values()]
})
const visibleProgressGroups = computed(() => selectedPaletteType.value
  ? progressGroups.value.filter((group) => group.type === selectedPaletteType.value)
  : progressGroups.value)

watch(isSubmitted, (submitted) => {
  if (submitted && submitDialog.value?.open) submitDialog.value.close()
})

function typeLabel(type: string): string {
  return typeNames[type] ?? type
}

function answerStatusLabel(status: string, rawStatus?: string): string {
  if (status === 'unknown' && rawStatus) return `非权威状态：${rawStatus}`
  return answerStatusNames[status] ?? `判定：${status}`
}

function isProgramFillQuestion(question: PracticeQuestion): boolean {
  return question.type === 'programming-fill-in-the-blank'
}

function isCodeQuestion(question: PracticeQuestion): boolean {
  return question.type === 'programming'
    || question.type === 'sql-programming'
    || question.type === 'code-completion'
}

function hasInlineBlanks(question: PracticeQuestion): boolean {
  return /\uE000\d+\uE001/.test(question.text)
}

function codeResponseFor(question: PracticeQuestion): string {
  const response = responseFor(question)
  return typeof response === 'string' ? response : ''
}

function answerLines(question: PracticeQuestion): string[] {
  const answer = questionAnswer(question)
  if (!answer) return []
  if (Array.isArray(answer.answer)) return answer.answer.map((item) => String(item))
  if (typeof answer.answer === 'boolean') return [answer.answer ? '正确' : '错误']
  if (typeof answer.answer === 'object' && answer.answer !== null) {
    return [JSON.stringify(answer.answer, null, 2)]
  }
  return [String(answer.answer)]
}

function responseLinesForDisplay(question: PracticeQuestion): string[] {
  const response = responseFor(question)
  if (!hasExamResponse(response)) return ['未作答']
  if (question.type === 'true-false') {
    return [response === 'true' ? '正确' : response === 'false' ? '错误' : String(response)]
  }
  if (Array.isArray(response)) {
    return response.map((value, index) => `空 ${index + 1}：${value.trim() || '未填写'}`)
  }
  return String(response).split('\n')
}

function copyQuestion(question: PracticeQuestion): void {
  const prompt = normalizeMarkdownSource(question.text).replace(/\uE000\d+\uE001/g, '_____')
  const parts = [`第 ${question.number} 题（${typeLabel(question.type)}）`, prompt]
  if (question.options.length) {
    parts.push(question.options.map((option, index) =>
      `${String.fromCharCode(65 + index)}. ${option}`).join('\n'))
  }
  const text = parts.join('\n\n')
  void navigator.clipboard.writeText(text)
    .then(() => emit('notice', `第 ${question.number} 题题干和选项已复制。`))
    .catch(() => emit('notice', '复制失败，请检查浏览器剪贴板权限后重试。', true))
}

function correctOptionValues(question: PracticeQuestion): Set<string> | null {
  if (questionAnswer(question)?.status !== 'accepted') return null
  const answer = questionAnswer(question)?.answer
  if (question.type === 'multiple-choice') {
    return Array.isArray(answer) && answer.every((value): value is string => typeof value === 'string')
      ? new Set(answer)
      : null
  }
  return typeof answer === 'string' ? new Set([answer]) : null
}

function reviewOptionClass(question: PracticeQuestion, value: string): Record<string, boolean> {
  const expected = correctOptionValues(question)
  const selected = isOptionSelected(question, value)
  return {
    'option-selected': selected,
    'option-correct': expected?.has(value) === true,
    'option-wrong': selected && expected !== null && !expected.has(value),
    'option-missed': !selected && expected?.has(value) === true
  }
}

function openPalette(): void {
  if (selectedPaletteType.value
    && !progressGroups.value.some((group) => group.type === selectedPaletteType.value)) {
    selectedPaletteType.value = ''
  }
  if (paletteDialog.value && !paletteDialog.value.open) paletteDialog.value.showModal()
}

function closePalette(): void {
  paletteDialog.value?.close()
}

function goToQuestionFromPalette(index: number): void {
  closePalette()
  goToQuestion(index)
}

function paletteStatusLabel(status: PaletteStatus): string {
  return status === 'answered' ? '已作答' : evaluationLabels[status]
}

function groupProgressLabel(group: ProgressGroup): string {
  if (!isSubmitted.value) {
    return `已答 ${group.answered} / ${group.entries.length}`
  }
  const correct = group.entries.filter((entry) => entry.status === 'correct').length
  const wrong = group.entries.filter((entry) => entry.status === 'wrong').length
  const review = group.entries.filter((entry) =>
    entry.status === 'manual' || entry.status === 'unjudged').length
  const parts = [`正确 ${correct}`, `错误 ${wrong}`]
  if (review > 0) parts.push(`需核对 ${review}`)
  return parts.join(' · ')
}

function groupActionEntry(group: ProgressGroup): ProgressEntry | null {
  return group.entries.find((entry) => entry.status === 'unanswered') ?? group.entries[0] ?? null
}

function groupActionLabel(group: ProgressGroup): string {
  return group.unanswered > 0 ? '下一道未答' : '从本组第 1 题开始'
}

function goToGroupAction(group: ProgressGroup): void {
  const target = groupActionEntry(group)
  if (target) goToQuestionFromPalette(target.index)
}

function openSubmitDialog(): void {
  if (!isSubmitted.value && submitDialog.value && !submitDialog.value.open) {
    submitDialog.value.showModal()
  }
}

function closeSubmitDialog(): void {
  submitDialog.value?.close()
}

function confirmSubmit(): void {
  closeSubmitDialog()
  submitExam('manual')
}
</script>

<template>
  <section class="exam-workspace" :class="{ 'exam-workspace-submitted': isSubmitted }" aria-label="考试区域">
    <header class="exam-toolbar">
      <div class="exam-toolbar-title">
        <span>EXAM PAPER</span>
        <strong>{{ isSubmitted ? '考试结果' : '正在作答' }}</strong>
        <small>{{ props.bankTitle }}</small>
      </div>
      <div class="exam-toolbar-actions">
        <div class="exam-timer" :class="{ 'exam-timer-urgent': timeIsUrgent }">
          <small>{{ isSubmitted ? '考试状态' : activeSession?.durationMinutes === null ? '考试时长' : '剩余时间' }}</small>
          <strong>{{ timeLabel }}</strong>
        </div>
        <button class="exam-progress-button" type="button" @click="openPalette">
          <span>作答进度</span>
          <strong>{{ answeredQuestionCount }} / {{ totalQuestionCount }}</strong>
        </button>
        <button
          v-if="!isSubmitted"
          class="button button-accent exam-submit-button"
          type="button"
          @click="openSubmitDialog"
        >交卷 <span aria-hidden="true">↗</span></button>
      </div>
    </header>

    <section v-if="isSubmitted" class="exam-result-summary" aria-label="考试结果概览">
      <div class="exam-result-headline">
        <span>EXAM COMPLETE</span>
        <h2>本次考试已交卷</h2>
        <p>作答已锁定。自动核对只采用导入答案中可可靠比较的内容，程序题、主观题及缺少依据的题目仍以参考答案为准。</p>
      </div>
      <div class="exam-result-tallies">
        <span class="exam-tally exam-tally-correct"><strong>{{ evaluationCounts.get('correct') ?? 0 }}</strong> 正确</span>
        <span class="exam-tally exam-tally-wrong"><strong>{{ evaluationCounts.get('wrong') ?? 0 }}</strong> 错误</span>
        <span class="exam-tally exam-tally-partial"><strong>{{ evaluationCounts.get('partial') ?? 0 }}</strong> 部分正确</span>
        <span class="exam-tally exam-tally-unanswered"><strong>{{ evaluationCounts.get('unanswered') ?? 0 }}</strong> 未作答</span>
        <span class="exam-tally exam-tally-manual">
          <strong>{{ (evaluationCounts.get('manual') ?? 0) + (evaluationCounts.get('unjudged') ?? 0) }}</strong> 需核对
        </span>
      </div>
      <button class="button button-outline exam-retake-button" type="button" @click="emit('retake')">
        用新时长重新考试 <span aria-hidden="true">↗</span>
      </button>
    </section>
    <p v-else class="exam-autosave-note" role="status">
      <i aria-hidden="true" />
      作答会自动保存在当前浏览器；刷新或返回题库不会结束考试，倒计时也不会暂停。
    </p>

    <article v-if="currentQuestion" :key="currentKey ?? ''" class="question-card exam-question-card">
      <QuestionMeta
        :question="currentQuestion"
        :position="(activeSession?.position ?? 0) + 1"
        :total="totalQuestionCount"
        :type-name="typeLabel(currentQuestion.type)"
        @copy="copyQuestion"
      />

      <template v-if="!isSubmitted">
        <ProgramFillWorkbench
          v-if="isProgramFillQuestion(currentQuestion)"
          :question="currentQuestion"
          :responses="currentResponseLines"
          :submitted="false"
          :sticky-actions="false"
          :show-submit="false"
          @blank-input="(index, value) => currentQuestion && setBlankResponseValue(currentQuestion, index, value)"
        />
        <div v-else class="question-text">
          <MarkdownContent
            :content="currentQuestion.text"
            :interactive-blanks="currentQuestion.type === 'fill-in-the-blank'"
            :blank-values="currentResponseLines"
            @blank-input="(index, value) => currentQuestion && setBlankResponseValue(currentQuestion, index, value)"
          />
        </div>

        <section class="answer-workbench exam-answer-workbench" aria-label="本题作答区">
          <div v-if="currentQuestion.options.length" class="option-list">
            <label
              v-for="(option, optionIndex) in currentQuestion.options"
              :key="`${optionIndex}-${option}`"
              class="option-choice"
              :class="{ 'option-selected': isOptionSelected(currentQuestion, String.fromCharCode(65 + optionIndex)) }"
            >
              <input
                v-if="currentQuestion.type === 'multiple-choice'"
                type="checkbox"
                :checked="isOptionSelected(currentQuestion, String.fromCharCode(65 + optionIndex))"
                @change="toggleOption(currentQuestion, String.fromCharCode(65 + optionIndex), $event)"
              >
              <input
                v-else
                type="radio"
                name="exam-choice"
                :checked="currentResponse === String.fromCharCode(65 + optionIndex)"
                @change="setResponse(currentQuestion, String.fromCharCode(65 + optionIndex))"
              >
              <span class="option-letter">{{ String.fromCharCode(65 + optionIndex) }}</span>
              <MarkdownContent :content="option" />
            </label>
          </div>

          <div
            v-else-if="currentQuestion.type === 'true-false'"
            class="boolean-options"
          >
            <label
              v-for="option in [{ value: 'true', label: '正确' }, { value: 'false', label: '错误' }]"
              :key="option.value"
              class="boolean-choice"
              :class="{ 'option-selected': currentResponse === option.value }"
            >
              <input
                type="radio"
                name="exam-boolean"
                :value="option.value"
                :checked="currentResponse === option.value"
                @change="setResponse(currentQuestion, option.value)"
              >
              {{ option.label }}
            </label>
          </div>

          <div
            v-else-if="currentQuestion.type === 'fill-in-the-blank' && !hasInlineBlanks(currentQuestion)"
            class="blank-fields"
          >
            <label v-for="index in blankCountFor(currentQuestion)" :key="index" class="response-field">
              <span>填空 {{ index }}</span>
              <input
                type="text"
                :value="currentResponseLines[index - 1] ?? ''"
                :aria-label="`填空 ${index}`"
                autocomplete="off"
                @input="setBlankResponse(currentQuestion, index - 1, $event)"
              >
            </label>
          </div>
          <template v-else-if="currentQuestion.type === 'fill-in-the-blank' || isProgramFillQuestion(currentQuestion)" />
          <div v-else-if="isCodeQuestion(currentQuestion)" class="response-field long-response">
            <span>编写代码</span>
            <CodeEditor
              :key="questionKey(currentQuestion)"
              :model-value="codeResponseFor(currentQuestion)"
              :label="currentQuestion.type === 'sql-programming' ? 'SQL 代码答案' : '代码答案'"
              :rows="7"
              :initial-language="currentQuestion.language ?? (currentQuestion.type === 'sql-programming' ? 'sql' : 'cpp')"
              @update:model-value="value => currentQuestion && setResponse(currentQuestion, value)"
            />
          </div>
          <label v-else class="response-field long-response">
            <span>写下你的答案</span>
            <textarea
              :value="typeof currentResponse === 'string' ? currentResponse : ''"
              aria-label="文字答案"
              spellcheck="true"
              rows="7"
              @input="setTextResponse(currentQuestion, $event)"
            />
          </label>

          <div v-if="currentQuestion.imageUrls.length" class="question-images">
            <img
              v-for="(url, index) in currentQuestion.imageUrls"
              :key="url"
              :src="url"
              :alt="`题目图片 ${index + 1}`"
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            >
          </div>
        </section>
      </template>

      <template v-else>
        <section
          v-if="currentEvaluation"
          class="exam-evaluation"
          :class="`exam-evaluation-${currentEvaluation}`"
          role="status"
        >
          <span aria-hidden="true">{{ evaluationSymbols[currentEvaluation] }}</span>
          <strong>{{ evaluationLabels[currentEvaluation] }}</strong>
        </section>

        <div class="question-text exam-review-question">
          <MarkdownContent :content="currentQuestion.text" :interactive-blanks="false" />
        </div>

        <div v-if="currentQuestion.options.length" class="option-list exam-review-options" aria-label="题目选项">
          <div
            v-for="(option, optionIndex) in currentQuestion.options"
            :key="`${optionIndex}-${option}`"
            class="option-choice"
            :class="reviewOptionClass(currentQuestion, String.fromCharCode(65 + optionIndex))"
          >
            <span class="option-letter">{{ String.fromCharCode(65 + optionIndex) }}</span>
            <MarkdownContent :content="option" />
          </div>
        </div>

        <div v-if="currentQuestion.imageUrls.length" class="question-images">
          <img
            v-for="(url, index) in currentQuestion.imageUrls"
            :key="url"
            :src="url"
            :alt="`题目图片 ${index + 1}`"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
          >
        </div>

        <div class="exam-review-grid">
          <section class="exam-response-card" aria-label="你的作答">
            <span>YOUR ANSWER</span>
            <h3>你的作答</h3>
            <MarkdownContent
              v-if="isCodeQuestion(currentQuestion) && hasExamResponse(responseFor(currentQuestion))"
              :content="codeAsMarkdown(codeResponseFor(currentQuestion))"
            />
            <div v-else class="exam-response-lines">
              <p v-for="(line, index) in responseLinesForDisplay(currentQuestion)" :key="index">{{ line }}</p>
            </div>
          </section>
          <section class="exam-reference-card" aria-label="参考答案">
            <span>REFERENCE ANSWER</span>
            <h3>
              参考答案
              <small v-if="questionAnswer(currentQuestion)?.status">
                {{ answerStatusLabel(questionAnswer(currentQuestion)?.status ?? '', questionAnswer(currentQuestion)?.rawStatus) }}
              </small>
            </h3>
            <template v-if="questionAnswer(currentQuestion)">
              <MarkdownContent
                v-if="isCodeQuestion(currentQuestion)"
                :content="codeAsMarkdown(answerLines(currentQuestion).join('\n'))"
              />
              <template v-else>
                <MarkdownContent
                  v-for="(line, index) in answerLines(currentQuestion)"
                  :key="index"
                  :content="line"
                />
              </template>
            </template>
            <p v-else class="exam-no-answer">尚未导入这道题的参考答案。</p>
          </section>
        </div>
      </template>
    </article>

    <div v-else class="question-card exam-empty-card">当前题库没有可作答的题目。</div>

    <nav class="question-navigation" aria-label="题目导航">
      <button
        class="nav-button"
        type="button"
        :disabled="!activeSession || activeSession.position === 0"
        @click="moveQuestion(-1)"
      ><span aria-hidden="true">←</span> 上一题</button>
      <span class="exam-navigation-position">
        {{ String((activeSession?.position ?? 0) + 1).padStart(2, '0') }} /
        {{ String(totalQuestionCount).padStart(2, '0') }}
      </span>
      <button
        class="nav-button nav-next"
        type="button"
        :disabled="!activeSession || activeSession.position >= totalQuestionCount - 1"
        @click="moveQuestion(1)"
      >下一题 <span aria-hidden="true">→</span></button>
    </nav>
  </section>

  <dialog ref="paletteDialog" class="progress-dialog exam-palette-dialog" aria-labelledby="exam-palette-title" @click.self="closePalette">
    <div class="progress-dialog-content">
      <header class="progress-dialog-heading">
        <div>
          <p class="section-kicker">{{ isSubmitted ? 'REVIEW MAP' : 'ANSWER MAP' }}</p>
          <h2 id="exam-palette-title">{{ isSubmitted ? '核对题目导航' : '考试作答导航' }}</h2>
        </div>
        <button class="progress-dialog-close" type="button" aria-label="关闭题目导航" @click="closePalette">×</button>
      </header>
      <p class="exam-palette-note">
        {{ isSubmitted ? '按状态查看本次考试的作答。' : `已完成 ${answeredQuestionCount} 题，还有 ${unansweredCount} 题未作答。` }}
      </p>
      <div class="exam-palette-type-tabs" role="tablist" aria-label="按题型筛选题号">
        <button
          class="exam-type-tab"
          :class="{ 'exam-type-tab-active': selectedPaletteType === '' }"
          type="button"
          role="tab"
          :aria-selected="selectedPaletteType === ''"
          @click="selectedPaletteType = ''"
        >全部 <span>{{ progressEntries.length }}</span></button>
        <button
          v-for="group in progressGroups"
          :key="group.type"
          class="exam-type-tab"
          :class="{ 'exam-type-tab-active': selectedPaletteType === group.type }"
          type="button"
          role="tab"
          :aria-selected="selectedPaletteType === group.type"
          @click="selectedPaletteType = group.type"
        >{{ typeLabel(group.type) }} <span>{{ group.entries.length }}</span></button>
      </div>

      <div class="exam-palette-groups">
        <section v-for="group in visibleProgressGroups" :key="group.type" class="exam-progress-group">
          <header class="exam-progress-group-heading">
            <div>
              <span>{{ typeLabel(group.type) }}</span>
              <strong>{{ groupProgressLabel(group) }}</strong>
            </div>
            <button
              v-if="!isSubmitted"
              class="exam-group-jump"
              type="button"
              @click="goToGroupAction(group)"
            >{{ groupActionLabel(group) }} <span aria-hidden="true">↗</span></button>
          </header>
          <nav class="question-number-grid exam-palette-grid" :aria-label="`${typeLabel(group.type)}题号导航`">
            <button
              v-for="entry in group.entries"
              :key="entry.key"
              class="question-number-button"
              :class="[
                `progress-${entry.status}`,
                { 'exam-palette-current': entry.index === activeSession?.position }
              ]"
              type="button"
              :aria-label="`第 ${entry.index + 1} 题，${typeLabel(group.type)}，${paletteStatusLabel(entry.status)}`"
              :aria-current="entry.index === activeSession?.position ? 'true' : undefined"
              @click="goToQuestionFromPalette(entry.index)"
            >{{ entry.index + 1 }}</button>
          </nav>
        </section>
      </div>
    </div>
  </dialog>

  <dialog
    ref="submitDialog"
    class="progress-dialog exam-submit-dialog"
    aria-labelledby="exam-submit-title"
    @cancel.prevent="closeSubmitDialog"
    @click.self="closeSubmitDialog"
  >
    <div class="progress-dialog-content">
      <header class="progress-dialog-heading">
        <div>
          <p class="section-kicker">SUBMIT EXAM</p>
          <h2 id="exam-submit-title">确认交卷？</h2>
        </div>
        <button class="progress-dialog-close" type="button" aria-label="关闭交卷确认" @click="closeSubmitDialog">×</button>
      </header>
      <p v-if="unansweredCount > 0" class="exam-submit-warning">
        还有 <strong>{{ unansweredCount }}</strong> 题未作答。交卷后会锁定全部作答并显示核对结果。
      </p>
      <p v-else class="exam-submit-ready">
        全部题目都已作答。交卷后会锁定答案并显示核对结果。
      </p>
      <div class="exam-submit-actions">
        <button class="button button-outline" type="button" @click="closeSubmitDialog">继续检查</button>
        <button class="button button-accent" type="button" @click="confirmSubmit">
          确认交卷 <span aria-hidden="true">↗</span>
        </button>
      </div>
    </div>
  </dialog>
</template>
