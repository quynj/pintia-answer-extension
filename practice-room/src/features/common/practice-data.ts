export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export type QuestionType =
  | 'single-choice'
  | 'multiple-choice'
  | 'true-false'
  | 'fill-in-the-blank'
  | 'programming-fill-in-the-blank'
  | 'programming'
  | 'sql-programming'
  | 'code-completion'
  | 'subjective'

export type QuestionLanguage =
  | 'cpp'
  | 'java'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'sql'
  | 'html'
  | 'css'
  | 'json'

export type AnswerStatus =
  | 'accepted'
  | 'partially-correct'
  | 'wrong'
  | 'submitted'
  | 'not-answered'
  | 'pending'
  | 'unknown'

export type AnswerSourceKind = 'standard' | 'user' | 'mixed' | 'unknown'

export type QuestionCategory = {
  id: string
  name: string
}

export interface PracticeQuestion {
  id: string
  key: string
  number: number
  sourceNumber: number
  type: QuestionType
  text: string
  options: string[]
  blankCount: number
  score: number | null
  imageUrls: string[]
  sourceUrl: string | null
  language: QuestionLanguage | null
}

export interface QuestionBank {
  title: string
  questions: PracticeQuestion[]
  totalScore: number | null
  categories: QuestionCategory[]
}

export interface AnswerItem {
  questionId: string
  answer: JsonValue
  status?: AnswerStatus
  sourceKind: AnswerSourceKind
  rawStatus?: string
}

export interface MergedQuestionBank {
  bank: QuestionBank
  answers: Map<string, AnswerItem>
  duplicateCount: number
}

function mergedBankTitle(sources: readonly { bank: QuestionBank }[]): string {
  const titles = sources
    .map((source) => source.bank.title.trim())
    .filter(Boolean)
  if (titles.length === 0) return '未命名合并题集'
  if (titles.length <= 2) return titles.join(' + ')
  return `${titles[0]} 等 ${titles.length} 套`
}

export function mergeQuestionBanks(
  sources: readonly { bank: QuestionBank; answers: ReadonlyMap<string, AnswerItem> }[]
): MergedQuestionBank {
  if (sources.length < 2) throw new Error('至少选择两个题库才能合并。')

  const questions: PracticeQuestion[] = []
  const seenIds = new Set<string>()
  const answers = new Map<string, AnswerItem>()
  let duplicateCount = 0

  for (const [sourceIndex, source] of sources.entries()) {
    for (const [questionIndex, question] of source.bank.questions.entries()) {
      if (question.id && seenIds.has(question.id)) {
        duplicateCount += 1
      } else {
        questions.push({
          ...question,
          number: questions.length + 1,
          key: `merged-${sourceIndex}-${questionIndex}`
        })
        if (question.id) seenIds.add(question.id)
      }

      if (!answers.has(question.id)) {
        const answer = source.answers.get(question.id)
        if (answer) answers.set(question.id, answer)
      }
    }
  }

  const totalScore = questions.every((question) => question.score !== null)
    ? questions.reduce((sum, question) => sum + (question.score ?? 0), 0)
    : null

  return {
    bank: {
      title: mergedBankTitle(sources),
      questions,
      totalScore,
      categories: []
    },
    answers,
    duplicateCount
  }
}

export function shuffleQuestions<T>(questions: readonly T[], random: () => number = Math.random): T[] {
  const shuffled = [...questions]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }
  return shuffled
}

export function randomQuestionSet<T>(
  questions: readonly T[],
  count: number,
  random: () => number = Math.random
): T[] {
  const limit = Number.isFinite(count) ? Math.max(0, Math.min(Math.floor(count), questions.length)) : 0
  return shuffleQuestions(questions, random).slice(0, limit)
}
