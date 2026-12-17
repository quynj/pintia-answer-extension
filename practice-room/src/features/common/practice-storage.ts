import type { AnswerItem, QuestionBank } from './practice-data.ts'

export const PRACTICE_STORAGE_KEY = 'pintia-practice-room:state:v1'
export const PRACTICE_STORAGE_LIMIT_BYTES = 4 * 1024 * 1024

export type StoredPracticeResponse = string | string[]

export type StoredPracticeSession = {
  activeQuestionKeys: string[]
  responses: Array<[string, StoredPracticeResponse]>
  submittedQuestionKeys: string[]
  visibleAnswerKeys: string[]
  isStudyMode: boolean
  position: number
  restoreOrderKeys: string[] | null
  previewMode: 'single' | 'all'
  selectedTypes: string[]
  requestedCount: number
}

export type StoredExamSession = {
  activeQuestionKeys: string[]
  responses: Array<[string, StoredPracticeResponse]>
  startedAt: number
  durationMinutes: number | null
  submittedAt: number | null
  position: number
}

export type StoredBankSnapshot = {
  key: string
  bank: QuestionBank
  answers: Array<[string, AnswerItem]>
  bankFileName: string
  answerFileName: string
  categories: Array<{ id: string; name: string }>
  isMerged: boolean
}

