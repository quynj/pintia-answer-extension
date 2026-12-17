import type { PracticeQuestion } from '../common/practice-data.ts'
import type { PracticeResponse } from '../practice/types.ts'

export type ExamSessionSnapshot = {
  activeQuestions: PracticeQuestion[]
  responses: Map<string, PracticeResponse>
  startedAt: number
  durationMinutes: number | null
  submittedAt: number | null
  position: number
}

export type ExamBankStatus = {
  state: 'in-progress' | 'submitted'
  answeredCount: number
  totalCount: number
  remainingSeconds: number | null
}

export type ExamEvaluationStatus =
  | 'unanswered'
  | 'correct'
  | 'wrong'
  | 'partial'
  | 'unjudged'
  | 'manual'
