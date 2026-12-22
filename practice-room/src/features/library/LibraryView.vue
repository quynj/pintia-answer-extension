<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ExamBankStatus } from '../exam/types.ts'
import {
  buildBankPageItems,
  paginateBankEntries,
  sortBankEntries,
  type BankSortMode
} from './question-bank-list.ts'
import { useQuestionLibrary } from './useQuestionLibrary'
import {
  LOCAL_IMPORT_CATEGORY,
  MERGED_BANK_CATEGORY,
  type BankCategory
} from './question-bank-catalog.ts'

const props = defineProps<{
  model: ReturnType<typeof useQuestionLibrary>
  examStatuses?: Record<string, ExamBankStatus>
}>()
const emit = defineEmits<{
  'import-banks': [files: File[]]
  'start-practice': [key: string]
  'open-exam': [key: string]
}>()

const {
  bankEntries,
  activeBankKey,
  activeBankEntry,
  isPlatformBankLoading,
  mergeSelection,
  handleAnswerChange,
  mergeSelectedBanks,
  toggleBanksSelection
} = props.model
const searchQuery = ref('')
const selectedCategoryId = ref('')
const sortMode = ref<BankSortMode>('default')
const requestedPage = ref(1)
const isMergeMode = ref(false)

const categoryFilters = computed(() => {
  const categoriesById = new Map<string, { category: BankCategory; count: number }>()
  for (const entry of bankEntries.value) {
    for (const category of entry.categories) {
      const current = categoriesById.get(category.id)
      if (current) current.count += 1
      else categoriesById.set(category.id, { category, count: 1 })
    }
  }
  const prioritized: Array<{ category: BankCategory; count: number }> = []
  for (const id of [MERGED_BANK_CATEGORY.id, LOCAL_IMPORT_CATEGORY.id]) {
    const item = categoriesById.get(id)
    if (item) prioritized.push(item)
  }
  const remaining = Array.from(categoriesById.values()).filter(({ category }) =>
    category.id !== MERGED_BANK_CATEGORY.id && category.id !== LOCAL_IMPORT_CATEGORY.id)
  return [
    { id: '', name: '全部', count: bankEntries.value.length },
    ...[...prioritized, ...remaining].map(({ category, count }) => ({
      id: category.id,
      name: category.name,
      count
    }))
  ]
})

const matchingBankEntries = computed(() => {
  const query = searchQuery.value.trim().normalize('NFKC').toLowerCase()
  const matches = bankEntries.value.filter((entry) => {
    const matchesTitle = !query
      || entry.bank.title.normalize('NFKC').toLowerCase().includes(query)
    const matchesCategory = !selectedCategoryId.value
      || entry.categories.some((category) => category.id === selectedCategoryId.value)
    return matchesTitle && matchesCategory
  })
  return sortBankEntries(matches, sortMode.value, activeBankKey.value)
})
const bankPage = computed(() => paginateBankEntries(matchingBankEntries.value, requestedPage.value))
const visibleBankEntries = computed(() => bankPage.value.entries)
const currentPage = computed(() => bankPage.value.page)
const totalPages = computed(() => bankPage.value.totalPages)
const pageStartIndex = computed(() => bankPage.value.startIndex)
const paginationItems = computed(() => buildBankPageItems(currentPage.value, totalPages.value))

watch([searchQuery, selectedCategoryId, sortMode], () => {
  requestedPage.value = 1
})

const continueSession = computed(() => activeBankEntry.value?.session ?? null)
const continueTotal = computed(() =>
  continueSession.value?.activeQuestions.length ?? activeBankEntry.value?.bank.questions.length ?? 0)
const continueCompleted = computed(() => {
  const session = continueSession.value
  if (!session) return 0
  return session.activeQuestions.filter((question) => {
    const key = question.id ? `id:${question.id}` : `key:${question.key}`
    return session.practiceResponses.has(key)
  }).length
})
const continuePosition = computed(() => Math.min(
  (continueSession.value?.position ?? 0) + 1,
  Math.max(continueTotal.value, 1)
))
const continueProgress = computed(() => continueTotal.value === 0
  ? 0
  : Math.round((continueCompleted.value / continueTotal.value) * 100))

