import { computed, onMounted, onUnmounted, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import type { AnswerItem, PracticeQuestion, QuestionBank } from '../common/practice-data.ts'
import type { StoredExamSession } from '../common/practice-storage.ts'
import type { PracticeResponse } from '../practice/types.ts'
import { evaluateExamQuestion, hasExamResponse } from './exam-grading.ts'
import { examDeadlineReached, hasRunningTimedExam, remainingExamSeconds } from './exam-timing.ts'
import type { ExamBankStatus, ExamEvaluationStatus, ExamSessionSnapshot } from './types.ts'

type SetNotice = (message: string, isError?: boolean) => void

export function useExamSession(
  activeBankKey: Ref<string | null> | ComputedRef<string | null>,
  answerMap: ComputedRef<Map<string, AnswerItem>>,
  setNotice: SetNotice
) {
  const sessions = shallowRef(new Map<string, ExamSessionSnapshot>())
  const now = ref(Date.now())
  let clockTimer: ReturnType<typeof setInterval> | null = null
  const runningTimedSessions = computed(() => [...sessions.value].filter(([, session]) =>
    session.durationMinutes !== null && session.submittedAt === null))

  const activeSession = computed(() => {
    const key = activeBankKey.value
    return key ? sessions.value.get(key) ?? null : null
  })
  const currentQuestion = computed(() => {
    const session = activeSession.value
    return session?.activeQuestions[session.position] ?? null
  })
  const currentResponse = computed(() => responseFor(currentQuestion.value))
  const currentResponseLines = computed(() => responseLines(currentResponse.value))
  const isSubmitted = computed(() => {
    const session = activeSession.value
    return session !== null && session.submittedAt !== null
  })
  const answeredQuestionCount = computed(() => {
    const session = activeSession.value
    if (!session) return 0
    return session.activeQuestions.filter((question) =>
      hasExamResponse(session.responses.get(questionKey(question)) ?? null)).length
  })
  const evaluations = computed(() => {
    const session = activeSession.value
    const result = new Map<string, ExamEvaluationStatus>()
    if (!session?.submittedAt) return result
    for (const question of session.activeQuestions) {
      result.set(
        questionKey(question),
        evaluateExamQuestion(
          question,
          session.responses.get(questionKey(question)) ?? null,
          questionAnswer(question)
        )
      )
    }
    return result
  })
  const evaluationCounts = computed(() => {
    const counts = new Map<ExamEvaluationStatus, number>()
    for (const status of evaluations.value.values()) {
      counts.set(status, (counts.get(status) ?? 0) + 1)
    }
    return counts
  })
  const statusByKey = computed<Record<string, ExamBankStatus>>(() => {
    const statuses: Record<string, ExamBankStatus> = {}
    for (const [key, session] of sessions.value) {
      statuses[key] = {
        state: session.submittedAt === null ? 'in-progress' : 'submitted',
        answeredCount: session.activeQuestions.filter((question) =>
          hasExamResponse(session.responses.get(questionKey(question)) ?? null)).length,
        totalCount: session.activeQuestions.length,
        remainingSeconds: remainingSeconds(session)
      }
    }
    return statuses
  })

  onMounted(() => {
    syncExamClock()
  })

  onUnmounted(() => {
    if (clockTimer !== null) clearInterval(clockTimer)
    clockTimer = null
  })

  function syncExamClock(): void {
    const shouldRun = hasRunningTimedExam(sessions.value.values())
    if (shouldRun && clockTimer === null) {
      clockTimer = setInterval(() => {
        now.value = Date.now()
        expireOverdueSessions()
      }, 1000)
      return
    }
    if (!shouldRun && clockTimer !== null) {
      clearInterval(clockTimer)
      clockTimer = null
    }
  }

  function questionKey(question: PracticeQuestion): string {
    return question.id ? `id:${question.id}` : `key:${question.key}`
  }

  function questionAnswer(question: PracticeQuestion | null): AnswerItem | null {
    return question?.id ? answerMap.value.get(question.id) ?? null : null
  }

  function responseFor(question: PracticeQuestion | null): PracticeResponse | null {
    if (!question) return null
    return activeSession.value?.responses.get(questionKey(question)) ?? null
  }

  function responseLines(response: PracticeResponse | null): string[] {
    if (Array.isArray(response)) return response
    return typeof response === 'string' ? [response] : []
  }

  function blankCountFor(question: PracticeQuestion | null): number {
    if (!question) return 1
    const answer = questionAnswer(question)
    return question.blankCount
      || (Array.isArray(answer?.answer) && answer.answer.length > 0 ? answer.answer.length : 1)
  }

  function startExam(key: string, selectedBank: QuestionBank, durationMinutes: number | null): void {
    const snapshot: ExamSessionSnapshot = {
      activeQuestions: [...selectedBank.questions],
      responses: new Map(),
      startedAt: Date.now(),
      durationMinutes,
      submittedAt: null,
      position: 0
    }
    const updated = new Map(sessions.value)
    updated.set(key, snapshot)
    sessions.value = updated
    now.value = Date.now()
    syncExamClock()
  }

  function serializeSession(session: ExamSessionSnapshot): StoredExamSession {
    return {
      activeQuestionKeys: session.activeQuestions.map(questionKey),
      responses: [...session.responses],
      startedAt: session.startedAt,
      durationMinutes: session.durationMinutes,
      submittedAt: session.submittedAt,
      position: session.position
    }
  }

  function captureStoredSessions(): Record<string, StoredExamSession> {
    return Object.fromEntries(
      [...sessions.value].map(([key, session]) => [key, serializeSession(session)])
    )
  }

  function restoreStoredSession(
    key: string,
    stored: StoredExamSession,
    selectedBank: QuestionBank
  ): boolean {
    const questionsByKey = new Map(
      selectedBank.questions.map((question) => [questionKey(question), question])
    )
    const restoredQuestions = stored.activeQuestionKeys.map((questionKeyValue) =>
      questionsByKey.get(questionKeyValue))
      .filter((question): question is PracticeQuestion => question !== undefined)
    if (restoredQuestions.length === 0
      || restoredQuestions.length !== stored.activeQuestionKeys.length
      || new Set(stored.activeQuestionKeys).size !== stored.activeQuestionKeys.length) {
      return false
    }

    const availableKeys = new Set(questionsByKey.keys())
    const snapshot: ExamSessionSnapshot = {
      activeQuestions: restoredQuestions,
      responses: new Map(stored.responses.filter(([questionKeyValue]) => availableKeys.has(questionKeyValue))),
      startedAt: stored.startedAt,
      durationMinutes: stored.durationMinutes,
      submittedAt: stored.submittedAt,
      position: Math.min(stored.position, restoredQuestions.length - 1)
    }
    const updated = new Map(sessions.value)
    updated.set(key, snapshot)
    sessions.value = updated
    now.value = Date.now()
    syncExamClock()
    return true
  }

  function updateActiveSession(
    transform: (session: ExamSessionSnapshot) => ExamSessionSnapshot,
    allowSubmitted = false
  ): void {
    const key = activeBankKey.value
    const session = activeSession.value
    if (!key || !session || (!allowSubmitted && session.submittedAt !== null)) return
    const updated = new Map(sessions.value)
    updated.set(key, transform(session))
    sessions.value = updated
    syncExamClock()
  }

  function setResponse(question: PracticeQuestion, response: PracticeResponse): void {
    updateActiveSession((session) => {
      const responses = new Map(session.responses)
      responses.set(questionKey(question), response)
      return { ...session, responses }
    })
  }

  function isOptionSelected(question: PracticeQuestion, value: string): boolean {
    const response = responseFor(question)
    return Array.isArray(response) ? response.includes(value) : response === value
  }

  function toggleOption(question: PracticeQuestion, value: string, event: Event): void {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    const selected = responseLines(responseFor(question)).filter((item) => item !== value)
    if (input.checked) selected.push(value)
    setResponse(question, selected)
  }

  function setBlankResponseValue(question: PracticeQuestion, index: number, value: string): void {
    const count = blankCountFor(question)
    if (!Number.isInteger(index) || index < 0 || index >= count) return
    const responses = Array.from(
      { length: count },
      (_, item) => responseLines(responseFor(question))[item] ?? ''
    )
    responses[index] = value
    setResponse(question, responses)
  }

  function setBlankResponse(question: PracticeQuestion, index: number, event: Event): void {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    setBlankResponseValue(question, index, input.value)
  }

  function setTextResponse(question: PracticeQuestion, event: Event): void {
    const input = event.target
    if (!(input instanceof HTMLTextAreaElement)) return
    setResponse(question, input.value)
  }

  function moveQuestion(delta: number): void {
    updateActiveSession((session) => ({
      ...session,
      position: Math.max(0, Math.min(session.position + delta, session.activeQuestions.length - 1))
    }), true)
  }

  function goToQuestion(index: number): void {
    updateActiveSession((session) => ({
      ...session,
      position: Math.max(0, Math.min(index, session.activeQuestions.length - 1))
    }), true)
  }

  function submitExam(reason: 'manual' | 'expired' = 'manual'): void {
    updateActiveSession((session) => ({
      ...session,
      submittedAt: Date.now()
    }))
    if (reason === 'expired') setNotice('考试时间已到，已自动交卷并保存作答。')
  }

  function remainingSeconds(session: ExamSessionSnapshot | null = activeSession.value): number | null {
    return remainingExamSeconds(session, now.value)
  }

  function expireOverdueSessions(): void {
    const timestamp = Date.now()
    now.value = timestamp
    let changed = false
    let expired = false
    const updated = new Map(sessions.value)
    for (const [key, session] of runningTimedSessions.value) {
      if (!examDeadlineReached(session, timestamp)) continue
      updated.set(key, { ...session, submittedAt: timestamp })
      changed = true
      expired = true
    }
    if (changed) {
      sessions.value = updated
      if (expired) setNotice('考试时间已到，已自动交卷并保存作答。')
    }
    syncExamClock()
  }

  return {
    sessions,
    now,
    activeSession,
    currentQuestion,
    currentResponse,
    currentResponseLines,
    isSubmitted,
    answeredQuestionCount,
    evaluations,
    evaluationCounts,
    statusByKey,
    questionKey,
    questionAnswer,
    responseFor,
    responseLines,
    blankCountFor,
    startExam,
    captureStoredSessions,
    restoreStoredSession,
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
    expireOverdueSessions,
    hasExamResponse
  }
}
