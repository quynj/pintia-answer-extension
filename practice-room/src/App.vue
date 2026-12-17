<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  readStoredPracticeState,
  saveStoredPracticeState,
  type StoredPracticeSession,
  type StoredPracticeState,
  type SavePracticeStateResult
} from './features/common/practice-storage'
import ExamStartDialog from './features/exam/ExamStartDialog.vue'
import ExamView from './features/exam/ExamView.vue'
import { useExamSession } from './features/exam/useExamSession'
import LibraryView from './features/library/LibraryView.vue'
import { useQuestionLibrary } from './features/library/useQuestionLibrary'
import PracticeView from './features/practice/PracticeView.vue'
import { usePracticeSession } from './features/practice/usePracticeSession'

const screen = ref<'library' | 'practice' | 'exam'>('library')
const noticeText = ref('')
const noticeIsError = ref(false)
const showFloatingActions = ref(false)
const pendingExamKey = ref<string | null>(null)
const leaveExamDialog = ref<HTMLDialogElement | null>(null)

function updateScrollToTopVisibility(): void {
  const threshold = Math.min(640, Math.max(420, window.innerHeight * 0.65))
  showFloatingActions.value = window.scrollY > threshold
}

function scrollToTop(): void {
  window.scrollTo({
    top: 0,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  })
}

function setNotice(message: string, isError = false): void {
  noticeText.value = message
  noticeIsError.value = isError
}

const library = useQuestionLibrary(setNotice)
const practice = usePracticeSession(library.bank, library.answerMap, setNotice)
const exam = useExamSession(library.activeBankKey, library.answerMap, setNotice)
const activeBank = library.bank
const pendingExamEntry = computed(() =>
  library.bankEntries.value.find((entry) => entry.key === pendingExamKey.value) ?? null)
let isHydrated = false
let persistTimer: ReturnType<typeof setTimeout> | null = null
let persistenceWarningShown = false
let retainedStoredSessions: Record<string, StoredPracticeSession> = {}
let retainedActiveBankKey: string | null = null

function capturePersistedState(): StoredPracticeState {
  const sessions: Record<string, StoredPracticeSession> = { ...retainedStoredSessions }
  for (const entry of library.bankEntries.value) {
    const snapshot = entry.key === library.activeBankKey.value
      ? practice.captureSession()
      : entry.session
    if (snapshot) sessions[entry.key] = practice.serializeSession(snapshot)
  }
  return {
    version: 1,
    screen: screen.value,
    activeBankKey: library.activeBankKey.value ?? retainedActiveBankKey,
    sessions,
    examSessions: exam.captureStoredSessions(),
    importedBanks: library.exportRestorableBanks()
  }
}

function persistNow(): SavePracticeStateResult | null {
  if (!isHydrated) return null
  const result = saveStoredPracticeState(window.localStorage, capturePersistedState())
  if (result.status !== 'saved' && !persistenceWarningShown) {
    setNotice(result.message, true)
    persistenceWarningShown = true
  }
  return result
}

function schedulePersist(): void {
  if (!isHydrated) return
  if (persistTimer !== null) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistNow()
  }, 250)
}

watch(
  () => {
    const snapshot = practice.captureSession()
    return [
      screen.value,
      library.activeBankKey.value,
      library.bankEntries.value,
      exam.sessions.value,
      snapshot.activeQuestions,
      snapshot.practiceResponses,
      snapshot.submittedQuestions,
      snapshot.visibleAnswers,
      snapshot.isStudyMode,
      snapshot.position,
      snapshot.restoreOrder,
      snapshot.previewMode,
      snapshot.selectedTypes,
      snapshot.requestedCount
    ]
  },
  schedulePersist,
  { flush: 'post' }
)

function hydratePracticeFromStorage(): void {
  const stored = readStoredPracticeState(window.localStorage)
  if (!stored) return
  retainedStoredSessions = { ...stored.sessions }
  retainedActiveBankKey = stored.activeBankKey

  library.restoreRestorableBanks(stored.importedBanks)
  for (const entry of library.bankEntries.value) {
    const storedSession = stored.sessions[entry.key]
    const session = storedSession ? practice.restoreStoredSession(storedSession, entry.bank) : null
    if (session) library.updateSession(entry.key, session)
    const storedExam = stored.examSessions?.[entry.key]
    if (storedExam) exam.restoreStoredSession(entry.key, storedExam, entry.bank)
  }

  if (stored.activeBankKey) {
    library.selectBank(stored.activeBankKey)
    const entry = library.activeBankEntry.value
    if (entry?.session) practice.restoreSession(entry.session, entry.bank)
  }

  if (stored.screen === 'practice' && library.bank.value) screen.value = 'practice'
  if (stored.screen === 'exam' && exam.activeSession.value) screen.value = 'exam'
  exam.expireOverdueSessions()
}

