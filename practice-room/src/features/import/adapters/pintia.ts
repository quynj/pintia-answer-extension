import type {
  AnswerItem,
  AnswerStatus,
  JsonValue,
  PracticeQuestion,
  QuestionBank,
  QuestionType
} from '../../common/practice-data.ts'

export type PintiaParsedBank = {
  bank: QuestionBank
  problemSetId: string | null
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function parseId(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isRecord(value) && Object.values(value).every(isJsonValue)
}

function mapPintiaType(value: string): QuestionType {
  const types: Record<string, QuestionType> = {
    SINGLE_CHOICE: 'single-choice',
    MULTIPLE_CHOICE: 'single-choice',
    MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER: 'multiple-choice',
    TRUE_OR_FALSE: 'true-false',
    TRUE_FALSE: 'true-false',
    FILL_IN_THE_BLANK: 'fill-in-the-blank',
    FILL_IN_THE_BLANK_FOR_PROGRAMMING: 'programming-fill-in-the-blank',
    PROGRAMMING: 'programming',
    SQL_PROGRAMMING: 'sql-programming',
    CODE_COMPLETION: 'code-completion',
    SUBJECTIVE: 'subjective'
  }
  const type = types[value]
  if (!type) throw new Error(`不支持的旧 Pintia题型：${value}`)
  return type
}

function mapPintiaStatus(value: string): { status: AnswerStatus; rawStatus?: string } {
  const statuses: Record<string, AnswerStatus> = {
    PROBLEM_ACCEPTED: 'accepted',
    PROBLEM_PARTIALLY_CORRECT: 'partially-correct',
    PROBLEM_WRONG_ANSWER: 'wrong',
    PROBLEM_SUBMITTED: 'submitted',
    PROBLEM_NOT_ANSWERED: 'not-answered',
    PROBLEM_NO_ANSWER: 'not-answered',
    PROBLEM_PENDING: 'pending'
  }
  const status = statuses[value]
  return status ? { status } : { status: 'unknown', rawStatus: value }
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripTemplatePrefix(text: string): string {
  return text.replace(
    /^(?:这是一个SQL编程题模板|这是一个函数题模板，这里写题目要求|这是程序填空题模板|这是一个编程题模板|这是一个多文件编程题的样例|这是一个完型题模板|这是一个图形化编程题模板|这是一个主观题模板|这是一道完型题模板|这是一道填空题模板)[。.!！，,]?\s*/u,
    ''
  ).trim()
}

function isTemplateStem(text: string): boolean {
  return /^(?:这是一个(?:(?:单选|多选|判断)题的样例)|这是一道(?:单选题|多选题|判断题)的样例)/u.test(text)
    || /^(?:选中后点击添加填空[。.!！]*|在这里填写题目要求[，,]\s*例如[：:]\s*本题目要求打印[“"']?Hello World![”"']?[。.!！…]*|例如[：:]\s*本题要求实现一个函数，可统计任一整数中某个位数出现的次数[。.!！…]*|请在这里写题目描述[。.!！…]*|请在这里写题目描述[。.!！…]*例如[：:]\s*本题目要求(?:读入2个整数A和B，然后输出它们的和|编写SQL语句，检索出 Student 表中 id > 50 的记录)[。.!！…]*)$/u.test(text)
}

function cleanTemplateCandidate(text: string): string | null {
  const cleaned = stripTemplatePrefix(text)
  return cleaned && !isTemplateStem(cleaned) ? cleaned : null
}

function questionStem(value: Record<string, unknown>): { text: string; fromContent: boolean } {
  const content = nonEmptyString(value.content)?.trim() ?? ''
  const apiData = isRecord(value.apiData) ? value.apiData : null
  const description = nonEmptyString(apiData?.description)?.trim() ?? ''
  const prompt = nonEmptyString(value.prompt)?.trim() ?? ''
  const title = nonEmptyString(value.title)?.trim() ?? ''
  const sqlTemplatePrefix = /^这是一个SQL编程题模板[。.]?\s*/u

  if (content && sqlTemplatePrefix.test(content)) {
    const body = cleanTemplateCandidate(content.replace(sqlTemplatePrefix, ''))
    if (body) return { text: body, fromContent: true }
  }

  for (const [text, fromContent] of [[content, true], [description, false], [prompt, false]] as const) {
    if (text && fromContent && sqlTemplatePrefix.test(text)) continue
    const cleaned = text ? cleanTemplateCandidate(text) : null
    if (cleaned) return { text: cleaned, fromContent }
  }
  return { text: stripTemplatePrefix(title) || title, fromContent: false }
}

function inlineOptionsStart(text: string, options: string[]): number | null {
  if (options.length === 0) return null
  const firstOption = new RegExp(`(?:^|\\s)A[.．、)]\\s*${escapeRegExp(options[0])}`, 'u').exec(text)
  if (!firstOption || firstOption.index === undefined) return null

  let cursor = firstOption.index + firstOption[0].length
  for (let index = 1; index < options.length; index += 1) {
    const label = String.fromCharCode(65 + index)
    const nextOption = new RegExp(
      `\\s+${label}[.．、)]\\s*${escapeRegExp(options[index])}`,
      'u'
    ).exec(text.slice(cursor))
    if (!nextOption || nextOption.index === undefined) return null
    cursor += nextOption.index + nextOption[0].length
  }
  return firstOption.index
}

function safeImageUrls(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((image) => {
    if (!isRecord(image) || typeof image.url !== 'string') return []
    return isHttpsUrl(image.url) ? [image.url] : []
  })
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function hasSafeMarkdownImage(text: string): boolean {
  return [...text.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].some((match) => isHttpsUrl(match[1]))
}

function inlineImageSources(text: string, value: unknown): { text: string; hasImages: boolean } {
  if (!Array.isArray(value)) {
    const normalizedText = text.replace(/(!\[[^\]]*\]\()~\/([^)]+)(\))/g, '$1https://images.ptausercontent.com/$2$3')
    return { text: normalizedText, hasImages: hasSafeMarkdownImage(normalizedText) }
  }

  const imageEntries = value.flatMap((image) => {
    if (!isRecord(image) || typeof image.url !== 'string') return []
    if (!isHttpsUrl(image.url)) return []
    return [{
      url: image.url,
      markdownPath: typeof image.markdownPath === 'string' ? image.markdownPath : null
    }]
  })

  const normalizedText = text.replace(/!\[([^\]]*)\]\(([^)\s]+)([^)]*)\)/g, (image, alt, source, suffix) => {
    const resolved = imageEntries.find((entry) => entry.markdownPath === source || entry.url === source)
    const imageUrl = resolved?.url
      ?? (source.startsWith('~/') ? `https://images.ptausercontent.com/${source.slice(2)}` : null)
    return imageUrl ? `![${alt}](${imageUrl}${suffix})` : image
  })
  return {
    text: normalizedText,
    hasImages: hasSafeMarkdownImage(normalizedText)
  }
}

