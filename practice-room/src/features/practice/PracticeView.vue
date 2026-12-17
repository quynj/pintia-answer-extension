<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import MarkdownContent from '../../components/MarkdownContent.vue'
import { codeAsMarkdown, normalizeMarkdownSource } from '../../utils/markdown'
import type { PracticeQuestion } from '../common/practice-data'
import ProgramFillWorkbench from './ProgramFillWorkbench.vue'
import QuestionMeta from './QuestionMeta.vue'
import { usePracticeSession } from './usePracticeSession'

const CodeEditor = defineAsyncComponent(() => import('../../components/CodeEditor.vue'))

const props = defineProps<{
  model: ReturnType<typeof usePracticeSession>
}>()
const emit = defineEmits<{
  notice: [message: string, isError?: boolean]
}>()

const {
  bank,
  activeQuestions,
  submittedQuestions,
  position,
  previewMode,
  selectedTypes,
  requestedCount,
  questionTypes,
  questionTypeCounts,
  currentQuestion,
  currentAnswer,
  currentPracticeResponse,
  currentPracticeAnswers,
  currentBlankCount,
  currentAnswerSubmitted,
  currentAnswerRequiresSubmit,
  canSubmitAnswer,
  isStudyMode,
  answeredQuestionCount,
  questionProgressStatuses,
  questionProgressStatusNames,
  questionProgressStatusSymbols,
  questionProgressStatusCounts,
  hasQuestions,
  isShuffled,
  wrongQuestionCount,
  typeLabel,
  answerStatusLabel,
  responseFor,
  responseLines,
  blankCountFor,
  answerRequiresSubmit,
  canSubmitQuestion,
  isCodeQuestion,
  questionProgressStatus,
  isWrongQuestion,
  optionFeedback,
  questionAnswer,
  questionKey,
  toggleQuestionType,
  generateSet,
  toggleShuffle,
  moveQuestion,
  reviewQuestion,
  showAllQuestions,
  setPracticeResponse,
  isOptionSelected,
  toggleOption,
  setBlankResponse,
  setBlankResponseValue,
  setTextResponse,
  submitPracticeAnswer,
  isAnswerVisible,
  toggleAnswerVisibility,
  toggleStudyMode,
  redoActiveSet,
  answerLines
} = props.model

const progressDialog = ref<HTMLDialogElement | null>(null)
const progressFilter = ref<'all' | 'wrong'>('all')
const narrowLayout = typeof window === 'undefined'
  ? null
  : window.matchMedia('(max-width: 680px)')
const settingsExpanded = ref(!narrowLayout?.matches)

function syncSettingsForViewport(event: MediaQueryListEvent): void {
  settingsExpanded.value = !event.matches
}

onMounted(() => {
  narrowLayout?.addEventListener('change', syncSettingsForViewport)
})

onUnmounted(() => {
  narrowLayout?.removeEventListener('change', syncSettingsForViewport)
})

type AnswerFeedback = {
  status: 'correct' | 'wrong' | 'partial' | 'unjudged' | 'manual'
  label: string
  symbol: string
  detail?: string
}

const progressEntries = computed(() => activeQuestions.value
  .map((question, index) => ({
    question,
    index,
    status: questionProgressStatus(question)
  }))
  .filter((entry) => progressFilter.value === 'all' || isWrongQuestion(entry.question)))
const wrongProgressCount = computed(() => activeQuestions.value.filter(isWrongQuestion).length)

function openProgressDialog(filter: 'all' | 'wrong' = 'all'): void {
  progressFilter.value = filter
  if (progressDialog.value && !progressDialog.value.open) progressDialog.value.showModal()
}

function closeProgressDialog(): void {
  progressDialog.value?.close()
}

function reviewFromProgress(index: number): void {
  closeProgressDialog()
  reviewQuestion(index)
}

