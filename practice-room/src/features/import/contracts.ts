import type {
  AnswerItem,
  AnswerSourceKind,
  AnswerStatus,
  JsonValue,
  PracticeQuestion,
  QuestionBank,
  QuestionCategory,
  QuestionLanguage,
  QuestionType
} from '../common/practice-data.ts'

export type GeneralParsedBank = {
  bank: QuestionBank
  answers: AnswerItem[]
}

const questionTypes = new Set<string>([
  'single-choice',
  'multiple-choice',
  'true-false',
  'fill-in-the-blank',
  'programming-fill-in-the-blank',
  'programming',
  'sql-programming',
  'code-completion',
  'subjective'
])

const answerStatuses = new Set<string>([
  'accepted',
  'partially-correct',
  'wrong',
  'submitted',
  'not-answered',
  'pending'
])

const sourceKinds = new Set<string>(['standard', 'user', 'mixed', 'unknown'])
const languages = new Set<string>([
  'cpp',
  'java',
  'python',
  'javascript',
  'typescript',
  'sql',
  'html',
  'css',
  'json'
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isQuestionType(value: unknown): value is QuestionType {
  return typeof value === 'string' && questionTypes.has(value)
}

function isAnswerStatus(value: unknown): value is AnswerStatus {
  return typeof value === 'string' && answerStatuses.has(value)
}

function isSourceKind(value: unknown): value is AnswerSourceKind {
  return typeof value === 'string' && sourceKinds.has(value)
}

function isQuestionLanguage(value: unknown): value is QuestionLanguage {
  return typeof value === 'string' && languages.has(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isRecord(value) && Object.values(value).every(isJsonValue)
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
}

function parseCategories(value: unknown): QuestionCategory[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('categories 必须是数组。')
  const seenIds = new Set<string>()
  return value.map((category, index) => {
    if (!isRecord(category)) throw new Error(`categories[${index}] 必须是对象。`)
    const id = nonEmptyString(category.id)
    const name = nonEmptyString(category.name)
    if (!id) throw new Error(`categories[${index}].id 必须是非空字符串。`)
    if (!name) throw new Error(`categories[${index}].name 必须是非空字符串。`)
    if (seenIds.has(id)) throw new Error(`分类 id 重复：${id}`)
    seenIds.add(id)
    return { id, name }
  })
}

function parseQuestion(
  value: unknown,
  index: number,
  fallbackSourceUrl: string | null
): PracticeQuestion {
  if (!isRecord(value)) throw new Error(`questions[${index}] 必须是对象。`)
  const id = nonEmptyString(value.id)
  if (!id) throw new Error(`questions[${index}].id 必须是非空字符串。`)
  if (!isQuestionType(value.type)) {
    throw new Error(`questions[${index}].type 不受支持：${String(value.type)}`)
  }
  const type = value.type

  if (value.prompt !== undefined && typeof value.prompt !== 'string') {
    throw new Error(`questions[${index}].prompt 必须是字符串。`)
  }
  const prompt = typeof value.prompt === 'string' ? value.prompt : ''

  const images = value.images === undefined ? [] : value.images
  if (!Array.isArray(images)) throw new Error(`questions[${index}].images 必须是数组。`)
  const imageUrls = images.map((image, imageIndex) => {
    if (!isRecord(image)) throw new Error(`questions[${index}].images[${imageIndex}] 必须是对象。`)
    const url = safeHttpsUrl(image.url)
    if (!url) throw new Error(`questions[${index}].images[${imageIndex}].url 必须是无凭据的 HTTPS URL。`)
    if (image.alt !== undefined && typeof image.alt !== 'string') {
      throw new Error(`questions[${index}].images[${imageIndex}].alt 必须是字符串。`)
    }
    return url
  })
  if (!prompt.trim() && imageUrls.length === 0) {
    throw new Error(`questions[${index}] 缺少题干或图片。`)
  }

  let options: string[] = []
  if (type === 'single-choice' || type === 'multiple-choice') {
    if (!Array.isArray(value.options)
      || value.options.length < 2
      || !value.options.every((option) => typeof option === 'string')) {
      throw new Error(`questions[${index}].options 必须是至少两个字符串的数组。`)
    }
    options = value.options
  }

  const number = value.number === undefined ? index + 1 : positiveInteger(value.number)
  if (number === null) throw new Error(`questions[${index}].number 必须是正整数。`)
  const sourceNumber = value.sourceNumber === undefined ? number : positiveInteger(value.sourceNumber)
  if (sourceNumber === null) throw new Error(`questions[${index}].sourceNumber 必须是正整数。`)

  const score = value.score === undefined ? null : nonNegativeNumber(value.score)
  if (value.score !== undefined && score === null) {
    throw new Error(`questions[${index}].score 必须是非负数。`)
  }

  let sourceUrl = fallbackSourceUrl
  if (value.sourceUrl !== undefined) {
    sourceUrl = safeHttpsUrl(value.sourceUrl)
    if (!sourceUrl) throw new Error(`questions[${index}].sourceUrl 必须是无凭据的 HTTPS URL。`)
  }

  let blankCount = 0
  if (type === 'fill-in-the-blank' || type === 'programming-fill-in-the-blank') {
    blankCount = positiveInteger(value.blankCount) ?? 0
    if (!blankCount) throw new Error(`questions[${index}].blankCount 必须是正整数。`)
    const markerCount = [...prompt.matchAll(/\{\{blank\}\}/g)].length
    if (markerCount !== blankCount) {
      throw new Error(`questions[${index}] 的 blankCount 与 {{blank}} 数量不一致。`)
    }
  }

  let language: QuestionLanguage | null = null
  if (type === 'programming' || type === 'sql-programming' || type === 'code-completion') {
    if (value.language !== undefined) {
      if (!isQuestionLanguage(value.language)) {
        throw new Error(`questions[${index}].language 不受支持。`)
      }
      language = value.language
    }
  }

  let blankIndex = 0
  const text = prompt.replace(/\{\{blank\}\}/g, () => `\uE000${blankIndex++}\uE001`)
  const normalizedBlankCount = type === 'fill-in-the-blank' || type === 'programming-fill-in-the-blank'
    ? blankCount
    : 0

  return {
    id,
    key: `question-${index + 1}`,
    number,
    sourceNumber,
    type,
    text,
    options,
    blankCount: normalizedBlankCount,
    score,
    imageUrls,
    sourceUrl,
    language
  }
}

function parseAnswer(value: unknown, index: number): AnswerItem {
  if (!isRecord(value)) throw new Error(`answers[${index}] 必须是对象。`)
  const questionId = nonEmptyString(value.questionId)
  if (!questionId) throw new Error(`answers[${index}].questionId 必须是非空字符串。`)
  if (!Object.prototype.hasOwnProperty.call(value, 'answer') || !isJsonValue(value.answer)) {
    throw new Error(`answers[${index}].answer 必须是合法 JSON 值。`)
  }
  if (value.status !== undefined && !isAnswerStatus(value.status)) {
    throw new Error(`answers[${index}].status 不受支持：${String(value.status)}`)
  }
  if (value.sourceKind !== undefined && !isSourceKind(value.sourceKind)) {
    throw new Error(`answers[${index}].sourceKind 不受支持：${String(value.sourceKind)}`)
  }

  return {
    questionId,
    answer: value.answer,
    sourceKind: value.sourceKind ?? 'unknown',
    ...(value.status !== undefined ? { status: value.status } : {})
  }
}

function parseAnswerArray(value: unknown): AnswerItem[] {
  if (!Array.isArray(value)) throw new Error('answers 必须是数组。')
  const seenIds = new Set<string>()
  return value.map((answer, index) => {
    const parsed = parseAnswer(answer, index)
    if (seenIds.has(parsed.questionId)) throw new Error(`答案 questionId 重复：${parsed.questionId}`)
    seenIds.add(parsed.questionId)
    return parsed
  })
}

function validateAnswerForQuestion(answer: AnswerItem, question: PracticeQuestion): void {
  const label = `题目 ${question.id}`
  const value = answer.answer
  if (question.type === 'single-choice' && (typeof value !== 'string' || !value.trim())) {
    throw new Error(`${label} 的单选答案必须是非空字符串。`)
  }
  if (question.type === 'multiple-choice'
    && (!Array.isArray(value)
      || !value.every((item) => typeof item === 'string')
      || new Set(value).size !== value.length)) {
    throw new Error(`${label} 的多选答案必须是无重复字符串数组。`)
  }
  if (question.type === 'true-false' && typeof value !== 'boolean') {
    throw new Error(`${label} 的判断答案必须是布尔值。`)
  }
  if ((question.type === 'fill-in-the-blank' || question.type === 'programming-fill-in-the-blank')
    && (!Array.isArray(value)
      || value.length !== question.blankCount
      || !value.every((item) => typeof item === 'string'))) {
    throw new Error(`${label} 的填空答案长度必须等于 blankCount。`)
  }
  if ((question.type === 'programming'
    || question.type === 'sql-programming'
    || question.type === 'code-completion')
    && (typeof value !== 'string' || !value.trim())) {
    throw new Error(`${label} 的代码答案必须是非空字符串。`)
  }
  if (question.type === 'subjective' && typeof value !== 'string') {
    throw new Error(`${label} 的主观题答案必须是字符串。`)
  }
}

export function validateGeneralAnswers(
  answers: readonly AnswerItem[],
  questions: readonly PracticeQuestion[]
): void {
  const questionsById = new Map(questions.map((question) => [question.id, question]))
  for (const answer of answers) {
    const question = questionsById.get(answer.questionId)
    if (!question) throw new Error(`答案 questionId 不匹配题库：${answer.questionId}`)
    validateAnswerForQuestion(answer, question)
  }
}

function checkGeneralHeader(input: Record<string, unknown>, kind: 'question-bank' | 'answers'): void {
  if (input.schemaVersion !== 1) throw new Error('schemaVersion 必须是整数 1。')
  if (input.kind !== kind) throw new Error(`kind 必须是 ${kind}。`)
}

export function parseGeneralQuestionBank(input: unknown): GeneralParsedBank {
  if (!isRecord(input)) throw new Error('通用题库必须是 JSON 对象。')
  checkGeneralHeader(input, 'question-bank')
  const title = nonEmptyString(input.title)
  if (!title) throw new Error('通用题库 title 必须是非空字符串。')
  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('通用题库 questions 必须是非空数组。')
  }
  const sourceUrl = input.sourceUrl === undefined ? null : safeHttpsUrl(input.sourceUrl)
  if (input.sourceUrl !== undefined && !sourceUrl) {
    throw new Error('通用题库 sourceUrl 必须是无凭据的 HTTPS URL。')
  }
  const providedTotalScore = input.totalScore === undefined
    ? null
    : nonNegativeNumber(input.totalScore)
  if (input.totalScore !== undefined && providedTotalScore === null) {
    throw new Error('通用题库 totalScore 必须是非负数。')
  }

  const seenIds = new Set<string>()
  const questions = input.questions.map((question, index) => {
    const parsed = parseQuestion(question, index, sourceUrl)
    if (seenIds.has(parsed.id)) throw new Error(`题目 id 重复：${parsed.id}`)
    seenIds.add(parsed.id)
    return parsed
  })
  const totalScore = input.totalScore === undefined
    ? questions.every((question) => question.score !== null)
      ? questions.reduce((sum, question) => sum + (question.score ?? 0), 0)
      : null
    : providedTotalScore

  const answers = input.answers === undefined ? [] : parseAnswerArray(input.answers)
  validateGeneralAnswers(answers, questions)

  return {
    bank: {
      title,
      questions,
      totalScore,
      categories: parseCategories(input.categories)
    },
    answers
  }
}

export function parseGeneralAnswers(input: unknown): AnswerItem[] {
  if (!isRecord(input)) throw new Error('通用答案必须是 JSON 对象。')
  checkGeneralHeader(input, 'answers')
  return parseAnswerArray(input.answers)
}
