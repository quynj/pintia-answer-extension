import { computed, ref, shallowRef } from 'vue'
import {
  mergeQuestionBanks,
  parseAnswerFile,
  parseQuestionBank,
  type AnswerItem,
  type QuestionBank
} from '../common/practice-data.ts'
import type { StoredBankSnapshot } from '../common/practice-storage.ts'
import type { PracticeSessionSnapshot } from '../practice/types.ts'
import {
  loadQuestionBankCatalog,
  LOCAL_IMPORT_CATEGORY,
  MERGED_BANK_CATEGORY,
  type BankCategory
} from './question-bank-catalog.ts'

export type BankEntry = {
  key: string
  bank: QuestionBank
  bankFileName: string
  answerFileName: string
  answers: Map<string, AnswerItem>
  categories: BankCategory[]
  isMerged: boolean
  isPlatformBank: boolean
  session: PracticeSessionSnapshot | null
}

type ImportedAnswerFile = {
  fileName: string
  problemSetId: string | null
  answers: Map<string, AnswerItem>
}

type SetNotice = (message: string, isError?: boolean) => void

export function useQuestionLibrary(setNotice: SetNotice) {
  const bankEntries = shallowRef<BankEntry[]>([])
  const activeBankKey = ref<string | null>(null)
  const isPlatformBankLoading = ref(false)
  const activeBankEntry = computed(() => bankEntries.value.find((entry) => entry.key === activeBankKey.value) ?? null)
  const bank = computed(() => activeBankEntry.value?.bank ?? null)
  const answerMap = computed(() => activeBankEntry.value?.answers ?? new Map<string, AnswerItem>())
  const mergeSelection = ref<string[]>([])
  const matchedAnswerCount = computed(() => {
    if (!bank.value) return 0
    return bank.value.questions.filter((question) => question.id && answerMap.value.has(question.id)).length
  })
  let nextBankKey = 0

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }

  async function readJsonFile(file: File): Promise<unknown> {
    try {
      const parsed: unknown = JSON.parse(await file.text())
      return parsed
    } catch {
      throw new Error('文件不是有效的 JSON，请检查文件内容。')
    }
  }

  function getProblemSetId(value: unknown): string | null {
    if (!isRecord(value)) return null
    const problemSetId = value.problemSetId
    return typeof problemSetId === 'string' && problemSetId.trim() ? problemSetId : null
  }

  function normalizedFileStem(value: string): string {
    return value
      .replace(/\.[^.]+$/, '')
      .replace(/(?:[-_\s]?(?:题库|我的答案|答案))$/u, '')
      .normalize('NFKC')
      .trim()
      .toLowerCase()
  }

  function findAnswerBankMatches(answerFile: ImportedAnswerFile): BankEntry[] {
    const entries = bankEntries.value
    if (answerFile.problemSetId) {
      const idMatches = entries.filter((entry) => entry.bank.problemSetId === answerFile.problemSetId)
      if (idMatches.length > 0) {
        if (idMatches.length === 1) return idMatches
        const answerStem = normalizedFileStem(answerFile.fileName)
        const namedMatches = idMatches.filter((entry) => answerStem
          && (answerStem === normalizedFileStem(entry.bankFileName)
            || answerStem === normalizedFileStem(entry.bank.title)))
        return namedMatches.length > 0 ? namedMatches : idMatches
      }
    }

    const answerStem = normalizedFileStem(answerFile.fileName)
    if (!answerStem) return []
    return entries.filter((entry) => {
      if (answerFile.problemSetId && entry.bank.problemSetId) return false
      return answerStem === normalizedFileStem(entry.bankFileName)
        || answerStem === normalizedFileStem(entry.bank.title)
    })
  }

  function selectBank(key: string): void {
    if (bankEntries.value.some((entry) => entry.key === key)) activeBankKey.value = key
  }

  function updateSession(key: string, session: PracticeSessionSnapshot): void {
    bankEntries.value = bankEntries.value.map((entry) => entry.key === key
      ? { ...entry, session }
      : entry)
  }

  function exportRestorableBanks(): StoredBankSnapshot[] {
    return bankEntries.value
      .filter((entry) => !entry.isPlatformBank)
      .map((entry) => ({
        key: entry.key,
        bank: entry.bank,
        answers: [...entry.answers],
        bankFileName: entry.bankFileName,
        answerFileName: entry.answerFileName,
        categories: entry.categories.map((category) => ({ ...category })),
        isMerged: entry.isMerged
      }))
  }

  function restoreRestorableBanks(snapshots: readonly StoredBankSnapshot[]): number {
    const existingKeys = new Set(bankEntries.value.map((entry) => entry.key))
    const restored = snapshots
      .filter((snapshot) => !existingKeys.has(snapshot.key))
      .map((snapshot): BankEntry => ({
        key: snapshot.key,
        bank: snapshot.bank,
        bankFileName: snapshot.bankFileName,
        answerFileName: snapshot.answerFileName,
        answers: new Map(snapshot.answers),
        categories: snapshot.categories.map((category) => category.id === MERGED_BANK_CATEGORY.id
          ? { ...MERGED_BANK_CATEGORY }
          : { ...category }),
        isMerged: snapshot.isMerged,
        isPlatformBank: false,
        session: null
      }))
    if (restored.length === 0) return 0

    bankEntries.value = [...bankEntries.value, ...restored]
    for (const entry of restored) {
      const match = /^bank-(\d+)$/.exec(entry.key)
      if (match) nextBankKey = Math.max(nextBankKey, Number(match[1]) + 1)
    }
    return restored.length
  }

  async function loadPlatformBanks(catalogUrl: string, fetcher: typeof fetch = fetch): Promise<void> {
    isPlatformBankLoading.value = true
    const catalogOrder = new Map<string, number>()
    try {
      const { failures } = await loadQuestionBankCatalog(catalogUrl, fetcher, (platformBank, index) => {
        const key = `platform-${platformBank.id}`
        catalogOrder.set(key, index)

        const platformEntries = bankEntries.value.filter((entry) => entry.isPlatformBank)
        if (!platformEntries.some((entry) => entry.key === key)) {
          platformEntries.push({
            key,
            bank: platformBank.bank,
            bankFileName: '平台题库',
            answerFileName: '平台配套答案',
            answers: platformBank.answers,
            categories: platformBank.categories,
            isMerged: false,
            isPlatformBank: true,
            session: null
          })
        }

        platformEntries.sort((left, right) =>
          (catalogOrder.get(left.key) ?? Number.MAX_SAFE_INTEGER)
          - (catalogOrder.get(right.key) ?? Number.MAX_SAFE_INTEGER)
        )
        bankEntries.value = [
          ...platformEntries,
          ...bankEntries.value.filter((entry) => !entry.isPlatformBank)
        ]
      })

      if (failures.length > 0) {
        setNotice(`部分平台题库载入失败：${failures.join('；')}`, true)
      }
    } catch (error) {
      setNotice(
        `本平台题库目录读取失败：${error instanceof Error ? error.message : '未知错误。'}`,
        true
      )
    } finally {
      isPlatformBankLoading.value = false
    }
  }

  async function importFiles(files: readonly File[]): Promise<string | null> {
    if (files.length === 0) return null

    const newEntries: BankEntry[] = []
    const importedAnswers: ImportedAnswerFile[] = []
    const failures: string[] = []
    for (const file of files) {
      try {
        const json = await readJsonFile(file)
        if (!isRecord(json)) {
          throw new Error('JSON 顶层必须是对象。')
        }
        if (Array.isArray(json.questions)) {
          const loadedBank = parseQuestionBank(json)
          const key = `bank-${nextBankKey++}`
          newEntries.push({
            key,
            bank: loadedBank,
            bankFileName: file.name,
            answerFileName: '',
            answers: new Map(),
            categories: [LOCAL_IMPORT_CATEGORY],
            isMerged: false,
            isPlatformBank: false,
            session: null
          })
        } else if (Array.isArray(json.answers)) {
          importedAnswers.push({
            fileName: file.name,
            problemSetId: getProblemSetId(json),
            answers: parseAnswerFile(json, null)
          })
        } else {
          throw new Error('无法识别文件类型；需要题库的 questions 或答案的 answers 数组。')
        }
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : '文件导入失败。'}`)
      }
    }

    bankEntries.value = [...bankEntries.value, ...newEntries]

    const pairedBankKeys = new Set<string>()
    const unmatchedFiles: string[] = []
    let pairedAnswerCount = 0
    for (const answerFile of importedAnswers) {
      const matches = findAnswerBankMatches(answerFile)
      if (matches.length !== 1) {
        unmatchedFiles.push(`${answerFile.fileName}${matches.length > 1 ? '（匹配到多个题库）' : ''}`)
        continue
      }

      const [entry] = matches
      if (pairedBankKeys.has(entry.key)) {
        unmatchedFiles.push(`${answerFile.fileName}（同一批次有多个答案文件匹配此题库）`)
        continue
      }

      pairedBankKeys.add(entry.key)
      pairedAnswerCount += 1
      bankEntries.value = bankEntries.value.map((item) => item.key === entry.key
        ? { ...item, answers: answerFile.answers, answerFileName: answerFile.fileName }
        : item)
    }

    const summary = [
      newEntries.length ? `导入题库 ${newEntries.length} 份` : '',
      importedAnswers.length ? `识别答案 ${importedAnswers.length} 份，自动配对 ${pairedAnswerCount} 份` : ''
    ].filter(Boolean).join('；')
    const unmatchedNotice = unmatchedFiles.length
      ? `未能自动配对：${unmatchedFiles.join('、')}。可在对应题库卡片单独导入。`
      : ''
    const failureNotice = failures.length ? `导入失败：${failures.join('；')}` : ''
    setNotice(
      [summary || '没有导入任何题库或答案。', unmatchedNotice, failureNotice].filter(Boolean).join(' '),
      unmatchedFiles.length > 0 || failures.length > 0
    )
    return newEntries[0]?.key ?? null
  }

  async function handleAnswerChange(bankKey: string, event: Event): Promise<void> {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    const file = input.files?.[0]
    const entry = bankEntries.value.find((item) => item.key === bankKey)
    if (!file || !entry) return
    input.value = ''

    try {
      const loadedAnswers = parseAnswerFile(await readJsonFile(file), entry.bank.problemSetId)
      bankEntries.value = bankEntries.value.map((item) => item.key === bankKey
        ? { ...item, answers: loadedAnswers, answerFileName: file.name }
        : item)
      if (activeBankKey.value === bankKey) {
        setNotice(`答案已载入并按题目 ID 匹配，共匹配 ${matchedAnswerCount.value} 道。导入答案可能来自标准答案或用户提交；带“通过”状态的答案会作为正确性参考。`)
      } else {
        setNotice(`「${entry.bank.title}」的答案已载入。`)
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '答案导入失败。', true)
    }
  }

  function mergeSelectedBanks(): string | null {
    const entriesByKey = new Map(bankEntries.value.map((entry) => [entry.key, entry]))
    const selectedEntries = mergeSelection.value.flatMap((key) => {
      const entry = entriesByKey.get(key)
      return entry ? [entry] : []
    })
    if (selectedEntries.length < 2) {
      setNotice('请至少勾选两个题库再合并。', true)
      return null
    }

    try {
      const merged = mergeQuestionBanks(selectedEntries.map((entry) => ({
        bank: entry.bank,
        answers: entry.answers
      })))
      const key = `bank-${nextBankKey++}`
      const sourceTitles = selectedEntries
        .map((entry) => entry.bank.title.trim())
        .filter(Boolean)
      bankEntries.value = [...bankEntries.value, {
        key,
        bank: merged.bank,
        bankFileName: sourceTitles.length > 0
          ? `合并自：${sourceTitles.join('、')}`
          : `合并自 ${selectedEntries.length} 套题集`,
        answerFileName: `合并 ${merged.answers.size} 条答案`,
        answers: merged.answers,
        categories: [MERGED_BANK_CATEGORY],
        isMerged: true,
        isPlatformBank: false,
        session: null
      }]
      mergeSelection.value = []
      setNotice(
        `已合并为「${merged.bank.title}」。${merged.duplicateCount ? `按 problemId 去重 ${merged.duplicateCount} 道重复题。` : ''}`
      )
      return key
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '题库合并失败。', true)
      return null
    }
  }

  function toggleBanksSelection(bankKeys: readonly string[]): void {
    const selectedKeys = new Set(mergeSelection.value)
    const allSelected = bankKeys.length > 0 && bankKeys.every((key) => selectedKeys.has(key))
    for (const key of bankKeys) {
      if (allSelected) selectedKeys.delete(key)
      else selectedKeys.add(key)
    }
    mergeSelection.value = [...selectedKeys]
  }

  return {
    bankEntries,
    activeBankKey,
    activeBankEntry,
    isPlatformBankLoading,
    bank,
    answerMap,
    mergeSelection,
    matchedAnswerCount,
    selectBank,
    updateSession,
    exportRestorableBanks,
    restoreRestorableBanks,
    loadPlatformBanks,
    importFiles,
    handleAnswerChange,
    mergeSelectedBanks,
    toggleBanksSelection
  }
}