function findUniqueContextPosition(source: string, target: string, index: number, before: boolean): number | null {
  const maxLength = before ? index : source.length - index
  for (let length = Math.min(64, maxLength); length > 0; length -= 1) {
    const context = before ? source.slice(index - length, index) : source.slice(index, index + length)
    const matchIndex = target.indexOf(context)
    if (matchIndex === -1 || target.indexOf(context, matchIndex + 1) !== -1) continue
    return before ? matchIndex + length : matchIndex
  }
  return null
}

function mapTextPosition(source: string, target: string, index: number): number | null {
  if (source === target) return index

  const before = findUniqueContextPosition(source, target, index, true)
  const after = findUniqueContextPosition(source, target, index, false)
  if (before !== null && after !== null && before <= after) return before
  if (index === 0) return after
  if (index === source.length) return before
  return null
}

function inlineBlankPositions(value: unknown, targetText: string): number[] {
  if (!isRecord(value)) return []
  const apiData = isRecord(value.apiData) ? value.apiData : null
  const problemConfig = isRecord(apiData?.problemConfig)
    ? apiData.problemConfig
    : isRecord(value.problemConfig)
      ? value.problemConfig
      : null
  const fillInConfig = [
    problemConfig?.fillInTheBlankProblemConfig,
    problemConfig?.fillInTheBlankForProgrammingProblemConfig
  ].find(isRecord)
  if (!Array.isArray(fillInConfig?.blanks)) return []

  const positionSource = nonEmptyString(apiData?.description) ?? targetText
  return fillInConfig.blanks.flatMap((blank) => {
    if (!isRecord(blank) || typeof blank.index !== 'number'
      || !Number.isInteger(blank.index) || blank.index < 0 || blank.index > positionSource.length) {
      return []
    }
    const position = mapTextPosition(positionSource, targetText, blank.index)
    return position === null ? [] : [position]
  })
}