const allMatchingBanksSelected = computed(() => matchingBankEntries.value.length > 0
  && matchingBankEntries.value.every((entry) => mergeSelection.value.includes(entry.key)))

const hiddenSelectedCount = computed(() => {
  const matchingKeys = new Set(matchingBankEntries.value.map((entry) => entry.key))
  return mergeSelection.value.filter((key) => !matchingKeys.has(key)).length
})

function toggleMatchingBankSelection(): void {
  toggleBanksSelection(matchingBankEntries.value.map((entry) => entry.key))
}

function goToPage(page: number | null): void {
  if (page !== null) requestedPage.value = page
}

function clearFilters(): void {
  searchQuery.value = ''
  selectedCategoryId.value = ''
}

function enterMergeMode(): void {
  isMergeMode.value = true
}

function exitMergeMode(): void {
  isMergeMode.value = false
  mergeSelection.value = []
}

function mergeBanksInMode(): void {
  const mergedKey = mergeSelectedBanks()
  if (!mergedKey) return
  isMergeMode.value = false
  searchQuery.value = ''
  selectedCategoryId.value = MERGED_BANK_CATEGORY.id
  requestedPage.value = 1
}

function handleBankChange(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  const files = Array.from(input.files ?? [])
  if (files.length === 0) return
  input.value = ''
  emit('import-banks', files)
}

function examButtonLabel(key: string): string {
  const status = props.examStatuses?.[key]
  if (status?.state === 'in-progress') return '继续考试'
  if (status?.state === 'submitted') return '查看考试结果'
  return '开始考试'
}

function examStatusText(key: string): string {
  const status = props.examStatuses?.[key]
  if (!status || status.state !== 'in-progress') return ''
  const timer = status.remainingSeconds === null
    ? '不限时'
    : `剩余 ${formatSeconds(status.remainingSeconds)}`
  return `考试进行中 · 已答 ${status.answeredCount} / ${status.totalCount} · ${timer}`
}

function formatSeconds(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}
</script>