function feedbackFor(question: PracticeQuestion): AnswerFeedback | null {
  const status = questionProgressStatus(question)
  if (status === 'unanswered' || status === 'in-progress') return null
  const answer = questionAnswer(question)
  if (status === 'correct') {
    return {
      status,
      label: '回答正确',
      symbol: '✓'
    }
  }
  if (status === 'wrong') {
    const answerCanHighlightCorrectOption = answer?.problemStatus === 'PROBLEM_ACCEPTED'
    return {
      status,
      label: '回答错误',
      symbol: '×',
      ...(answerCanHighlightCorrectOption ? {} : { detail: '当前记录不能标出标准答案' })
    }
  }
  if (status === 'partial') {
    return {
      status,
      label: '部分正确',
      symbol: '◐'
    }
  }
  if (status === 'unjudged') {
    return {
      status,
      label: '待核对',
      symbol: '?',
      detail: '暂无自动判分依据'
    }
  }
  return {
    status: 'manual',
    label: '已提交',
    symbol: '文'
  }
}

function optionChoiceClass(question: PracticeQuestion, value: string): Record<string, boolean> {
  const feedback = optionFeedback(question, value)
  return {
    'option-selected': isOptionSelected(question, value),
    'option-correct': feedback === 'correct',
    'option-wrong': feedback === 'wrong',
    'option-missed': feedback === 'missed'
  }
}

