import type { AnswerItem, PracticeQuestion } from '../common/practice-data.ts'
import type { PracticeResponse } from '../practice/types.ts'
import type { ExamEvaluationStatus } from './types.ts'

const manualTypes = new Set([
  'PROGRAMMING',
  'SQL_PROGRAMMING',
  'SUBJECTIVE',
  'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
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
  const status = answer?.problemStatus
  if (status !== 'PROBLEM_ACCEPTED'
    && status !== 'PROBLEM_PARTIALLY_CORRECT'
    && status !== 'PROBLEM_WRONG_ANSWER') {
    return 'unjudged'
  }

  const matches = responseMatches(question, response, expected)
  if (status === 'PROBLEM_ACCEPTED') {
    if (matches === true) return 'correct'
    if (matches === false && supportsDefinitiveMismatch(question.type)) return 'wrong'
    return 'unjudged'
  }
  if (status === 'PROBLEM_PARTIALLY_CORRECT') {
    return matches === true ? 'partial' : 'unjudged'
  }
  return matches === true ? 'wrong' : 'unjudged'
}

function supportsDefinitiveMismatch(type: string): boolean {
  return type === 'SINGLE_CHOICE'
    || type === 'MULTIPLE_CHOICE'
    || type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER'
    || type === 'TRUE_OR_FALSE'
    || type === 'TRUE_FALSE'
}

function responseMatches(
  question: PracticeQuestion,
  response: PracticeResponse,
  expected: unknown
): boolean | null {
  if (question.type === 'TRUE_OR_FALSE' || question.type === 'TRUE_FALSE') {
    return typeof response === 'string' && typeof expected === 'boolean'
      ? response === String(expected)
      : null
  }

  if (question.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER') {
    if (!Array.isArray(response) || !Array.isArray(expected)) return null
    if (!expected.every((item): item is string => typeof item === 'string')) return null
    const expectedValues = new Set(expected)
    return response.length === expectedValues.size
      && response.every((value) => expectedValues.has(value))
  }

  if (question.type === 'FILL_IN_THE_BLANK') {
    if (!Array.isArray(response) || !Array.isArray(expected)) return null
    if (!expected.every((item): item is string => typeof item === 'string')) return null
    return response.length === expected.length
      && response.every((value, index) => value.trim() === expected[index]?.trim())
  }

  if (question.type === 'SINGLE_CHOICE' || question.type === 'MULTIPLE_CHOICE') {
    return typeof response === 'string' && typeof expected === 'string'
      ? response === expected
      : null
  }

  return null
}