function insertInlineBlankMarkers(text: string, positions: number[]): string {
  let result = ''
  let cursor = 0
  for (const [index, position] of [...positions].sort((left, right) => left - right).entries()) {
    result += `${text.slice(cursor, position)}\uE000${index}\uE001`
    cursor = position + (/^_{3,}/.exec(text.slice(position))?.[0].length ?? 0)
  }
  return result + text.slice(cursor)
}

function sourceQuestionSetUrl(source: unknown, problemSetId: string | null): string | null {
  const explicitSource = typeof source === 'string' && source.trim() ? source : null
  let url: URL
  try {
    url = new URL(explicitSource
      ?? `https://pintia.cn/problem-sets/${encodeURIComponent(problemSetId ?? '')}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null

  const hostname = url.hostname.toLowerCase()
  if (hostname === 'pintia.cn' || hostname === 'www.pintia.cn') {
    const sourceSetId = /^\/problem-sets\/([^/]+)(?:\/problems\/[^/]+)?\/?$/.exec(url.pathname)?.[1]
    const setId = problemSetId?.trim() || sourceSetId || null
    if (!setId || (sourceSetId && sourceSetId !== setId)) return null
    return `https://${hostname}/problem-sets/${encodeURIComponent(setId)}`
  }

  return explicitSource ? url.href : null
}

export function parsePintiaQuestionBank(input: unknown): PintiaParsedBank {
  if (!isRecord(input)) throw new Error('题库必须是 JSON 对象。')
  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('题库中没有可练习的 questions 数组。')
  }
  if (input.problemSetId !== undefined && input.problemSetId !== null && typeof input.problemSetId !== 'string') {
    throw new Error('题库 problemSetId 必须是字符串或 null。')
  }

  const questions = input.questions.map((value, index): PracticeQuestion => {
    if (!isRecord(value) || typeof value.type !== 'string' || !value.type.trim()) {
      throw new Error(`第 ${index + 1} 道题缺少有效题型。`)
    }
    const type = mapPintiaType(value.type)
    const options = Array.isArray(value.options)
      ? value.options.filter((option): option is string => typeof option === 'string')
      : []
    const stem = questionStem(value)
    let text = stem.text
    const rawContent = nonEmptyString(value.content) ?? ''
    const isFillBlank = type === 'fill-in-the-blank' || type === 'programming-fill-in-the-blank'
    const isProgrammingFillBlank = type === 'programming-fill-in-the-blank'
    const blankPositions = isFillBlank
      ? inlineBlankPositions(value, rawContent)
      : []
    const visibleBlankCount = [...text.matchAll(/[【[]填空\d+[】\]]/gu)].length
    const explicitBlankCount = [...text.matchAll(/@\[\]\((\d+)\)/g)]
      .reduce((count, match) => count + Number(match[1]), 0)
    const programmingBlankMarkers = isProgrammingFillBlank
      ? [...text.matchAll(/@@\s*\[\s*\]\s*\(\s*\d+\s*\)/g)]
      : []
    let blankCount = programmingBlankMarkers.length
      || visibleBlankCount
      || blankPositions.length
      || explicitBlankCount
      || (text.match(/_{2,}/g) ?? []).length
    if (programmingBlankMarkers.length > 0) {
      let blankIndex = 0
      text = text.replace(/@@\s*\[\s*\]\s*\(\s*\d+\s*\)/g, () => `\uE000${blankIndex++}\uE001`)
      blankCount = programmingBlankMarkers.length
    } else if (visibleBlankCount > 0) {
      let blankIndex = 0
      text = text.replace(/[【[]填空\d+[】\]]/gu, () => `\uE000${blankIndex++}\uE001`)
    } else if (blankPositions.length > 0 && stem.fromContent) {
      text = insertInlineBlankMarkers(rawContent, blankPositions)
      blankCount = blankPositions.length
    }
    text = stripTemplatePrefix(text)
    text = text.replace(/@@?\s*\[\s*\]\s*\(\s*\d+\s*\)/g, '')
    if (type === 'fill-in-the-blank' || type === 'programming-fill-in-the-blank') {
      const withoutBlankHint = text.replace(
        /(?:\r?\n\s*)*填空位置[：:]\s*(?:_{2,}(?:\s*[、,，/]\s*_{2,})*)\s*$/u,
        ''
      )
      if (withoutBlankHint.trim()) text = withoutBlankHint
    }
    text = text
      .replace(/<br\s*\/?>/giu, '\n')
      .replace(/&nbsp;/giu, ' ')
      .replace(/\u00a0/g, ' ')
      .replace(/\\(_{2,})\\_/g, '$1')
    if (isProgrammingFillBlank) {
      let blankIndex = [...text.matchAll(/\uE000\d+\uE001/g)].length
      text = text.replace(/_{3,}/g, () => `\uE000${blankIndex++}\uE001`)
      let renderedBlankIndex = 0
      text = text.replace(/\uE000\d+\uE001/g, () => `\uE000${renderedBlankIndex++}\uE001`)
      blankCount = Math.max(blankCount, renderedBlankIndex)
    }
    if (type === 'fill-in-the-blank' && !text.includes('\uE000')) {
      const underlineCount = [...text.matchAll(/_{3,}/g)].length
      if (underlineCount > 0 && underlineCount === blankCount) {
        let blankIndex = 0
        text = text.replace(/_{3,}/g, () => `\uE000${blankIndex++}\uE001`)
      }
    }
    if (type === 'sql-programming') {
      text = text.split('\n').filter((line) =>
        !/^\s*(?:请在这里写定义表结构的SQL语句|请在这里给出输出样例)[。.]?\s*$/u.test(line)
      ).join('\n')
    }
    const choicesStart = inlineOptionsStart(text, options)
    if (choicesStart !== null) text = text.slice(0, choicesStart).trimEnd()
    const inlineImages = inlineImageSources(text, value.images)
    text = inlineImages.text
    const imageUrls = inlineImages.hasImages ? [] : safeImageUrls(value.images)
    if (!text && imageUrls.length === 0) throw new Error(`第 ${index + 1} 道题缺少题干或图片。`)

    const number = typeof value.number === 'number' && Number.isFinite(value.number)
      ? value.number
      : typeof value.questionNumber === 'number' && Number.isFinite(value.questionNumber)
        ? value.questionNumber
        : index + 1
    const score = typeof value.score === 'number' && Number.isFinite(value.score) && value.score >= 0
      ? value.score
      : null
    const apiData = isRecord(value.apiData) ? value.apiData : null
    const questionProblemSetId = parseId(apiData?.problemSetId) ?? parseId(input.problemSetId)

    const id = parseId(value.id) ?? parseId(value.problemId) ?? ''
    return {
      id,
      key: `question-${index + 1}`,
      number,
      sourceNumber: number,
      type,
      text,
      options,
      blankCount,
      score,
      imageUrls,
      sourceUrl: sourceQuestionSetUrl(input.source, questionProblemSetId),
      language: type === 'sql-programming' ? 'sql' : null
    }
  })

  let summaryScore: number | null = null
  if (isRecord(input.summaries)) {
    const scores = Object.values(input.summaries)
      .filter(isRecord)
      .map((summary) => summary.totalScore)
      .filter((score): score is number => typeof score === 'number' && Number.isFinite(score) && score >= 0)
    if (scores.length > 0) summaryScore = scores.reduce((sum, score) => sum + score, 0)
  }

  const questionScores = questions.map((question) => question.score)
  const totalScore = summaryScore
    ?? (questionScores.every((score): score is number => score !== null)
      ? questionScores.reduce((sum, score) => sum + score, 0)
      : null)

  return {
    bank: {
      title: nonEmptyString(input.title) ?? nonEmptyString(input.problemSetName) ?? '未命名题库',
      questions,
      totalScore,
      categories: []
    },
    problemSetId: typeof input.problemSetId === 'string' ? input.problemSetId : null
  }
}

