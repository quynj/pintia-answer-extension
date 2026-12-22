import type { AnswerItem, PracticeQuestion } from '../common/practice-data.ts'
import type { PracticeResponse } from '../practice/types.ts'
import type { ExamEvaluationStatus } from './types.ts'

const manualTypes = new Set([
  'programming',
  'sql-programming',
  'code-completion',
  'subjective',
  'programming-fill-in-the-blank'
])

export function hasExamResponse(response: PracticeResponse | null | undefined): boolean {
  if (typeof response === 'string') return response.trim().length > 0
  return Array.isArray(response) && response.some((item) => item.trim().length > 0)
}

export function evaluateExamQuestion(
  question: PracticeQuestion,
  response: PracticeResponse | null,
  answer: AnswerItem | null
): ExamEvaluationStatus {
  if (!hasExamResponse(response) || response === null) return 'unanswered'
  if (manualTypes.has(question.type)) return 'manual'

  const expected = answer?.answer
  const status = answer?.status
  if (status !== 'accepted'
    && status !== 'partially-correct'
    && status !== 'wrong') {
    return 'unjudged'
  }

  const matches = responseMatches(question, response, expected)
  if (status === 'accepted') {
    if (matches === true) return 'correct'
    if (matches === false && supportsDefinitiveMismatch(question.type)) return 'wrong'
    return 'unjudged'
  }
  if (status === 'partially-correct') {
    return matches === true ? 'partial' : 'unjudged'
  }
  return matches === true ? 'wrong' : 'unjudged'
}

function supportsDefinitiveMismatch(type: string): boolean {
  return type === 'single-choice'
    || type === 'multiple-choice'
    || type === 'true-false'
}

function responseMatches(
  question: PracticeQuestion,
  response: PracticeResponse,
  expected: unknown
): boolean | null {
  if (question.type === 'true-false') {
    return typeof response === 'string' && typeof expected === 'boolean'
      ? response === String(expected)
      : null
  }

  if (question.type === 'multiple-choice') {
    if (!Array.isArray(response) || !Array.isArray(expected)) return null
    if (!expected.every((item): item is string => typeof item === 'string')) return null
    const expectedValues = new Set(expected)
    return response.length === expectedValues.size
      && response.every((value) => expectedValues.has(value))
  }

  if (question.type === 'fill-in-the-blank') {
    if (!Array.isArray(response) || !Array.isArray(expected)) return null
    if (!expected.every((item): item is string => typeof item === 'string')) return null
    return response.length === expected.length
      && response.every((value, index) => value.trim() === expected[index]?.trim())
  }

  if (question.type === 'single-choice') {
    return typeof response === 'string' && typeof expected === 'string'
      ? response === expected
      : null
  }

  return null
}