export type StoredPracticeState = {
  version: 1
  screen: 'library' | 'practice' | 'exam'
  activeBankKey: string | null
  sessions: Record<string, StoredPracticeSession>
  examSessions?: Record<string, StoredExamSession>
  importedBanks: StoredBankSnapshot[]
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export type SavePracticeStateResult = {
  status: 'saved' | 'partial' | 'failed'
  message: string
  bytes: number
  omittedBankKeys: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isStoredResponse(value: unknown): value is StoredPracticeResponse {
  return typeof value === 'string' || isStringArray(value)
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isStoredPracticeSession(value: unknown): value is StoredPracticeSession {
  if (!isRecord(value)) return false
  if (!isStringArray(value.activeQuestionKeys)) return false
  if (!Array.isArray(value.responses)) return false
  if (!value.responses.every((entry) =>
    Array.isArray(entry)
      && entry.length === 2
      && typeof entry[0] === 'string'
      && isStoredResponse(entry[1])
  )) return false
  if (!isStringArray(value.submittedQuestionKeys)) return false
  if (!isStringArray(value.visibleAnswerKeys)) return false
  if (typeof value.isStudyMode !== 'boolean') return false
  if (!isNonNegativeInteger(value.position)) return false
  if (value.restoreOrderKeys !== null && !isStringArray(value.restoreOrderKeys)) return false
  if (value.previewMode !== 'single' && value.previewMode !== 'all') return false
  if (!isStringArray(value.selectedTypes)) return false
  return typeof value.requestedCount === 'number' && Number.isFinite(value.requestedCount)
  && value.requestedCount >= 0
}

function isStoredExamSession(value: unknown): value is StoredExamSession {
  if (!isRecord(value)) return false
  if (!isStringArray(value.activeQuestionKeys)) return false
  if (!Array.isArray(value.responses)) return false
  if (!value.responses.every((entry) =>
    Array.isArray(entry)
      && entry.length === 2
      && typeof entry[0] === 'string'
      && isStoredResponse(entry[1])
  )) return false
  if (!isNonNegativeInteger(value.startedAt) || !isNonNegativeInteger(value.position)) return false
  if (value.durationMinutes !== null
    && (!isNonNegativeInteger(value.durationMinutes) || value.durationMinutes < 1)) return false
  return value.submittedAt === null || isNonNegativeInteger(value.submittedAt)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

function isNullableHttpsUrl(value: unknown): value is string | null {
  return value === null || isSafeHttpsUrl(value)
}

function isStoredQuestion(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (value.id !== null && typeof value.id !== 'string') return false
  if (typeof value.key !== 'string' || !value.key) return false
  if (!isFiniteNumber(value.number) || typeof value.type !== 'string' || !value.type.trim()) return false
  if (!isFiniteNumber(value.sourceNumber)) return false
  if (typeof value.text !== 'string') return false
  if (!isStringArray(value.options)) return false
  if (!isNonNegativeInteger(value.blankCount)) return false
  if (value.score !== null && !isFiniteNumber(value.score)) return false
  if (!Array.isArray(value.imageUrls) || !value.imageUrls.every(isSafeHttpsUrl)) return false
  return isNullableHttpsUrl(value.sourceUrl)
}

function isStoredQuestionBank(value: unknown): value is QuestionBank {
  if (!isRecord(value)) return false
  if (typeof value.title !== 'string' || !value.title.trim()) return false
  if (value.problemSetId !== null && typeof value.problemSetId !== 'string') return false
  if (!Array.isArray(value.questions) || !value.questions.every(isStoredQuestion)) return false
  return value.totalScore === null || isFiniteNumber(value.totalScore)
}

function isJsonValue(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isRecord(value) && Object.values(value).every(isJsonValue)
}

function isStoredAnswerItem(value: unknown): value is AnswerItem {
  if (!isRecord(value)) return false
  if (typeof value.problemId !== 'string' || !value.problemId) return false
  if (value.questionNumber !== null && !isFiniteNumber(value.questionNumber)) return false
  if (typeof value.type !== 'string' || !value.type.trim()) return false
  if (!isJsonValue(value.answer)) return false
  return value.problemStatus === undefined || typeof value.problemStatus === 'string'
}

function isStoredBankSnapshot(value: unknown): value is StoredBankSnapshot {
  if (!isRecord(value)) return false
  if (typeof value.key !== 'string' || !value.key.startsWith('bank-')) return false
  if (!isStoredQuestionBank(value.bank)) return false
  if (!Array.isArray(value.answers)) return false
  if (!value.answers.every((entry) =>
    Array.isArray(entry)
      && entry.length === 2
      && typeof entry[0] === 'string'
      && entry[0] === (isRecord(entry[1]) ? entry[1].problemId : null)
      && isStoredAnswerItem(entry[1])
  )) return false
  if (typeof value.bankFileName !== 'string' || typeof value.answerFileName !== 'string') return false
  if (!Array.isArray(value.categories) || !value.categories.every((category) =>
    isRecord(category) && typeof category.id === 'string' && typeof category.name === 'string'
  )) return false
  return typeof value.isMerged === 'boolean'
}

function isStoredPracticeState(value: unknown): value is StoredPracticeState {
  if (!isRecord(value) || value.version !== 1) return false
  if (value.screen !== 'library' && value.screen !== 'practice' && value.screen !== 'exam') return false
  if (value.activeBankKey !== null && typeof value.activeBankKey !== 'string') return false
  if (!isRecord(value.sessions)) return false
  if (!Object.values(value.sessions).every(isStoredPracticeSession)) return false
  if (value.examSessions !== undefined
    && (!isRecord(value.examSessions) || !Object.values(value.examSessions).every(isStoredExamSession))) {
    return false
  }
  return Array.isArray(value.importedBanks) && value.importedBanks.every(isStoredBankSnapshot)
}

function migrateStoredQuestion(value: unknown): unknown {
  if (!isRecord(value)) return value
  const migrated = { ...value }
  if (!('sourceNumber' in migrated) && isFiniteNumber(migrated.number)) {
    migrated.sourceNumber = migrated.number
  }
  if (!('sourceUrl' in migrated) && 'pintiaUrl' in migrated) {
    migrated.sourceUrl = migrated.pintiaUrl
    delete migrated.pintiaUrl
  }
  return migrated
}

function migrateStoredBankSnapshot(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.bank) || !Array.isArray(value.bank.questions)) {
    return value
  }
  return {
    ...value,
    bank: {
      ...value.bank,
      questions: value.bank.questions.map(migrateStoredQuestion)
    }
  }
}

function migrateStoredPracticeState(value: unknown): unknown {
  if (!isRecord(value) || !Array.isArray(value.importedBanks)) return value
  return {
    ...value,
    importedBanks: value.importedBanks.map(migrateStoredBankSnapshot)
  }
}

export function readStoredPracticeState(
  storage: StorageLike,
  key = PRACTICE_STORAGE_KEY
): StoredPracticeState | null {
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    const migrated = migrateStoredPracticeState(parsed)
    return isStoredPracticeState(migrated) ? migrated : null
  } catch {
    return null
  }
}

function serializedBytes(value: string): number {
  return new TextEncoder().encode(value).byteLength
}

function stateWithinLimit(state: StoredPracticeState, limitBytes: number): string | null {
  const serialized = JSON.stringify(state)
  return serializedBytes(serialized) <= limitBytes ? serialized : null
}

export function saveStoredPracticeState(
  storage: StorageLike,
  state: StoredPracticeState,
  limitBytes = PRACTICE_STORAGE_LIMIT_BYTES,
  key = PRACTICE_STORAGE_KEY
): SavePracticeStateResult {
  const baseState: StoredPracticeState = { ...state, importedBanks: [] }
  const baseSerialized = stateWithinLimit(baseState, limitBytes)
  if (!baseSerialized) {
    return {
      status: 'failed',
      message: '作答记录超过浏览器本地存储上限，最新修改尚未保存。',
      bytes: serializedBytes(JSON.stringify(baseState)),
      omittedBankKeys: state.importedBanks.map((bank) => bank.key)
    }
  }

  const orderedBanks = [...state.importedBanks].sort((left, right) =>
    Number(right.key === state.activeBankKey) - Number(left.key === state.activeBankKey)
  )
  const includedBanks: StoredBankSnapshot[] = []
  const omittedBankKeys: string[] = []
  for (const snapshot of orderedBanks) {
    const candidate = { ...baseState, importedBanks: [...includedBanks, snapshot] }
    if (stateWithinLimit(candidate, limitBytes)) includedBanks.push(snapshot)
    else omittedBankKeys.push(snapshot.key)
  }

  const finalState: StoredPracticeState = { ...baseState, importedBanks: includedBanks }
  const serialized = stateWithinLimit(finalState, limitBytes)
  if (!serialized) {
    return {
      status: 'failed',
      message: '作答记录超过浏览器本地存储上限，最新修改尚未保存。',
      bytes: serializedBytes(JSON.stringify(finalState)),
      omittedBankKeys
    }
  }

  try {
    storage.setItem(key, serialized)
  } catch {
    return {
      status: 'failed',
      message: '浏览器拒绝写入本地记录，可能是存储空间已满或禁用了站点存储。',
      bytes: serializedBytes(serialized),
      omittedBankKeys
    }
  }

  if (omittedBankKeys.length > 0) {
    return {
      status: 'partial',
      message: '作答已保存，但部分本地导入题库超过存储上限；刷新后需要重新导入这些题库。',
      bytes: serializedBytes(serialized),
      omittedBankKeys
    }
  }
  return {
    status: 'saved',
    message: '作答已保存在当前浏览器。',
    bytes: serializedBytes(serialized),
    omittedBankKeys: []
  }
}