export function parsePintiaAnswerFile(
  input: unknown,
  expectedProblemSetId: string | null
): { answers: Map<string, AnswerItem>; problemSetId: string | null } {
  if (!isRecord(input)) throw new Error('答案必须是 JSON 对象。')
  const problemSetId = input.problemSetId
  if (problemSetId !== null && typeof problemSetId !== 'string') {
    throw new Error('答案 problemSetId 必须是字符串或 null。')
  }
  if (expectedProblemSetId && problemSetId && expectedProblemSetId !== problemSetId) {
    throw new Error('答案中的 problemSetId 与当前题集不匹配。')
  }
  if (!Array.isArray(input.answers)) throw new Error('answers 必须是数组。')

  const seenIds = new Set<string>()
  const answers = input.answers.map((value, index): AnswerItem => {
    if (!isRecord(value)) throw new Error(`answers[${index}] 必须是对象。`)
    const problemId = value.problemId
    const questionNumber = value.questionNumber
    const rawType = value.type
    const answer = value.answer
    if (typeof problemId !== 'string' || !problemId.trim()) {
      throw new Error(`answers[${index}].problemId 必须是非空字符串。`)
    }
    if (seenIds.has(problemId)) throw new Error(`problemId 重复：${problemId}`)
    seenIds.add(problemId)
    if (questionNumber !== null && typeof questionNumber !== 'number') {
      throw new Error(`answers[${index}].questionNumber 必须是数字或 null。`)
    }
    if (typeof rawType !== 'string' || !rawType) {
      throw new Error(`answers[${index}].type 必须是非空字符串。`)
    }
    const type = mapPintiaType(rawType)
    if (!Object.prototype.hasOwnProperty.call(value, 'answer') || !isJsonValue(answer)) {
      throw new Error(`answers[${index}].answer 必须是合法 JSON 值。`)
    }
    if (value.problemStatus !== undefined && typeof value.problemStatus !== 'string') {
      throw new Error(`answers[${index}].problemStatus 必须是字符串。`)
    }

    const label = questionNumber ?? index + 1
    if (type === 'single-choice' && (typeof answer !== 'string' || !answer)) {
      throw new Error(`题目 ${label} 的单选答案必须是非空字符串。`)
    }
    if (type === 'multiple-choice'
      && (!stringArray(answer) || new Set(answer).size !== answer.length)) {
      throw new Error(`题目 ${label} 的多选答案必须是无重复字符串数组。`)
    }
    if (type === 'true-false' && typeof answer !== 'boolean') {
      throw new Error(`题目 ${label} 的判断答案必须是布尔值。`)
    }
    if ((type === 'fill-in-the-blank' || type === 'programming-fill-in-the-blank') && !stringArray(answer)) {
      throw new Error(`题目 ${label} 的填空答案必须是字符串数组。`)
    }
    if ((type === 'programming' || type === 'sql-programming' || type === 'code-completion')
      && (typeof answer !== 'string' || !answer.trim())) {
      throw new Error(`题目 ${label} 的编程答案必须是非空字符串。`)
    }
    if (type === 'subjective' && typeof answer !== 'string') {
      throw new Error(`题目 ${label} 的主观题答案必须是字符串。`)
    }

    const status = value.problemStatus === undefined
      ? null
      : typeof value.problemStatus === 'string'
        ? mapPintiaStatus(value.problemStatus)
        : null
    return {
      questionId: problemId,
      answer,
      sourceKind: 'unknown',
      ...(status ? { status: status.status, ...(status.rawStatus ? { rawStatus: status.rawStatus } : {}) } : {})
    }
  })

  return {
    answers: new Map(answers.map((answer) => [answer.questionId, answer])),
    problemSetId: typeof input.problemSetId === 'string' ? input.problemSetId : null
  }
}