function questionClipboardText(question: PracticeQuestion): string {
  const prompt = normalizeMarkdownSource(question.text).replace(/\uE000\d+\uE001/g, '_____')
  const parts = [`第 ${question.number} 题（${typeLabel(question.type)}）`, prompt]
  if (question.options.length) {
    parts.push(question.options
      .map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`)
      .join('\n'))
  }
  if (question.imageUrls.length) {
    parts.push(`题目图片：\n${question.imageUrls.join('\n')}`)
  }
  return parts.join('\n\n')
}

function hasInlineBlanks(question: PracticeQuestion): boolean {
  return /\uE000\d+\uE001/.test(question.text)
}

function isProgramFillQuestion(question: PracticeQuestion): boolean {
  return question.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
}

function selectedOptionCount(question: PracticeQuestion): number {
  return responseLines(responseFor(question)).filter((value) => value.trim().length > 0).length
}

function submitActionLabel(question: PracticeQuestion): string {
  if (submittedQuestions.value.has(questionKey(question))) return '更新本题作答'
  if (question.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER') {
    const selectedCount = selectedOptionCount(question)
    return selectedCount > 0
      ? `提交本题（已选 ${selectedCount} 项）`
      : '选择选项后提交'
  }
  return '提交本题作答'
}

function codeResponseFor(question: PracticeQuestion): string {
  const response = responseFor(question)
  return typeof response === 'string' ? response : ''
}

async function copyQuestion(question: PracticeQuestion): Promise<void> {
  try {
    await navigator.clipboard.writeText(questionClipboardText(question))
    emit('notice', `第 ${question.number} 题题干和选项已复制。`)
  } catch {
    emit('notice', '复制失败，请检查浏览器剪贴板权限后重试。', true)
  }
}
</script>

<template>
  <section
    class="practice-workspace"
    :class="{ 'settings-collapsed': !settingsExpanded }"
    aria-label="刷题区域"
  >
    <div class="practice-toolbar">
      <button
        class="settings-toggle"
        type="button"
        :aria-expanded="settingsExpanded"
        aria-controls="practice-settings-panel"
        @click="settingsExpanded = !settingsExpanded"
      >
        <span>组题设置</span>
        <i class="settings-chevron" aria-hidden="true">⌄</i>
      </button>
      <div class="toolbar-actions">
        <button
          class="completion-score-button"
          type="button"
          :disabled="!hasQuestions"
          :aria-label="`查看全部题目做题进度：已完成 ${answeredQuestionCount} 道，共 ${activeQuestions.length} 道`"
          @click="openProgressDialog()"
        >
          <span class="completion-score-label">进度</span>
          <strong>{{ answeredQuestionCount }} / {{ activeQuestions.length }}</strong>
        </button>
        <button
          class="icon-button preview-switch"
          type="button"
          :disabled="!hasQuestions"
          :aria-label="previewMode === 'single' ? '切换到全题总览' : '切换到单题专注'"
          @click="previewMode === 'single' ? showAllQuestions() : (previewMode = 'single')"
        >
          <span aria-hidden="true">{{ previewMode === 'single' ? '▤' : '▣' }}</span>
          <span class="control-label">{{ previewMode === 'single' ? '全题总览' : '单题专注' }}</span>
        </button>
        <button
          class="icon-button study-mode-toggle"
          :class="{ 'study-mode-active': isStudyMode }"
          type="button"
          :disabled="!hasQuestions"
          :aria-pressed="isStudyMode"
          :aria-label="isStudyMode ? '退出背题模式，恢复逐题答案显示状态' : '背题模式，显示本题组全部参考答案'"
          @click="toggleStudyMode"
        ><span class="study-mode-indicator" aria-hidden="true" /><span class="control-label">背题模式</span></button>
        <button class="icon-button shuffle-button" type="button" :disabled="!hasQuestions" @click="toggleShuffle">
          <span aria-hidden="true">⤨</span><span class="control-label">{{ isShuffled ? '恢复顺序' : '打乱顺序' }}</span>
        </button>
        <button
          class="icon-button redo-set-control"
          type="button"
          :disabled="!hasQuestions"
          aria-label="重做本题集"
          title="重做本题集"
          @click="redoActiveSet"
        ><span aria-hidden="true">↻</span></button>
      </div>
    </div>

    <aside
      v-if="settingsExpanded"
      id="practice-settings-panel"
      class="practice-rail"
      aria-label="组题设置"
    >
      <section class="rail-section build-section">
        <h2>随机组题</h2>
        <span class="field-label">题目类型</span>
        <div class="type-filter-list">
          <label v-for="type in questionTypes" :key="type" class="type-filter-option">
          <input type="checkbox" :checked="selectedTypes.includes(type)" :disabled="!bank" @change="toggleQuestionType(type)">
            <span>{{ typeLabel(type) }}</span>
            <small class="type-filter-count">{{ questionTypeCounts.get(type) ?? 0 }}</small>
          </label>
        </div>
        <label class="field-label" for="question-count">抽取题数</label>
        <div class="count-field">
          <input id="question-count" v-model.number="requestedCount" type="number" min="1" :max="bank?.questions.length ?? 1" inputmode="numeric" :disabled="!bank">
          <span>道</span>
        </div>
        <button class="button button-dark" type="button" :disabled="!bank" @click="() => generateSet()">生成随机题组 <span aria-hidden="true">↗</span></button>
        <button class="button button-outline wrong-set-button" type="button" :disabled="!bank" @click="() => generateSet(true)">
          生成错题题组 <small v-if="bank">({{ wrongQuestionCount }})</small> <span aria-hidden="true">↗</span>
        </button>
      </section>
    </aside>

    <section class="practice-area">
      <section v-if="previewMode === 'all'" class="question-overview" aria-label="全部题目总览">
        <article v-for="(question, index) in activeQuestions" :key="questionKey(question)" class="overview-card">
          <QuestionMeta
            :question="question"
            :position="index + 1"
            :total="activeQuestions.length"
            :type-name="typeLabel(question.type)"
            @copy="copyQuestion"
          />
          <ProgramFillWorkbench
            v-if="isProgramFillQuestion(question)"
            :question="question"
            :responses="responseLines(responseFor(question))"
            :submitted="submittedQuestions.has(questionKey(question))"
            :default-code-expanded="false"
            :sticky-actions="false"
            @blank-input="(blankIndex, value) => setBlankResponseValue(question, blankIndex, value)"
            @submit="submitPracticeAnswer(question)"
          />
          <div v-else class="question-text">
            <MarkdownContent
              :content="question.text"
              :interactive-blanks="question.type === 'FILL_IN_THE_BLANK'"
              :blank-values="responseLines(responseFor(question))"
              @blank-input="(index, value) => setBlankResponseValue(question, index, value)"
            />
          </div>
          <div v-if="question.imageUrls.length" class="question-images">
            <img
              v-for="(url, imageIndex) in question.imageUrls"
              :key="url"
              :src="url"
              :alt="`第 ${question.number} 题图片 ${imageIndex + 1}`"
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
            >
          </div>
          <section class="answer-workbench overview-workbench" :aria-label="`第 ${question.number} 题作答`">
            <div v-if="question.options.length" class="option-list">
              <label
                v-for="(option, optionIndex) in question.options"
                :key="`${optionIndex}-${option}`"
                class="option-choice"
                :class="optionChoiceClass(question, String.fromCharCode(65 + optionIndex))"
              >
                <input
                  v-if="question.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER'"
                  type="checkbox"
                  :checked="isOptionSelected(question, String.fromCharCode(65 + optionIndex))"
                  @change="toggleOption(question, String.fromCharCode(65 + optionIndex), $event)"
                >
                <input
                  v-else
                  type="radio"
                  :name="`overview-choice-${questionKey(question)}`"
                  :checked="responseFor(question) === String.fromCharCode(65 + optionIndex)"
                  @change="setPracticeResponse(question, String.fromCharCode(65 + optionIndex))"
                >
                <span class="option-letter">{{ String.fromCharCode(65 + optionIndex) }}</span>
                <MarkdownContent :content="option" />
              </label>
            </div>
            <div v-else-if="question.type === 'TRUE_OR_FALSE' || question.type === 'TRUE_FALSE'" class="boolean-options">
              <label
                v-for="option in [{ value: 'true', label: '正确' }, { value: 'false', label: '错误' }]"
                :key="option.value"
                class="boolean-choice"
                :class="optionChoiceClass(question, option.value)"
              >
                <input
                  type="radio"
                  :name="`overview-boolean-${questionKey(question)}`"
                  :value="option.value"
                  :checked="responseFor(question) === option.value"
                  @change="setPracticeResponse(question, option.value)"
                >
                {{ option.label }}
              </label>
            </div>
            <div
              v-else-if="question.type === 'FILL_IN_THE_BLANK' && !hasInlineBlanks(question)"
              class="blank-fields"
            >
              <label v-for="blankIndex in blankCountFor(question)" :key="blankIndex" class="response-field">
                <span>填空 {{ blankIndex }}</span>
                <input
                  type="text"
                  :value="responseLines(responseFor(question))[blankIndex - 1] ?? ''"
                  :aria-label="`第 ${question.number} 题填空 ${blankIndex}`"
                  autocomplete="off"
                  @input="setBlankResponse(question, blankIndex - 1, $event)"
                >
              </label>
            </div>
            <template v-else-if="question.type === 'FILL_IN_THE_BLANK' && hasInlineBlanks(question)"></template>
            <template v-else-if="question.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'"></template>
            <div v-else-if="isCodeQuestion(question)" class="response-field long-response">
              <span>编写代码</span>
              <CodeEditor
                :key="questionKey(question)"
                :model-value="codeResponseFor(question)"
                :label="`第 ${question.number} 题代码答案`"
                :rows="5"
                :initial-language="question.type === 'SQL_PROGRAMMING' ? 'sql' : 'cpp'"
                @update:model-value="value => setPracticeResponse(question, value)"
              />
            </div>
            <label v-else class="response-field long-response">
              <span>写下你的答案</span>
              <textarea
                :value="typeof responseFor(question) === 'string' ? responseFor(question) : ''"
                :aria-label="`第 ${question.number} 题文字答案`"
                spellcheck="true"
                rows="5"
                @input="setTextResponse(question, $event)"
              />
            </label>

            <div
              v-if="answerRequiresSubmit(question) && !isProgramFillQuestion(question)"
              class="response-actions"
              :class="{ 'multiple-choice-actions': question.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER' }"
            >
              <button
                class="button button-dark submit-answer"
                type="button"
                :disabled="!canSubmitQuestion(question)"
                @click="submitPracticeAnswer(question)"
              >{{ submitActionLabel(question) }} <span aria-hidden="true">↗</span></button>
            </div>

            <section
              v-if="feedbackFor(question)"
              class="response-feedback"
              :class="`feedback-${feedbackFor(question)?.status}`"
              role="status"
            >
              <span class="response-feedback-symbol" aria-hidden="true">{{ feedbackFor(question)?.symbol }}</span>
              <span>
                <strong>{{ feedbackFor(question)?.label }}</strong>
                <small v-if="feedbackFor(question)?.detail">{{ feedbackFor(question)?.detail }}</small>
              </span>
            </section>

          </section>
          <div v-if="isAnswerVisible(question)" class="answer-panel overview-answer">
            <div class="answer-heading"><span>REFERENCE ANSWER</span><span>{{ questionAnswer(question)?.problemStatus ? answerStatusLabel(questionAnswer(question)?.problemStatus ?? '') : '' }}</span></div>
            <div class="answer-text">
              <template v-if="questionAnswer(question)">
                <MarkdownContent v-if="isCodeQuestion(question)" :content="codeAsMarkdown(answerLines(questionAnswer(question)).join('\n'))" />
                <template v-else>
                  <MarkdownContent v-for="(line, answerIndex) in answerLines(questionAnswer(question))" :key="answerIndex" :content="line" />
                </template>
              </template>
              <span v-else>尚未导入这道题的答案。</span>
            </div>
          </div>
          <div class="overview-card-actions">
            <button
              v-if="!isStudyMode"
              class="answer-toggle-link"
              type="button"
              :aria-expanded="isAnswerVisible(question)"
              @click="toggleAnswerVisibility(question)"
            >{{ isAnswerVisible(question) ? '隐藏答案' : '显示答案' }}</button>
            <button class="review-question-button" type="button" @click="reviewQuestion(index)">单题专注 <span aria-hidden="true">↗</span></button>
          </div>
        </article>
      </section>

      <template v-else>
      <article class="question-card">
        <QuestionMeta
          v-if="currentQuestion"
          :question="currentQuestion"
          :position="position + 1"
          :total="activeQuestions.length"
          :type-name="typeLabel(currentQuestion.type)"
          @copy="copyQuestion"
        />
        <div v-else class="question-meta">—</div>

        <ProgramFillWorkbench
          v-if="currentQuestion && isProgramFillQuestion(currentQuestion)"
          :key="questionKey(currentQuestion)"
          :question="currentQuestion"
          :responses="currentPracticeAnswers"
          :submitted="currentAnswerSubmitted"
          @blank-input="(index, value) => setBlankResponseValue(currentQuestion, index, value)"
          @submit="submitPracticeAnswer(currentQuestion)"
        />
        <div v-else class="question-text">
          <MarkdownContent
            v-if="currentQuestion"
            :content="currentQuestion.text"
            :interactive-blanks="currentQuestion.type === 'FILL_IN_THE_BLANK'"
            :blank-values="currentPracticeAnswers"
            @blank-input="(index, value) => setBlankResponseValue(currentQuestion, index, value)"
          />
          <span v-else>暂无题目。</span>
        </div>

        <section v-if="currentQuestion" class="answer-workbench" aria-label="本题作答">
          <div v-if="currentQuestion.options.length" class="option-list">
            <label
              v-for="(option, index) in currentQuestion.options"
              :key="`${index}-${option}`"
              class="option-choice"
              :class="optionChoiceClass(currentQuestion, String.fromCharCode(65 + index))"
            >
              <input
                v-if="currentQuestion.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER'"
                type="checkbox"
                :checked="isOptionSelected(currentQuestion, String.fromCharCode(65 + index))"
                @change="toggleOption(currentQuestion, String.fromCharCode(65 + index), $event)"
              >
              <input
                v-else
                type="radio"
                name="practice-choice"
                :checked="currentPracticeResponse === String.fromCharCode(65 + index)"
                @change="setPracticeResponse(currentQuestion, String.fromCharCode(65 + index))"
              >
              <span class="option-letter">{{ String.fromCharCode(65 + index) }}</span>
              <MarkdownContent :content="option" />
            </label>
          </div>

          <div v-else-if="currentQuestion.type === 'TRUE_OR_FALSE' || currentQuestion.type === 'TRUE_FALSE'" class="boolean-options">
            <label
              v-for="option in [{ value: 'true', label: '正确' }, { value: 'false', label: '错误' }]"
              :key="option.value"
              class="boolean-choice"
              :class="optionChoiceClass(currentQuestion, option.value)"
            >
              <input
                type="radio"
                name="practice-boolean"
                :value="option.value"
                :checked="currentPracticeResponse === option.value"
                @change="setPracticeResponse(currentQuestion, option.value)"
              >
              {{ option.label }}
            </label>
          </div>

          <div
            v-else-if="currentQuestion.type === 'FILL_IN_THE_BLANK' && !hasInlineBlanks(currentQuestion)"
            class="blank-fields"
          >
            <label v-for="index in currentBlankCount" :key="index" class="response-field">
              <span>填空 {{ index }}</span>
              <input
                type="text"
                :value="currentPracticeAnswers[index - 1] ?? ''"
                :aria-label="`填空 ${index}`"
                autocomplete="off"
                @input="setBlankResponse(currentQuestion, index - 1, $event)"
              >
            </label>
          </div>
          <template v-else-if="currentQuestion.type === 'FILL_IN_THE_BLANK' && hasInlineBlanks(currentQuestion)"></template>
          <template v-else-if="currentQuestion.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'"></template>

          <div v-else-if="isCodeQuestion(currentQuestion)" class="response-field long-response">
            <span>编写代码</span>
            <CodeEditor
              :key="questionKey(currentQuestion)"
              :model-value="typeof currentPracticeResponse === 'string' ? currentPracticeResponse : ''"
              :label="currentQuestion.type === 'SQL_PROGRAMMING' ? 'SQL 代码答案' : '代码答案'"
              :rows="7"
              :initial-language="currentQuestion.type === 'SQL_PROGRAMMING' ? 'sql' : 'cpp'"
              @update:model-value="value => setPracticeResponse(currentQuestion, value)"
            />
          </div>
          <label v-else class="response-field long-response">
            <span>写下你的答案</span>
            <textarea
              :value="typeof currentPracticeResponse === 'string' ? currentPracticeResponse : ''"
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

          <div
            v-if="currentAnswerRequiresSubmit && !isProgramFillQuestion(currentQuestion)"
            class="response-actions"
            :class="{ 'multiple-choice-actions': currentQuestion.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER' }"
          >
            <button
              class="button button-dark submit-answer"
              type="button"
              :disabled="!canSubmitAnswer"
              @click="submitPracticeAnswer(currentQuestion)"
            >
              {{ submitActionLabel(currentQuestion) }} <span aria-hidden="true">↗</span>
            </button>
          </div>

          <section
            v-if="feedbackFor(currentQuestion)"
            class="response-feedback"
            :class="`feedback-${feedbackFor(currentQuestion)?.status}`"
            role="status"
          >
            <span class="response-feedback-symbol" aria-hidden="true">{{ feedbackFor(currentQuestion)?.symbol }}</span>
            <span>
              <strong>{{ feedbackFor(currentQuestion)?.label }}</strong>
              <small v-if="feedbackFor(currentQuestion)?.detail">{{ feedbackFor(currentQuestion)?.detail }}</small>
            </span>
          </section>

        </section>

        <section v-if="currentQuestion && isAnswerVisible(currentQuestion)" class="answer-panel" aria-label="参考答案">
          <div class="answer-heading">
            <span>REFERENCE ANSWER</span>
            <span>{{ currentAnswer?.problemStatus ? answerStatusLabel(currentAnswer.problemStatus) : '' }}</span>
          </div>
          <div class="answer-text">
            <template v-if="currentAnswer">
              <MarkdownContent v-if="isCodeQuestion(currentQuestion)" :content="codeAsMarkdown(answerLines(currentAnswer).join('\n'))" />
              <template v-else>
                <MarkdownContent v-for="(line, index) in answerLines(currentAnswer)" :key="index" :content="line" />
              </template>
            </template>
            <span v-else>尚未导入这道题的答案。</span>
          </div>
        </section>
        <div v-if="currentQuestion && !isStudyMode" class="question-card-actions">
          <button
            class="answer-toggle-link"
            type="button"
            :aria-expanded="isAnswerVisible(currentQuestion)"
            @click="toggleAnswerVisibility(currentQuestion)"
          >{{ isAnswerVisible(currentQuestion) ? '隐藏答案' : '显示答案' }}</button>
        </div>

      </article>

      <nav class="question-navigation" aria-label="题目导航">
        <button class="nav-button" type="button" :disabled="position === 0 || !hasQuestions" @click="moveQuestion(-1)">
          <span aria-hidden="true">←</span> 上一题
        </button>
        <div class="nav-center" aria-hidden="true"><span /><i /><span /></div>
        <button
          class="nav-button nav-next"
          type="button"
          :disabled="position >= activeQuestions.length - 1 || !hasQuestions"
          @click="moveQuestion(1)"
        >下一题 <span aria-hidden="true">→</span></button>
      </nav>
      </template>
    </section>
  </section>

  <dialog
    ref="progressDialog"
    class="progress-dialog"
    aria-labelledby="progress-dialog-title"
    @click.self="closeProgressDialog"
  >
    <div class="progress-dialog-content">
      <header class="progress-dialog-heading">
        <div>
          <h2 id="progress-dialog-title">本轮做题进度</h2>
        </div>
        <button class="progress-dialog-close" type="button" aria-label="关闭进度窗口" @click="closeProgressDialog">×</button>
      </header>
      <div class="overview-progress">
        <span>已完成 <strong>{{ answeredQuestionCount }}</strong> / {{ activeQuestions.length }}</span>
      </div>
      <div class="progress-filter-row" role="group" aria-label="筛选做题进度">
        <button
          class="progress-filter-button"
          :class="{ 'progress-filter-active': progressFilter === 'all' }"
          type="button"
          :aria-pressed="progressFilter === 'all'"
          @click="progressFilter = 'all'"
        >全部 <strong>{{ activeQuestions.length }}</strong></button>
        <button
          class="progress-filter-button progress-filter-wrong"
          :class="{ 'progress-filter-active': progressFilter === 'wrong' }"
          type="button"
          :aria-pressed="progressFilter === 'wrong'"
          @click="progressFilter = 'wrong'"
        >错题 <strong>{{ wrongProgressCount }}</strong></button>
      </div>
      <div class="progress-status-summary" aria-label="本轮判定统计">
        <span
          v-for="status in questionProgressStatuses"
          :key="status"
          class="progress-summary-item"
          :class="`progress-${status}`"
        >
          <span class="progress-status-symbol" aria-hidden="true">{{ questionProgressStatusSymbols[status] }}</span>
          {{ questionProgressStatusNames[status] }}
          <strong>{{ questionProgressStatusCounts.get(status) ?? 0 }}</strong>
        </span>
      </div>
      <nav class="question-number-grid" aria-label="题目状态导航">
        <button
          v-for="entry in progressEntries"
          :key="questionKey(entry.question)"
          class="question-number-button"
          :class="`progress-${entry.status}`"
          type="button"
          :aria-label="`本轮第 ${entry.index + 1} 题（题库编号 ${entry.question.number}，${typeLabel(entry.question.type)}）：${questionProgressStatusNames[entry.status]}`"
          @click="reviewFromProgress(entry.index)"
        >{{ entry.index + 1 }}</button>
      </nav>
      <p v-if="progressEntries.length === 0" class="progress-empty">暂无错题</p>
    </div>
  </dialog>

</template>
