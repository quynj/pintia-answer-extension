import type { AnswerItem, QuestionBank } from '../common/practice-data.ts'
import {
  parsePintiaAnswerFile,
  parsePintiaQuestionBank
} from './adapters/pintia.ts'
import {
  parseGeneralAnswers,
  parseGeneralQuestionBank
} from './contracts.ts'
import { detectImportFormat } from './detect.ts'

export type ParsedImport =
  | {
    kind: 'question-bank'
    bank: QuestionBank
    answers: AnswerItem[]
    pairing: { format: 'general' } | { format: 'pintia'; problemSetId: string | null }
  }
  | {
    kind: 'answers'
    answers: AnswerItem[]
    pairing: { format: 'general' } | { format: 'pintia'; problemSetId: string | null }
  }

export function parseImport(
  input: unknown,
  expectedPintiaProblemSetId: string | null = null
): ParsedImport {
  switch (detectImportFormat(input)) {
    case 'general-question-bank': {
      const parsed = parseGeneralQuestionBank(input)
      return {
        kind: 'question-bank',
        bank: parsed.bank,
        answers: parsed.answers,
        pairing: { format: 'general' }
      }
    }
    case 'general-answers':
      return {
        kind: 'answers',
        answers: parseGeneralAnswers(input),
        pairing: { format: 'general' }
      }
    case 'pintia-question-bank': {
      const parsed = parsePintiaQuestionBank(input)
      return {
        kind: 'question-bank',
        bank: parsed.bank,
        answers: [],
        pairing: { format: 'pintia', problemSetId: parsed.problemSetId }
      }
    }
    case 'pintia-answers': {
      const parsed = parsePintiaAnswerFile(input, expectedPintiaProblemSetId)
      return {
        kind: 'answers',
        answers: [...parsed.answers.values()],
        pairing: { format: 'pintia', problemSetId: parsed.problemSetId }
      }
    }
  }
}