onMounted(() => {
  updateScrollToTopVisibility()
  window.addEventListener('scroll', updateScrollToTopVisibility, { passive: true })
  window.addEventListener('resize', updateScrollToTopVisibility)

  const catalogUrl = new URL(
    `${import.meta.env.BASE_URL}question-banks/catalog.json`,
    window.location.href
  ).href
  void library.loadPlatformBanks(catalogUrl).finally(() => {
    hydratePracticeFromStorage()
    isHydrated = true
  })
  window.addEventListener('pagehide', persistNow)
  window.addEventListener('beforeunload', handleBeforeUnload)
  document.addEventListener('visibilitychange', persistIfHidden)
})

onUnmounted(() => {
  window.removeEventListener('scroll', updateScrollToTopVisibility)
  window.removeEventListener('resize', updateScrollToTopVisibility)
  window.removeEventListener('pagehide', persistNow)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  document.removeEventListener('visibilitychange', persistIfHidden)
  if (persistTimer !== null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  persistNow()
})

function persistIfHidden(): void {
  if (document.visibilityState === 'hidden') persistNow()
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
  const result = persistNow()
  const activeExamIsOpen = screen.value === 'exam'
    && exam.activeSession.value?.submittedAt === null
  if (!result || result.status === 'failed' || activeExamIsOpen) {
    event.preventDefault()
    event.returnValue = ''
  }
}

function selectBank(key: string): void {
  if (library.activeBankKey.value === key) return

  const previousEntry = library.activeBankEntry.value
  if (previousEntry) {
    library.updateSession(previousEntry.key, practice.captureSession())
  }

  library.selectBank(key)
  const selectedEntry = library.activeBankEntry.value
  if (selectedEntry) practice.restoreSession(selectedEntry.session, selectedEntry.bank)
}

async function importBanks(files: File[]): Promise<void> {
  const selectedKey = await library.importFiles(files)
  if (selectedKey) selectBank(selectedKey)
}

function openPractice(key: string): void {
  selectBank(key)
  if (!library.bank.value) return
  screen.value = 'practice'
  setNotice('')
}

function returnToLibrary(): void {
  const leavingPractice = screen.value === 'practice'
  const practiceSnapshot = practice.captureSession()
  const hasPracticeWork = practiceSnapshot.practiceResponses.size > 0
    || practiceSnapshot.submittedQuestions.size > 0
  const activeEntry = library.activeBankEntry.value
  if (activeEntry) library.updateSession(activeEntry.key, practiceSnapshot)
  screen.value = 'library'
  const result = persistNow()
  setNotice(result?.status === 'failed'
    ? result.message
    : leavingPractice && hasPracticeWork
      ? '练习作答已保存，可随时继续。'
      : '')
}

function requestReturnToLibrary(): void {
  if (screen.value === 'exam' && exam.activeSession.value?.submittedAt === null) {
    if (leaveExamDialog.value && !leaveExamDialog.value.open) leaveExamDialog.value.showModal()
    return
  }
  returnToLibrary()
}

function confirmLeaveExam(): void {
  leaveExamDialog.value?.close()
  const timed = exam.activeSession.value?.durationMinutes !== null
  returnToLibrary()
  setNotice(timed
    ? '考试草稿已保存；倒计时不会暂停，返回题库后可继续考试。'
    : '考试草稿已保存，可随时返回继续考试。')
}

function requestExam(key: string): void {
  selectBank(key)
  const existing = exam.sessions.value.get(key)
  if (existing) {
    screen.value = 'exam'
    setNotice('')
    return
  }
  pendingExamKey.value = key
}

function startExam(durationMinutes: number | null): void {
  const key = pendingExamKey.value
  const entry = pendingExamEntry.value
  if (!key || !entry) return
  selectBank(key)
  exam.startExam(key, entry.bank, durationMinutes)
  pendingExamKey.value = null
  screen.value = 'exam'
  setNotice('')
}

function cancelExamSetup(): void {
  pendingExamKey.value = null
}

function retakeExam(): void {
  if (!library.activeBankKey.value) return
  pendingExamKey.value = library.activeBankKey.value
}
</script>

<template>
  <div class="page-frame">
    <header class="masthead">
      <div v-if="screen !== 'library'" class="practice-bank-context">
        <span>{{ screen === 'exam' ? '当前考试' : '当前题集' }} · {{ activeBank?.questions.length ?? 0 }} 道题</span>
        <strong>{{ activeBank?.title ?? (screen === 'exam' ? '模拟考试' : '专注练习') }}</strong>
      </div>
      <button v-else class="wordmark wordmark-button" type="button" aria-label="题间题库" @click="returnToLibrary">
        <span class="wordmark-mark" aria-hidden="true">间</span>
        <span>题间<span class="wordmark-dot">.</span></span>
      </button>
      <div class="masthead-note">{{ screen === 'library' ? 'YOUR QUESTION LIBRARY' : screen === 'exam' ? 'EXAMINATION ROOM' : 'PERSONAL STUDY ROOM' }} <span>·</span> 01</div>
      <button v-if="screen !== 'library'" class="header-button" type="button" @click="requestReturnToLibrary">
        {{ screen === 'exam' ? '退出考试' : '题库首页' }} <span aria-hidden="true">↗</span>
      </button>
      <span v-else class="masthead-spacer" aria-hidden="true" />
    </header>

    <main>
      <div v-if="noticeText" class="notice" :class="{ 'notice-error': noticeIsError }" role="status" aria-live="polite">
        {{ noticeText }}
      </div>
      <LibraryView
        v-if="screen === 'library'"
        :model="library"
        :exam-statuses="exam.statusByKey.value"
        @import-banks="importBanks"
        @start-practice="openPractice"
        @open-exam="requestExam"
      />
      <PracticeView
        v-else-if="screen === 'practice'"
        :model="practice"
        @notice="setNotice"
      />
      <ExamView
        v-else
        :model="exam"
        :bank-title="activeBank?.title ?? '模拟考试'"
        @notice="setNotice"
        @retake="retakeExam"
      />
    </main>

    <footer class="page-footer">
      <span>题间 / A QUIET PLACE TO PRACTICE</span>
      <a
        v-if="screen === 'library'"
        class="footer-repository"
        href="https://github.com/quynj/pintia-answer-extension/tree/main/practice-room"
        target="_blank"
        rel="noopener noreferrer"
      >项目仓库 <span aria-hidden="true">↗</span></a>
      <span>{{ screen === 'exam' ? '考试作答与结果仅保存在当前浏览器' : '作答自动保存在当前浏览器' }} <i aria-hidden="true">✳</i></span>
    </footer>
  </div>

  <Transition name="floating-actions">
    <nav
      v-if="showFloatingActions"
      class="floating-actions"
      :class="{ 'floating-actions-practice': screen !== 'library' }"
      aria-label="页面快捷操作"
    >
      <button
        v-if="screen !== 'library'"
        class="floating-action floating-action-secondary"
        type="button"
        @click="requestReturnToLibrary"
      ><span aria-hidden="true">←</span>{{ screen === 'exam' ? '退出考试' : '切换题库' }}</button>
      <button
        class="floating-action floating-action-primary"
        type="button"
        @click="scrollToTop"
      ><span aria-hidden="true">↑</span>回到顶部</button>
    </nav>
  </Transition>

  <ExamStartDialog
    v-if="pendingExamEntry"
    :key="pendingExamEntry.key"
    :bank-title="pendingExamEntry.bank.title"
    :question-count="pendingExamEntry.bank.questions.length"
    @start="startExam"
    @cancel="cancelExamSetup"
  />

  <dialog
    ref="leaveExamDialog"
    class="progress-dialog exam-leave-dialog"
    aria-labelledby="leave-exam-title"
    @cancel.prevent="leaveExamDialog?.close()"
    @click.self="leaveExamDialog?.close()"
  >
    <div class="progress-dialog-content">
      <header class="progress-dialog-heading">
        <div>
          <p class="section-kicker">LEAVE EXAM</p>
          <h2 id="leave-exam-title">暂时离开考试？</h2>
        </div>
        <button class="progress-dialog-close" type="button" aria-label="关闭离开确认" @click="leaveExamDialog?.close()">×</button>
      </header>
      <p class="exam-submit-warning">
        当前作答会立即保存，返回题库后可从“继续考试”恢复。已选择的考试时长不会暂停。
      </p>
      <div class="exam-submit-actions">
        <button class="button button-outline" type="button" @click="leaveExamDialog?.close()">继续作答</button>
        <button class="button button-accent" type="button" @click="confirmLeaveExam">保存并退出</button>
      </div>
    </div>
  </dialog>
</template>