<template>
  <section class="intro library-intro">
    <div class="intro-copy">
      <p class="eyebrow"><span class="eyebrow-line" />YOUR LIBRARY</p>
      <h1>把题库，<em>收好。</em></h1>
      <p class="intro-text">找到一套题，继续练习。</p>
    </div>
    <button
      v-if="activeBankEntry"
      class="continue-card"
      type="button"
      @click="emit('start-practice', activeBankEntry.key)"
    >
      <span class="continue-kicker">继续练习</span>
      <strong class="continue-title">{{ activeBankEntry.bank.title }}</strong>
      <span class="continue-meta">
        已完成 {{ continueCompleted }} / {{ continueTotal }} 道
        <i aria-hidden="true">·</i>
        当前第 {{ continuePosition }} 题
      </span>
      <span class="continue-cta">继续刷题 <i aria-hidden="true">↗</i></span>
      <span class="continue-progress" aria-hidden="true"><i :style="{ width: `${continueProgress}%` }" /></span>
    </button>
  </section>

  <section class="library-workspace" aria-label="题库管理">
    <div class="library-toolbar">
      <div>
        <p class="section-kicker">01 / IMPORT</p>
        <h2>我的题库 <span>{{ String(bankEntries.length).padStart(2, '0') }}</span></h2>
      </div>
      <div class="library-actions">
        <button
          v-if="!isMergeMode && bankEntries.length > 1"
          class="select-all-banks"
          type="button"
          @click="enterMergeMode"
        >合并题库</button>
        <button
          v-if="isMergeMode && matchingBankEntries.length > 0"
          class="select-all-banks"
          type="button"
          @click="toggleMatchingBankSelection"
        >{{ allMatchingBanksSelected ? '取消当前全选' : '全选筛选结果' }}</button>
        <button
          v-if="isMergeMode"
          class="select-all-banks merge-exit"
          type="button"
          @click="exitMergeMode"
        >退出合并</button>
        <button
          v-if="isMergeMode && mergeSelection.length > 1"
          class="button button-accent merge-banks-button"
          type="button"
          @click="mergeBanksInMode"
        >合并 {{ mergeSelection.length }} 个题库 <span aria-hidden="true">＋</span></button>
        <label class="button button-dark import-banks-button">
          <span>＋ 导入题库与答案</span><span aria-hidden="true">多选 JSON ↗</span>
          <input class="visually-hidden" type="file" accept=".json,application/json" multiple @change="handleBankChange">
        </label>
      </div>
    </div>

    <p v-if="bankEntries.length === 0" class="library-empty">
      <span class="empty-mark" aria-hidden="true">＋</span>
      <strong>{{ isPlatformBankLoading ? '正在载入本平台题库' : '从第一份题库开始' }}</strong>
      <span>{{ isPlatformBankLoading ? '正在读取题库目录与配套答案。' : '平台题库会自动载入；也可以导入自己的题库和答案，或合并多份题库。' }}</span>
    </p>

    <div v-else class="bank-browser">
      <p v-if="isPlatformBankLoading" class="platform-bank-loading" role="status">
        平台题库正在继续载入...
      </p>
      <div class="bank-filters">
        <label class="bank-search">
          <span aria-hidden="true">⌕</span>
          <input v-model="searchQuery" type="search" aria-label="搜索题库标题" placeholder="搜索题库标题">
        </label>
        <label class="bank-sort">
          <span>排序</span>
          <select v-model="sortMode" aria-label="题库排序方式">
            <option value="default">默认（最近练习优先）</option>
            <option value="title-asc">名称 A → Z</option>
            <option value="title-desc">名称 Z → A</option>
            <option value="questions-desc">题量 多 → 少</option>
            <option value="questions-asc">题量 少 → 多</option>
          </select>
        </label>
        <div class="bank-category-filters" role="group" aria-label="按分类筛选题库">
          <button
            v-for="category in categoryFilters"
            :key="category.id || 'all'"
            class="bank-category-filter"
            :class="{ 'bank-category-filter-active': selectedCategoryId === category.id }"
            type="button"
            :aria-pressed="selectedCategoryId === category.id"
            @click="selectedCategoryId = category.id"
          >
            {{ category.name }} <span>{{ category.count }}</span>
          </button>
        </div>
      </div>

      <p v-if="isMergeMode" class="bank-selection-summary">
        {{ mergeSelection.length > 0 ? `已选 ${mergeSelection.length} 个题库` : '勾选至少两套题库进行合并' }}
        <span v-if="hiddenSelectedCount > 0">（当前筛选之外已选 {{ hiddenSelectedCount }} 个）</span>
        <button v-if="mergeSelection.length > 0" type="button" @click="mergeSelection = []">清空选择</button>
      </p>

      <nav v-if="totalPages > 1" class="bank-pagination" aria-label="题库分页">
        <span class="bank-pagination-summary">
          第 <strong>{{ currentPage }}</strong> / {{ totalPages }} 页 · 共 {{ matchingBankEntries.length }} 套
        </span>
        <div class="bank-pagination-controls">
          <button
            class="bank-page-button"
            type="button"
            :disabled="currentPage === 1"
            @click="goToPage(currentPage - 1)"
          >上一页</button>
          <template v-for="item in paginationItems" :key="item.key">
            <span v-if="item.page === null" class="bank-page-ellipsis" aria-hidden="true">…</span>
            <button
              v-else
              class="bank-page-button"
              :class="{ 'bank-page-button-active': item.page === currentPage }"
              type="button"
              :aria-label="`第 ${item.page} 页`"
              :aria-current="item.page === currentPage ? 'page' : undefined"
              @click="goToPage(item.page)"
            >{{ item.page }}</button>
          </template>
          <button
            class="bank-page-button"
            type="button"
            :disabled="currentPage === totalPages"
            @click="goToPage(currentPage + 1)"
          >下一页</button>
        </div>
      </nav>

      <p v-if="matchingBankEntries.length === 0" class="library-empty library-filter-empty">
        <strong>没有找到匹配的题库</strong>
        <span>换个标题关键词或分类，试试其他筛选条件。</span>
        <button class="select-all-banks" type="button" @click="clearFilters">清除筛选</button>
      </p>

      <div v-else class="bank-grid">
        <article
          v-for="(entry, index) in visibleBankEntries"
          :key="entry.key"
          class="bank-card"
          :class="{ 'bank-card-active': entry.key === activeBankKey }"
        >
          <div class="bank-card-top">
            <span class="bank-index">{{ String(pageStartIndex + index + 1).padStart(2, '0') }}</span>
            <span class="bank-identity">{{ entry.isPlatformBank ? 'PLATFORM BANK' : entry.pairing.format === 'pintia' && entry.pairing.problemSetId ? `ID ${entry.pairing.problemSetId}` : 'LOCAL BANK' }}</span>
            <span v-if="entry.key === activeBankKey" class="active-bank-tag">最近练习</span>
            <label v-if="isMergeMode" class="bank-select">
              <input v-model="mergeSelection" type="checkbox" :value="entry.key">
              <span>合并</span>
            </label>
          </div>
          <div class="bank-category-tags" aria-label="题库分类">
            <span v-for="category in entry.categories" :key="category.id">{{ category.name }}</span>
          </div>
          <h3>{{ entry.bank.title }}</h3>
          <p class="bank-card-summary">
            {{ entry.bank.questions.length }} 道题
            <span aria-hidden="true">·</span>
            总分 {{ entry.bank.totalScore === null ? '未提供' : `${entry.bank.totalScore} 分` }}
          </p>
          <p
            v-if="!entry.isPlatformBank"
            class="file-name"
            :class="{ 'merged-file-name': entry.isMerged }"
            :title="entry.bankFileName"
          >{{ entry.bankFileName }}</p>
          <div class="bank-answer-row">
            <template v-if="entry.isMerged || entry.answerFileName">
              <span class="answer-state"><i aria-hidden="true" />答案 {{ entry.answers.size }} 条</span>
              <small>{{ entry.isMerged ? '随题库合并' : '已配对' }}</small>
              <label v-if="!entry.isMerged" class="answer-replace">
                更换
                <input class="visually-hidden" type="file" accept=".json,application/json" @change="handleAnswerChange(entry.key, $event)">
              </label>
            </template>
            <label v-else class="file-picker file-picker-compact answer-upload">
              <span class="picker-icon picker-icon-small" aria-hidden="true">↥</span>
              <span>
                <strong>导入对应答案</strong>
                <small>按题目 ID 自动匹配</small>
              </span>
              <input class="visually-hidden" type="file" accept=".json,application/json" @change="handleAnswerChange(entry.key, $event)">
            </label>
          </div>
          <p v-if="examStatuses?.[entry.key]?.state === 'in-progress'" class="bank-exam-status">
            <i aria-hidden="true" />
            {{ examStatusText(entry.key) }}
          </p>
          <div class="bank-card-actions">
            <button
              class="button button-outline start-exam"
              type="button"
              @click="emit('open-exam', entry.key)"
            >{{ examButtonLabel(entry.key) }} <span aria-hidden="true">↗</span></button>
            <button class="button button-dark start-practice" type="button" @click="emit('start-practice', entry.key)">
              {{ entry.key === activeBankKey ? '继续刷题' : '开始刷题' }} <span aria-hidden="true">↗</span>
            </button>
          </div>
        </article>
      </div>
    </div>

    <footer class="library-footer">
      <span class="privacy-seal" aria-hidden="true">本地<br>处理</span>
      <p>作答与进度会自动保存在当前浏览器，刷新后可继续；本地导入题库在容量允许时也会保存。</p>
    </footer>
  </section>
</template>
